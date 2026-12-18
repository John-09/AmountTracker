import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TextField } from '@/components/ui/text-field';
import { useDataRevision } from '@/db/data-context';
import { saveCategoryBudget } from '@/db/repositories/category-budgets';
import { useAppTheme } from '@/theme/use-app-theme';
import type { CategoryBreakdown, CategoryBudget, ExpenseCategory } from '@/types';
import { formatCurrency, paiseToInput, parseAmountToPaise } from '@/utils/currency';

export function CategoryBudgets({ categories, budgets, spending }: {
  categories: ExpenseCategory[];
  budgets: CategoryBudget[];
  spending: CategoryBreakdown[];
}) {
  const db = useSQLiteContext();
  const { refreshData } = useDataRevision();
  const { colors } = useAppTheme();
  const [editing, setEditing] = useState(false);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const limitByCategory = new Map(budgets.map((budget) => [budget.categoryId, budget.amountPaise]));
  const spentByCategory = new Map(spending.map((category) => [category.categoryId, category.totalPaise]));
  const available = categories.filter((category) => !category.isArchived || limitByCategory.has(category.id));
  const choose = (id: string) => {
    setEditing(true);
    setCategoryId(id);
    const limit = limitByCategory.get(id);
    setAmount(limit ? paiseToInput(limit) : '');
    setError(null);
  };
  const close = () => {
    setEditing(false);
    setCategoryId(null);
    setError(null);
  };
  const save = async (remove = false) => {
    const parsedAmount = parseAmountToPaise(amount);
    if (!categoryId || saving) return;
    if (!remove && parsedAmount === null) { setError('Enter a valid budget amount.'); return; }
    setSaving(true);
    try {
      await saveCategoryBudget(db, categoryId, remove ? null : parsedAmount);
      refreshData();
      close();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save budget.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <AppText variant="heading" style={styles.flex}>Category budgets</AppText>
        {!editing ? <Button compact variant="text" onPress={() => setEditing(true)}>Set category budget</Button> : null}
      </View>
      {editing ? (
        <>
          <View style={styles.actions}>
            {available.map((category) => (
              <Button key={category.id} compact selected={categoryId === category.id}
                variant={categoryId === category.id ? 'secondary' : 'ghost'}
                disabled={saving} onPress={() => choose(category.id)}>{category.name}</Button>
            ))}
          </View>
          {categoryId ? <>
            <TextField label="Category limit (₹)" keyboardType="decimal-pad" value={amount}
              editable={!saving} onChangeText={setAmount} error={error ?? undefined} />
            <AppText variant="caption" color="muted">This limit applies each calendar month.</AppText>
          </> : null}
          <View style={styles.actions}>
            <Button compact variant="ghost" disabled={saving} onPress={close}>Cancel</Button>
            {categoryId && limitByCategory.has(categoryId) ? <Button compact variant="text"
              disabled={saving} onPress={() => void save(true)}>Remove limit</Button> : null}
            {categoryId ? <Button compact loading={saving} onPress={() => void save()}>Save limit</Button> : null}
          </View>
        </>
      ) : budgets.length === 0 ? (
        <AppText variant="caption" color="muted">Set a monthly limit for any expense category.</AppText>
      ) : available.filter((category) => limitByCategory.has(category.id)).map((category) => {
        const limit = limitByCategory.get(category.id)!;
        const spent = spentByCategory.get(category.id) ?? 0;
        const remaining = limit - spent;
        const progress = Math.min(100, Math.round(spent / limit * 100));
        return (
          <View key={category.id} style={styles.item}>
            <View style={styles.row}>
              <AppText variant="label" style={styles.flex}>{category.name}</AppText>
              <Button compact variant="text" accessibilityLabel={`Edit ${category.name} budget`}
                onPress={() => choose(category.id)}>Edit</Button>
            </View>
            <AppText variant="caption" color="muted">{formatCurrency(spent)} of {formatCurrency(limit)}</AppText>
            <View accessibilityRole="progressbar" accessibilityLabel={`${category.name} budget used`}
              accessibilityValue={{ min: 0, max: 100, now: progress }}
              style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
              <View style={{ height: '100%', width: `${progress}%`, backgroundColor: remaining < 0 ? colors.expense : colors.primary }} />
            </View>
            <AppText variant="caption" color={remaining < 0 ? 'expense' : 'muted'}>
              {formatCurrency(Math.abs(remaining))} {remaining < 0 ? 'over budget' : 'remaining'}
            </AppText>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  item: { gap: 6 },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
});
