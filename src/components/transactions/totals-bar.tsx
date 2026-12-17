import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';
import type { EntryTotals, EntryType } from '@/types';
import { formatCurrency } from '@/utils/currency';

export function TransactionTotalsBar({ totals, type, loading, error }: {
  totals: EntryTotals | null;
  type: EntryType | 'all';
  loading: boolean;
  error: boolean;
}) {
  const { colors } = useAppTheme();
  const creditOnly = type === 'credit';
  return (
    <View style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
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
              <AppText variant="heading" color={creditOnly ? 'credit' : 'expense'}
                numberOfLines={1} adjustsFontSizeToFit style={styles.amount}
                accessibilityLabel={`Filtered ${creditOnly ? 'credits' : 'expenses'} total: ${formatCurrency(creditOnly ? totals.creditsPaise : totals.expensesPaise)}`}>
                {formatCurrency(creditOnly ? totals.creditsPaise : totals.expensesPaise)}
              </AppText>
            </View>
            {type === 'all' ? (
              <View style={styles.details}>
                <AppText variant="caption" color="muted">Credits {formatCurrency(totals.creditsPaise)}</AppText>
                <AppText variant="caption" color="muted">
                  Net {totals.netPaise > 0 ? '+' : ''}{formatCurrency(totals.netPaise)}
                </AppText>
              </View>
            ) : null}
          </>
        )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { padding: spacing.lg, gap: spacing.sm, borderTopWidth: 1, minHeight: 86 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  amount: { maxWidth: '55%' },
  details: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.sm },
});
