import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import type { MerchantCategoryRule, MerchantCategoryRuleRow } from '@/types';

import { mapMerchantCategoryRule } from './mappers';

const RULE_SELECT = `
  SELECT
    rule.*,
    category.name AS category_name,
    category.color AS category_color,
    category.icon AS category_icon,
    category.is_archived AS category_is_archived
  FROM merchant_category_rules rule
  JOIN categories category ON category.id = rule.category_id
`;

export async function listMerchantCategoryRules(
  db: SQLiteDatabase,
): Promise<MerchantCategoryRule[]> {
  const rows = await db.getAllAsync<MerchantCategoryRuleRow>(
    `${RULE_SELECT} ORDER BY rule.merchant_normalized ASC`,
  );
  return rows.map(mapMerchantCategoryRule);
}

export async function findAutoAddRule(
  db: SQLiteDatabase,
  merchantNormalized: string | null,
): Promise<MerchantCategoryRule | null> {
  if (!merchantNormalized) return null;
  const row = await db.getFirstAsync<MerchantCategoryRuleRow>(
    `${RULE_SELECT}
     WHERE rule.merchant_normalized = ?
       AND rule.auto_add = 1
       AND rule.created_by_user = 1
       AND category.is_archived = 0`,
    merchantNormalized,
  );
  return row ? mapMerchantCategoryRule(row) : null;
}

export async function upsertMerchantCategoryRule(
  db: SQLiteDatabase,
  merchantNormalized: string,
  categoryId: string,
  autoAdd: boolean,
): Promise<void> {
  const merchant = merchantNormalized.trim().toLowerCase();
  if (!merchant) throw new Error('A merchant name is required for an automatic rule.');
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO merchant_category_rules (
       id, merchant_normalized, category_id, auto_add, created_by_user, created_at, updated_at
     ) VALUES (?, ?, ?, ?, 1, ?, ?)
     ON CONFLICT(merchant_normalized) DO UPDATE SET
       category_id = excluded.category_id,
       auto_add = excluded.auto_add,
       created_by_user = 1,
       updated_at = excluded.updated_at`,
    randomUUID(),
    merchant,
    categoryId,
    autoAdd ? 1 : 0,
    now,
    now,
  );
}

export async function deleteMerchantCategoryRule(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM merchant_category_rules WHERE id = ?', id);
}
