import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Card } from '@/components/ui/card';
import { spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';
import type { EntryTotals, EntryType } from '@/types';
import { formatCurrency } from '@/utils/currency';

export function TransactionTotalsSummary({ totals, type, loading, error }: {
  totals: EntryTotals | null;
  type: EntryType | 'all';
  loading: boolean;
  error: boolean;
}) {
  const { colors } = useAppTheme();
  const creditOnly = type === 'credit';
  return (
    <Card style={styles.summary}>
      {error ? <AppText color="expense">Totals unavailable. Please retry.</AppText>
        : loading || !totals ? (
          <View style={styles.row}>
            <ActivityIndicator color={colors.primary} />
            <AppText variant="caption" color="muted">Updating filtered totals…</AppText>
          </View>
        ) : (
          <>
            <View style={styles.row}>
              <View style={styles.flex}>
                <AppText variant="label">{creditOnly ? 'Total credits' : 'Total expenses'}</AppText>
                <AppText variant="caption" color="muted">
                  Across all {totals.count} matching {totals.count === 1 ? 'entry' : 'entries'}
                </AppText>
              </View>
              <AppText variant="heading" color={creditOnly ? 'credit' : 'default'}
                numberOfLines={1} adjustsFontSizeToFit style={styles.amount}
                accessibilityLabel={`Filtered ${creditOnly ? 'credits' : 'expenses'} total: ${formatCurrency(creditOnly ? totals.creditsPaise : totals.expensesPaise)}`}>
                {formatCurrency(creditOnly ? totals.creditsPaise : totals.expensesPaise)}
              </AppText>
            </View>
            {type === 'all' ? (
              <AppText variant="caption" color="muted">
                {`Credits ${formatCurrency(totals.creditsPaise)}   ·   Net ${totals.netPaise > 0 ? '+' : ''}${formatCurrency(totals.netPaise)}`}
              </AppText>
            ) : null}
          </>
        )}
    </Card>
  );
}

const styles = StyleSheet.create({
  summary: { padding: 16, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  amount: { maxWidth: '55%', fontSize: 23, lineHeight: 28, fontWeight: '500', fontVariant: ['tabular-nums'] },
});
