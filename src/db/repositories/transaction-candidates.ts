import type { SQLiteDatabase } from 'expo-sqlite';

import type {
  ParsedTransactionData,
  ProcessedNotificationFingerprint,
  TransactionCandidate,
  TransactionCandidateRow,
  TransactionProcessingState,
} from '@/types';

import { mapTransactionCandidate } from './mappers';

const CANDIDATE_SELECT = `
  SELECT
    candidate.*,
    COALESCE(
      GROUP_CONCAT(DISTINCT fingerprint.source_package),
      candidate.source_package
    ) AS source_packages
  FROM transaction_candidates candidate
  LEFT JOIN processed_notification_fingerprints fingerprint
    ON fingerprint.candidate_id = candidate.id
`;

function groupCandidateSql(suffix: string): string {
  return `${CANDIDATE_SELECT} ${suffix} GROUP BY candidate.id`;
}

export async function getTransactionCandidateById(
  db: SQLiteDatabase,
  id: string,
): Promise<TransactionCandidate | null> {
  const row = await db.getFirstAsync<TransactionCandidateRow>(
    groupCandidateSql('WHERE candidate.id = ?'),
    id,
  );
  return row ? mapTransactionCandidate(row) : null;
}

export async function listTransactionCandidates(
  db: SQLiteDatabase,
  states?: TransactionProcessingState[],
): Promise<TransactionCandidate[]> {
  const where = states?.length
    ? `WHERE candidate.processing_state IN (${states.map(() => '?').join(', ')})`
    : '';
  const rows = await db.getAllAsync<TransactionCandidateRow>(
    `${groupCandidateSql(where)} ORDER BY candidate.occurred_at DESC`,
    states ?? [],
  );
  return rows.map(mapTransactionCandidate);
}

export async function countPendingTransactions(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) AS count
     FROM transaction_candidates
     WHERE processing_state = 'PENDING_REVIEW'`,
  );
  return row?.count ?? 0;
}

export async function listDeduplicationCandidates(
  db: SQLiteDatabase,
  amountPaise: number,
  occurredAt: number,
): Promise<TransactionCandidate[]> {
  const fiveMinutes = 5 * 60 * 1000;
  const rows = await db.getAllAsync<TransactionCandidateRow>(
    `${groupCandidateSql(`WHERE candidate.amount_paise = ?
       AND candidate.occurred_at BETWEEN ? AND ?
       AND candidate.processing_state != 'DUPLICATE'`)}
     ORDER BY candidate.occurred_at DESC`,
    amountPaise,
    occurredAt - fiveMinutes,
    occurredAt + fiveMinutes,
  );
  return rows.map(mapTransactionCandidate);
}

export async function findCandidateByReference(
  db: SQLiteDatabase,
  reference: string,
): Promise<TransactionCandidate | null> {
  const row = await db.getFirstAsync<TransactionCandidateRow>(
    groupCandidateSql('WHERE candidate.transaction_reference = ?'),
    reference,
  );
  return row ? mapTransactionCandidate(row) : null;
}

export async function findCandidateByNotificationKey(
  db: SQLiteDatabase,
  sourcePackage: string,
  notificationKey: string,
): Promise<TransactionCandidate | null> {
  const idRow = await db.getFirstAsync<{ candidate_id: string }>(
    `SELECT candidate_id
     FROM processed_notification_fingerprints
     WHERE source_package = ? AND notification_key = ? AND candidate_id IS NOT NULL
     ORDER BY processed_at DESC LIMIT 1`,
    sourcePackage,
    notificationKey,
  );
  return idRow ? getTransactionCandidateById(db, idRow.candidate_id) : null;
}

export async function hasProcessedFingerprint(
  db: SQLiteDatabase,
  rawFingerprint: string,
): Promise<boolean> {
  const row = await db.getFirstAsync<{ found: number }>(
    `SELECT EXISTS(
       SELECT 1 FROM processed_notification_fingerprints WHERE raw_fingerprint = ?
     ) AS found`,
    rawFingerprint,
  );
  return row?.found === 1;
}

export async function insertTransactionCandidate(
  db: SQLiteDatabase,
  id: string,
  candidate: ParsedTransactionData,
  processingState: TransactionProcessingState,
  expenseEntryId: string | null = null,
): Promise<void> {
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO transaction_candidates (
       id, amount_paise, currency, direction, transaction_status,
       merchant_raw, merchant_normalized, transaction_reference, account_hint,
       source_package, source_type, payment_method, occurred_at, detected_at,
       raw_fingerprint, canonical_fingerprint, notification_key, processing_state,
       duplicate_of, expense_entry_id, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
    id,
    candidate.amountPaise,
    candidate.currency,
    candidate.direction,
    candidate.status,
    candidate.merchantRaw,
    candidate.merchantNormalized,
    candidate.transactionReference,
    candidate.accountHint,
    candidate.sourcePackage,
    candidate.sourceType,
    candidate.paymentMethod,
    candidate.occurredAt,
    candidate.detectedAt,
    candidate.rawFingerprint,
    candidate.canonicalFingerprint,
    candidate.notificationKey,
    processingState,
    expenseEntryId,
    now,
    now,
  );
}

export async function updateMergedCandidate(
  db: SQLiteDatabase,
  id: string,
  merged: ParsedTransactionData,
): Promise<void> {
  await db.runAsync(
    `UPDATE transaction_candidates SET
       merchant_raw = ?, merchant_normalized = ?, transaction_reference = ?,
       account_hint = ?, payment_method = ?, occurred_at = ?, detected_at = ?,
       canonical_fingerprint = ?, updated_at = ?
     WHERE id = ?`,
    merged.merchantRaw,
    merged.merchantNormalized,
    merged.transactionReference,
    merged.accountHint,
    merged.paymentMethod,
    merged.occurredAt,
    merged.detectedAt,
    merged.canonicalFingerprint,
    new Date().toISOString(),
    id,
  );
}

export async function setCandidateState(
  db: SQLiteDatabase,
  id: string,
  state: TransactionProcessingState,
  expenseEntryId: string | null = null,
): Promise<void> {
  await db.runAsync(
    `UPDATE transaction_candidates
     SET processing_state = ?, expense_entry_id = ?, updated_at = ?
     WHERE id = ?`,
    state,
    expenseEntryId,
    new Date().toISOString(),
    id,
  );
}

export async function recordProcessedFingerprint(
  db: SQLiteDatabase,
  fingerprint: ProcessedNotificationFingerprint,
): Promise<void> {
  await db.runAsync(
    `INSERT OR IGNORE INTO processed_notification_fingerprints (
       raw_fingerprint, candidate_id, outcome, source_package, source_type,
       notification_key, posted_at, processed_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    fingerprint.rawFingerprint,
    fingerprint.candidateId,
    fingerprint.outcome,
    fingerprint.sourcePackage,
    fingerprint.sourceType,
    fingerprint.notificationKey,
    fingerprint.postedAt,
    fingerprint.processedAt,
  );
}

interface ProcessedFingerprintRow {
  raw_fingerprint: string;
  candidate_id: string | null;
  outcome: ProcessedNotificationFingerprint['outcome'];
  source_package: string;
  source_type: ProcessedNotificationFingerprint['sourceType'];
  notification_key: string | null;
  posted_at: number;
  processed_at: string;
}

export async function listProcessedFingerprints(
  db: SQLiteDatabase,
): Promise<ProcessedNotificationFingerprint[]> {
  const rows = await db.getAllAsync<ProcessedFingerprintRow>(
    'SELECT * FROM processed_notification_fingerprints ORDER BY processed_at ASC',
  );
  return rows.map((row) => ({
    rawFingerprint: row.raw_fingerprint,
    candidateId: row.candidate_id,
    outcome: row.outcome,
    sourcePackage: row.source_package,
    sourceType: row.source_type,
    notificationKey: row.notification_key,
    postedAt: row.posted_at,
    processedAt: row.processed_at,
  }));
}
