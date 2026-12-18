import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { CategoryDonut } from '@/components/charts/category-donut';
import { DailyBarChart } from '@/components/charts/daily-bar-chart';
import { MonthlyBudget } from '@/components/dashboard/monthly-budget';
import { EntryRow } from '@/components/entries/entry-row';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DateRangeSelector } from '@/components/ui/date-range-selector';
import { MonthNavigation } from '@/components/ui/month-navigation';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/screen';
import { useDataRevision } from '@/db/data-context';
import { getDashboardSummary } from '@/db/repositories/dashboard';
import { getDashboardSections } from '@/db/repositories/settings';
import { useAsyncData } from '@/hooks/use-async-data';
import { radius, spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';
import { DASHBOARD_SECTIONS, type DashboardSummary, type DashboardSection } from '@/types';
import { formatCurrency } from '@/utils/currency';
import { getDateRange, isFullCalendarMonth } from '@/utils/dates';

const EMPTY_SUMMARY: DashboardSummary = {
  balance: { totalCreditsPaise: 0, totalExpensesPaise: 0, balancePaise: 0 },
  todayExpensesPaise: 0, todayExpenseCount: 0,
  period: { creditsPaise: 0, expensesPaise: 0, netPaise: 0, expenseCount: 0, averageDailyPaise: 0 },
  categoryBreakdown: [], dailySpending: [], recentEntries: [],
};

export default function DashboardScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const { revision } = useDataRevision();
  const { colors } = useAppTheme();
  const [range, setRange] = useState(() => getDateRange('month'));
  const [balanceHidden, setBalanceHidden] = useState(false);
  const rangeKey = `${range.startDate}:${range.endDate}`;
  const { data: result, loading, error, refresh } = useAsyncData(
    async () => ({ summary: await getDashboardSummary(db, range), rangeKey, sections: await getDashboardSections(db) }),
    { summary: EMPTY_SUMMARY, rangeKey: '', sections: [...DASHBOARD_SECTIONS] as DashboardSection[] }, `${rangeKey}:${revision}`,
  );
  const data = result.summary;
  if (loading && data === EMPTY_SUMMARY) return <Screen><LoadingState label="Calculating your balance…" /></Screen>;
  if (error) return <Screen><ErrorState message={error.message} onRetry={() => void refresh()} /></Screen>;
  const topCategory = data.categoryBreakdown[0];
  const date = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const metrics = [
    { label: 'Expenses', amount: data.period.expensesPaise, color: colors.text, icon: 'arrow-up-outline' as const },
    { label: 'Credits', amount: data.period.creditsPaise, color: colors.credit, icon: 'arrow-down-outline' as const },
    { label: 'Net change', amount: data.period.netPaise, color: data.period.netPaise >= 0 ? colors.credit : colors.expense, icon: 'swap-horizontal-outline' as const },
    { label: 'Daily average', amount: data.period.averageDailyPaise, color: colors.text, icon: 'analytics-outline' as const },
  ];
  return (
    <Screen scroll keyboardAware contentStyle={styles.screen}>
      <PageHeader title="Overview" eyebrow="Amount tracker" subtitle="Your money, clearly."
        action={<View style={[styles.dateBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
          <AppText variant="caption" color="muted">{date}</AppText>
        </View>} />

      <LinearGradient colors={[colors.hero, colors.heroEnd]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.balanceCard}>
        <View style={styles.heroTop}>
          <AppText variant="label" style={{ color: colors.onHeroMuted }}>Current balance</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel={balanceHidden ? 'Show balance' : 'Hide balance'}
            hitSlop={8} style={styles.visibilityButton} onPress={() => setBalanceHidden((hidden) => !hidden)}>
            <Ionicons name={balanceHidden ? 'eye-off-outline' : 'eye-outline'} size={21} color={colors.onHeroMuted} />
          </Pressable>
        </View>
        <AppText variant="display" style={{ color: colors.onHero }} numberOfLines={1} adjustsFontSizeToFit>
          {balanceHidden ? '••••' : formatCurrency(data.balance.balancePaise)}
        </AppText>
        <View style={[styles.balanceMeta, { borderTopColor: '#FFFFFF24' }]}>
          <View style={styles.flex}>
            <View style={styles.metaLabel}><Ionicons name="arrow-down-circle-outline" size={15} color={colors.onHeroMuted} />
              <AppText variant="caption" style={{ color: colors.onHeroMuted }}>Total credits</AppText></View>
            <AppText variant="label" style={styles.heroValue} color="inverse">{balanceHidden ? '••••' : formatCurrency(data.balance.totalCreditsPaise)}</AppText>
          </View>
          <View style={styles.flex}>
            <View style={styles.metaLabel}><Ionicons name="arrow-up-circle-outline" size={15} color={colors.onHeroMuted} />
              <AppText variant="caption" style={{ color: colors.onHeroMuted }}>Total spent</AppText></View>
            <AppText variant="label" style={styles.heroValue} color="inverse">{balanceHidden ? '••••' : formatCurrency(data.balance.totalExpensesPaise)}</AppText>
          </View>
        </View>
      </LinearGradient>

      <View style={styles.actions}>
        <View style={styles.flex}><Button icon="add-outline" onPress={() => router.push('/add-expense')}>Add expense</Button></View>
        <View style={styles.flex}><Button icon="arrow-down-outline" variant="ghost" onPress={() => router.push('/add-credit')}>Add credit</Button></View>
      </View>
      <View style={styles.todayRow}>
        <View style={[styles.smallIcon, { backgroundColor: colors.primarySoft }]}><Ionicons name="sunny-outline" size={17} color={colors.primary} /></View>
        <AppText variant="caption" color="muted" style={styles.flex}>Spent today</AppText>
        <AppText variant="label">{formatCurrency(data.todayExpensesPaise)}</AppText>
        <AppText variant="caption" color="muted">· {data.todayExpenseCount} expenses</AppText>
      </View>

      <MonthlyBudget />

      <View style={styles.sectionTitle}>
        <AppText variant="heading">Spending report</AppText>
        {!isFullCalendarMonth(range) ? <AppText variant="caption" color="muted">{range.label}</AppText> : null}
      </View>
      <DateRangeSelector value={range} onChange={setRange} />
      {isFullCalendarMonth(range) ? (
        <View style={styles.monthControl}><MonthNavigation range={range} onChange={setRange} /></View>
      ) : null}
      {result.rangeKey !== rangeKey ? <LoadingState label="Updating spending report…" /> : <>
      <Card padded={false}>
        <View>
          {[metrics.slice(0, 2), metrics.slice(2)].map((row, rowIndex) => (
            <View key={rowIndex} style={[styles.metricRow, rowIndex === 0 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}>
              {row.map((metric, index) => (
                <View key={metric.label} style={[styles.metric,
                  index === 0 && { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.border }]}>
                  <View style={styles.metaLabel}><Ionicons name={metric.icon} size={14} color={colors.textMuted} />
                    <AppText variant="caption" color="muted">{metric.label}</AppText></View>
                  <AppText variant="heading" style={[styles.metricValue, { color: metric.color }]}
                    >{formatCurrency(metric.amount)}</AppText>
                </View>
              ))}
            </View>
          ))}
        </View>
        <View style={[styles.insight, { borderTopColor: colors.border }]}>
          <Ionicons name="pie-chart-outline" size={16} color={colors.primary} />
          <AppText variant="caption" color="muted" style={styles.flex}>
            {topCategory ? `${topCategory.name} leads your spending · ${data.period.expenseCount} expenses in this period` : 'Your spending insights will appear here.'}
          </AppText>
        </View>
      </Card>

      {result.sections.includes('category') ? <Card style={styles.chartCard}>
        <View style={styles.sectionTitle}><AppText variant="heading">By category</AppText><AppText variant="caption" color="muted">Expense breakdown</AppText></View>
        <CategoryDonut data={data.categoryBreakdown} />
      </Card> : null}
      {result.sections.includes('daily') ? <Card style={styles.chartCard}>
        <View style={styles.sectionTitle}><AppText variant="heading">Daily spending</AppText><AppText variant="caption" color="muted">{range.label}</AppText></View>
        <DailyBarChart data={data.dailySpending} range={range} />
      </Card> : null}
      {result.sections.includes('recent') ? <>
      <View style={styles.sectionTitle}>
        <AppText variant="heading">Recent activity</AppText>
        <Button compact variant="text" onPress={() => router.push('/transactions')}>View all</Button>
      </View>
      <Card style={styles.recent}>
        {data.recentEntries.length ? data.recentEntries.map((entry, index) => (
          <View key={entry.id} style={index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : undefined}>
            <EntryRow entry={entry} onPress={() => router.push({ pathname: '/edit-entry', params: { id: entry.id } })} />
          </View>
        )) : <View style={styles.emptyRecent}><AppText variant="caption" color="muted">No entries in this period yet.</AppText></View>}
      </Card>
      </> : null}
      </>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 16 },
  flex: { flex: 1 },
  dateBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  balanceCard: { padding: 22, borderRadius: radius.lg, gap: 10, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  visibilityButton: { minWidth: 30, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  balanceMeta: { flexDirection: 'row', gap: 20, marginTop: 10, paddingTop: 16, borderTopWidth: 1 },
  metaLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroValue: { marginTop: 5, fontSize: 16, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: 10 },
  todayRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 2 },
  smallIcon: { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  monthControl: { alignItems: 'flex-start' },
  metricRow: { flexDirection: 'row' },
  metric: { flex: 1, padding: 16, gap: 7 },
  metricValue: { width: '100%', fontSize: 21, lineHeight: 27, fontWeight: '500', fontVariant: ['tabular-nums'] },
  insight: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
  chartCard: { gap: spacing.lg },
  recent: { paddingVertical: 2 },
  emptyRecent: { paddingVertical: 20, alignItems: 'center' },
});
