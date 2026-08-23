import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { findAutoAddRule, upsertMerchantCategoryRule } from '@/db/repositories/merchant-rules';
import {
  findCandidateByNotificationKey,
  findCandidateByReference,
  getTransactionCandidateById,
  hasProcessedFingerprint,
  insertTransactionCandidate,
  listDeduplicationCandidates,
  recordProcessedFingerprint,
  setCandidateState,
  updateMergedCandidate,
} from '@/db/repositories/transaction-candidates';
import { reconcileReminderForDate } from '@/services/notifications';
import type {
  MerchantCategoryRule,
  ParsedTransactionData,
  RawNotification,
  TransactionCandidate,
  TransactionSourceType,
} from '@/types';
import { toLocalDateString } from '@/utils/dates';

import { findDuplicateCandidate, mergeCandidateData } from './deduplication';
import { parseTransactionNotification } from './parser';
import { getFinancialSource } from './sources';

export type NotificationProcessingResult =
  | { outcome: 'unsupported' | 'rejected' | 'exact_duplicate'; reason: string }
  | { outcome: 'pending'; candidateId: string }
  | { outcome: 'auto_added'; candidateId: string; expenseEntryId: string }
  | { outcome: 'merged_duplicate'; candidateId: string; reason: string };

async function insertDetectedExpense(
  db: SQLiteDatabase,
  candidateId: string,
  candidate: ParsedTransactionData,
  categoryId: string,
): Promise<string> {
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM ledger_entries WHERE source_transaction_id = ?',
    candidateId,
  );
  if (existing) return existing.id;

  const id = randomUUID();
  const timestamp = new Date().toISOString();
  const merchant = candidate.merchantRaw ?? candidate.merchantNormalized ?? 'Unknown merchant';
  await db.runAsync(
    `INSERT INTO ledger_entries (
       id, type, amount_paise, category_id, entry_date, note,
       source_transaction_id, created_at, updated_at
     ) VALUES (?, 'expense', ?, ?, ?, ?, ?, ?, ?)`,
    id,
    candidate.amountPaise,
    categoryId,
    toLocalDateString(new Date(candidate.occurredAt)),
    `Detected payment to ${merchant}`.slice(0, 120),
    candidateId,
    timestamp,
    timestamp,
  );
  return id;
}

async function maybeAutoAdd(
  db: SQLiteDatabase,
  candidateId: string,
  candidate: ParsedTransactionData,
): Promise<{ expenseEntryId: string; rule: MerchantCategoryRule } | null> {
  const rule = await findAutoAddRule(db, candidate.merchantNormalized);
  if (!rule) return null;
  const expenseEntryId = await insertDetectedExpense(db, candidateId, candidate, rule.categoryId);
  await setCandidateState(db, candidateId, 'AUTO_ADDED', expenseEntryId);
  return { expenseEntryId, rule };
}

function fingerprintRecord(
  rawFingerprint: string,
  candidateId: string | null,
  outcome: 'CANDIDATE' | 'DUPLICATE' | 'REJECTED' | 'UNSUPPORTED',
  sourcePackage: string,
  sourceType: TransactionSourceType,
  notificationKey: string | null,
  postedAt: number,
) {
  return {
    rawFingerprint,
    candidateId,
    outcome,
    sourcePackage,
    sourceType,
    notificationKey,
    postedAt,
    processedAt: new Date().toISOString(),
  } as const;
}

async function findStrongDuplicate(
  db: SQLiteDatabase,
  candidate: ParsedTransactionData,
): Promise<{ candidate: TransactionCandidate; reason: string } | null> {
  if (candidate.notificationKey) {
    const byKey = await findCandidateByNotificationKey(
      db,
      candidate.sourcePackage,
      candidate.notificationKey,
    );
    if (byKey) return { candidate: byKey, reason: 'notification_key' };
  }
  if (candidate.transactionReference) {
    const byReference = await findCandidateByReference(db, candidate.transactionReference);
    if (byReference) return { candidate: byReference, reason: 'transaction_reference' };
  }
  return findDuplicateCandidate(
    candidate,
    await listDeduplicationCandidates(db, candidate.amountPaise, candidate.occurredAt),
  );
}

export async function processRawNotification(
  db: SQLiteDatabase,
  notification: RawNotification,
): Promise<NotificationProcessingResult> {
  const parsed = await parseTransactionNotification(notification);
  const source = getFinancialSource(notification.packageName);
  if (parsed.kind === 'unsupported') {
    return { outcome: 'unsupported', reason: parsed.reason };
  }
  if (!source) return { outcome: 'unsupported', reason: 'unsupported_package' };

  const rawFingerprint =
    parsed.kind === 'transaction' ? parsed.candidate.rawFingerprint : parsed.rawFingerprint;
  if (await hasProcessedFingerprint(db, rawFingerprint)) {
    return { outcome: 'exact_duplicate', reason: 'raw_fingerprint' };
  }

  if (parsed.kind === 'rejected') {
    await recordProcessedFingerprint(
      db,
      fingerprintRecord(
        parsed.rawFingerprint,
        null,
        'REJECTED',
        notification.packageName,
        source.sourceType,
        notification.notificationKey ?? null,
        notification.postedAt,
      ),
    );
    return { outcome: 'rejected', reason: parsed.reason };
  }

  const candidate = parsed.candidate;
  let result: NotificationProcessingResult = {
    outcome: 'rejected',
    reason: 'processing_failed',
  };
  let addedExpenseDate: string | null = null;

  await db.withExclusiveTransactionAsync(async (transaction) => {
    if (await hasProcessedFingerprint(transaction, candidate.rawFingerprint)) {
      result = { outcome: 'exact_duplicate', reason: 'raw_fingerprint' };
      return;
    }

    const duplicate = await findStrongDuplicate(transaction, candidate);
    if (duplicate) {
      const merged = mergeCandidateData(duplicate.candidate, candidate);
      await updateMergedCandidate(transaction, duplicate.candidate.id, merged);
      await recordProcessedFingerprint(
        transaction,
        fingerprintRecord(
          candidate.rawFingerprint,
          duplicate.candidate.id,
          'DUPLICATE',
          candidate.sourcePackage,
          candidate.sourceType,
          candidate.notificationKey,
          notification.postedAt,
        ),
      );

      if (duplicate.candidate.processingState === 'PENDING_REVIEW') {
        const autoAdded = await maybeAutoAdd(transaction, duplicate.candidate.id, merged);
        if (autoAdded) {
          addedExpenseDate = toLocalDateString(new Date(merged.occurredAt));
          result = {
            outcome: 'auto_added',
            candidateId: duplicate.candidate.id,
            expenseEntryId: autoAdded.expenseEntryId,
          };
          return;
        }
      }
      result = {
        outcome: 'merged_duplicate',
        candidateId: duplicate.candidate.id,
        reason: duplicate.reason,
      };
      return;
    }

    const candidateId = randomUUID();
    await insertTransactionCandidate(transaction, candidateId, candidate, 'PENDING_REVIEW');
    await recordProcessedFingerprint(
      transaction,
      fingerprintRecord(
        candidate.rawFingerprint,
        candidateId,
        'CANDIDATE',
        candidate.sourcePackage,
        candidate.sourceType,
        candidate.notificationKey,
        notification.postedAt,
      ),
    );
    const autoAdded = await maybeAutoAdd(transaction, candidateId, candidate);
    if (autoAdded) {
      addedExpenseDate = toLocalDateString(new Date(candidate.occurredAt));
      result = {
        outcome: 'auto_added',
        candidateId,
        expenseEntryId: autoAdded.expenseEntryId,
      };
    } else {
      result = { outcome: 'pending', candidateId };
    }
  });

  if (addedExpenseDate) {
    await reconcileReminderForDate(db, addedExpenseDate).catch(() => undefined);
  }
  return result;
}

export async function confirmPendingTransaction(
  db: SQLiteDatabase,
  candidateId: string,
  categoryId: string,
  rememberMerchant: boolean,
): Promise<string> {
  let expenseEntryId: string | null = null;
  let expenseDate: string | null = null;
  await db.withExclusiveTransactionAsync(async (transaction) => {
    const candidate = await getTransactionCandidateById(transaction, candidateId);
    if (!candidate) throw new Error('This detected transaction no longer exists.');
    if (candidate.processingState === 'IGNORED') throw new Error('This transaction was ignored.');
    if (candidate.expenseEntryId) {
      expenseEntryId = candidate.expenseEntryId;
      return;
    }

    expenseEntryId = await insertDetectedExpense(transaction, candidate.id, candidate, categoryId);
    expenseDate = toLocalDateString(new Date(candidate.occurredAt));
    await setCandidateState(transaction, candidate.id, 'CONFIRMED', expenseEntryId);
    if (rememberMerchant && candidate.merchantNormalized) {
      await upsertMerchantCategoryRule(
        transaction,
        candidate.merchantNormalized,
        categoryId,
        true,
      );
    }
  });
  if (!expenseEntryId) throw new Error('Unable to add the detected expense.');
  if (expenseDate) await reconcileReminderForDate(db, expenseDate).catch(() => undefined);
  return expenseEntryId;
}

export async function ignorePendingTransaction(
  db: SQLiteDatabase,
  candidateId: string,
): Promise<void> {
  const candidate = await getTransactionCandidateById(db, candidateId);
  if (!candidate) throw new Error('This detected transaction no longer exists.');
  if (candidate.expenseEntryId) throw new Error('This transaction has already been added.');
  await setCandidateState(db, candidateId, 'IGNORED');
}
