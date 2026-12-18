import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { TextField } from '@/components/ui/text-field';
import { useDataRevision } from '@/db/data-context';
import { setMonthlyBudget } from '@/db/repositories/settings';
import { useAsyncData } from '@/hooks/use-async-data';
import { useAppTheme } from '@/theme/use-app-theme';
import { formatCurrency, paiseToInput, parseAmountToPaise } from '@/utils/currency';
import { getDateRange } from '@/utils/dates';

interface BudgetStatus {
  budget: number | null;
  spent: number;
}

export function MonthlyBudget() {
  const db = useSQLiteContext();
  const { revision } = useDataRevision();
  const { colors } = useAppTheme();
  const month = getDateRange('month');
  const result = useAsyncData(() => db.getFirstAsync<BudgetStatus>(
    `SELECT monthly_budget_paise AS budget, (
       SELECT COALESCE(SUM(amount_paise), 0) FROM ledger_entries
       WHERE type = 'expense' AND entry_date BETWEEN ? AND ?
     ) AS spent FROM app_settings WHERE id = 1`,
    month.startDate, month.endDate,
  ), null, `${month.startDate}:${revision}`);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const status = result.data;

  const save = async (amount: number | null) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await setMonthlyBudget(db, amount);
      await result.refresh();
      setDraft(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save your budget.');
    } finally {
      setSaving(false);
    }
  };

  if (result.error) {
    return <Card style={styles.row}><AppText style={styles.flex}>Unable to load budget</AppText>
      <Button compact variant="text" onPress={() => void result.refresh()}>Retry</Button></Card>;
  }
  if (!status) return null;
  const { budget, spent } = status;
  const progress = budget ? Math.min(100, Math.round(spent / budget * 100)) : 0;
  const remaining = budget === null ? null : budget - spent;

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <AppText variant="label">Monthly budget</AppText>
          {budget !== null ? <AppText variant="caption" color="muted">{month.label}</AppText> : null}
        </View>
        {draft === null ? <Button compact variant="text" onPress={() => setDraft(budget ? paiseToInput(budget) : '')}>
          {budget ? 'Edit budget' : 'Set budget'}
        </Button> : null}
      </View>
      {draft !== null ? (
        <>
          <TextField label="Monthly limit (₹)" keyboardType="decimal-pad" value={draft}
            onChangeText={setDraft} editable={!saving} error={error ?? undefined} />
          <AppText variant="caption" color="muted">This limit repeats each calendar month.</AppText>
          <View style={styles.buttons}>
            <Button compact disabled={saving} variant="ghost" onPress={() => { setDraft(null); setError(null); }}>Cancel</Button>
            {budget !== null ? <Button compact disabled={saving} variant="text" onPress={() => void save(null)}>Remove</Button> : null}
            <Button compact loading={saving} onPress={() => {
              const amount = parseAmountToPaise(draft);
              if (amount === null) setError('Enter a valid monthly limit.');
              else void save(amount);
            }}>Save budget</Button>
          </View>
        </>
      ) : budget !== null && remaining !== null ? (
        <>
          <AppText variant="label">{formatCurrency(spent)} of {formatCurrency(budget)}</AppText>
          <View accessibilityRole="progressbar" accessibilityLabel="Monthly budget used"
            accessibilityValue={{ min: 0, max: 100, now: progress }}
            style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
            <View style={[styles.fill, { width: `${progress}%`, backgroundColor: remaining < 0 ? colors.expense : colors.primary }]} />
          </View>
          <AppText variant="caption" color={remaining < 0 ? 'expense' : 'muted'}>
            {formatCurrency(Math.abs(remaining))} {remaining < 0 ? 'over budget' : 'remaining'}
          </AppText>
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%' },
});
