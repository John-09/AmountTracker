import type { SQLiteDatabase } from 'expo-sqlite';

import type { CategoryBudget } from '@/types';

export function listCategoryBudgets(db: SQLiteDatabase): Promise<CategoryBudget[]> {
  return db.getAllAsync<CategoryBudget>(
    'SELECT category_id AS categoryId, amount_paise AS amountPaise FROM category_budgets ORDER BY category_id',
  );
}

export async function saveCategoryBudget(db: SQLiteDatabase, categoryId: string, amountPaise: number | null): Promise<void> {
  if (amountPaise === null) {
    await db.runAsync('DELETE FROM category_budgets WHERE category_id = ?', categoryId);
    return;
  }
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw new Error('Enter a positive budget.');
  await db.runAsync(
    `INSERT INTO category_budgets (category_id, amount_paise) VALUES (?, ?)
     ON CONFLICT(category_id) DO UPDATE SET amount_paise = excluded.amount_paise`,
    categoryId, amountPaise,
  );
}
