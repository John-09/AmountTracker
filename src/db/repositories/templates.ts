import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import type { ExpenseTemplate, LedgerEntry } from '@/types';

export function listExpenseTemplates(db: SQLiteDatabase): Promise<ExpenseTemplate[]> {
  return db.getAllAsync<ExpenseTemplate>(
    `SELECT template.id, template.category_id AS categoryId,
            template.amount_paise AS amountPaise, template.note, template.payment_method AS paymentMethod
     FROM expense_templates template
     JOIN categories category ON template.category_id = category.id
     ORDER BY category.name COLLATE NOCASE, template.note COLLATE NOCASE, template.id`,
  );
}

export async function saveExpenseTemplate(db: SQLiteDatabase, entry: LedgerEntry): Promise<boolean> {
  const result = await db.runAsync(
    `INSERT INTO expense_templates (id, category_id, amount_paise, note, payment_method)
     SELECT ?, id, ?, ?, ? FROM categories WHERE id = ? AND is_archived = 0
     ON CONFLICT(category_id, amount_paise, note) DO NOTHING`,
    randomUUID(), entry.amountPaise, entry.note?.trim() ?? '', entry.paymentMethod ?? null, entry.categoryId,
  );
  return result.changes > 0;
}

export async function removeExpenseTemplate(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM expense_templates WHERE id = ?', id);
}
