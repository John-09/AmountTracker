import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { CategoryDonut } from '@/components/charts/category-donut';
import { DailyBarChart } from '@/components/charts/daily-bar-chart';
import { CategoryBudgets } from '@/components/reports/category-budgets';
import { SpendingCalendar } from '@/components/reports/spending-calendar';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/icon-button';
import { MonthNavigation } from '@/components/ui/month-navigation';
import { PageHeader } from '@/components/ui/page-header';
import { Screen } from '@/components/ui/screen';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useDataRevision } from '@/db/data-context';
import { getSpendingReport } from '@/db/repositories/reports';
import { useAsyncData } from '@/hooks/use-async-data';
import { exportLedgerCsv } from '@/services/csv-export';
import { exportReportPdf } from '@/services/pdf-report';
import { useAppTheme } from '@/theme/use-app-theme';
import { PAYMENT_LABELS } from '@/types';
import { formatCurrency } from '@/utils/currency';
import { formatShortDate, getDateRange, shiftCalendarMonth, toLocalDateString } from '@/utils/dates';
import { getReportPeriod } from '@/utils/report-period';

export default function ReportsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { revision } = useDataRevision();
  const { colors } = useAppTheme();
  const [month, setMonth] = useState(() => getDateRange('month'));
  const [annual, setAnnual] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [exporting, setExporting] = useState(false);
  const today = toLocalDateString();
  const { range, previous, partial } = getReportPeriod(month, annual, today);
  const key = `${range.startDate}:${range.endDate}`;
  const result = useAsyncData(async () => ({
    key, ...await getSpendingReport(db, range, previous),
  }), null, `${key}:${revision}`);
  const data = result.data?.key === key ? result.data : null;
  const expenses = data?.summary.period.expensesPaise ?? 0;
  const prior = data?.previousExpensesPaise ?? 0;
  const delta = expenses - prior;
  const peakDay = data?.summary.dailySpending.reduce<{ date: string; totalPaise: number } | null>(
    (peak, day) => !peak || day.totalPaise > peak.totalPaise ? day : peak, null,
  );
  const chart = new Map<string, number>();
  for (const day of data?.summary.dailySpending ?? []) {
    const date = day.date.slice(0, 7);
    chart.set(date, (chart.get(date) ?? 0) + day.totalPaise);
  }
  const months = Array.from({ length: Number(range.endDate.slice(5, 7)) }, (_, index) => {
    const year = Number(range.startDate.slice(0, 4));
    const date = new Date(year, index, 1);
    return {
      label: date.toLocaleDateString('en-IN', { month: 'short' }),
      value: chart.get(toLocalDateString(date).slice(0, 7)) ?? 0,
    };
  });
  const maxMonth = Math.max(1, ...months.map((item) => item.value));

  const exportReport = async (type: 'csv' | 'pdf') => {
    setExporting(true);
    try {
      if (type === 'pdf') await exportReportPdf(db, range);
      else await exportLedgerCsv(db, { dateRange: range });
    } catch (error) {
      Alert.alert('Couldn’t export report', error instanceof Error ? error.message : undefined);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen scroll keyboardAware contentStyle={styles.screen}>
      <PageHeader title="Reports" action={
        <IconButton icon="download-outline" label="Export report" loading={exporting}
          onPress={() => Alert.alert('Export report', 'Choose a file format.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'CSV', onPress: () => void exportReport('csv') },
            { text: 'PDF', onPress: () => void exportReport('pdf') },
          ])} />
      } />
      <View style={styles.row}>
        <Button compact selected={!annual} variant={!annual ? 'secondary' : 'ghost'} onPress={() => setAnnual(false)}>Monthly</Button>
        <Button compact selected={annual} variant={annual ? 'secondary' : 'ghost'} onPress={() => setAnnual(true)}>Yearly</Button>
      </View>
      {annual ? (
        <View style={styles.row}>
          <IconButton icon="chevron-back" label="Previous year" onPress={() => setMonth(shiftCalendarMonth(month, -12))} />
          <AppText variant="heading">{range.label}</AppText>
          {range.label < today.slice(0, 4)
            ? <IconButton icon="chevron-forward" label="Next year" onPress={() => {
              const next = shiftCalendarMonth(month, 12);
              setMonth(next.startDate > today ? getDateRange('month') : next);
            }} /> : null}
        </View>
      ) : <View style={styles.month}><MonthNavigation range={month} onChange={setMonth} /></View>}
      {result.error ? <ErrorState message={result.error.message} onRetry={() => void result.refresh()} />
        : !data ? <LoadingState label="Loading report…" />
          : <>
            <Card style={styles.card}>
              <AppText variant="caption" color="muted">{partial ? `Through ${formatShortDate(range.endDate)}` : range.label}</AppText>
              <View style={styles.row}>
                <AppText variant="label" style={styles.flex}>Expenses</AppText>
                <AppText variant="heading" color="expense">{formatCurrency(expenses)}</AppText>
              </View>
              <View style={styles.row}>
                <AppText variant="label" style={styles.flex}>Credits</AppText>
                <AppText variant="label" color="credit">{formatCurrency(data.summary.period.creditsPaise)}</AppText>
              </View>
              <View style={styles.row}>
                <AppText variant="label" style={styles.flex}>Net change</AppText>
                <AppText variant="label">{formatCurrency(data.summary.period.netPaise)}</AppText>
              </View>
            </Card>
            <Card style={styles.card}>
              <AppText variant="heading">Spending insights</AppText>
              <AppText variant="caption" color="muted">
                {previous.label}{partial ? ` through ${formatShortDate(previous.endDate)}` : ''} · {formatCurrency(prior)} spent
              </AppText>
              <AppText variant="label" color={delta > 0 ? 'expense' : delta < 0 ? 'credit' : 'default'}>
                {delta === 0 ? 'Spending was unchanged'
                  : `${formatCurrency(Math.abs(delta))} ${delta > 0 ? 'more' : 'less'}${prior > 0 ? ` (${Math.round(Math.abs(delta) / prior * 100)}%)` : ''}`}
              </AppText>
              <AppText variant="caption" color="muted">
                Daily average {formatCurrency(data.summary.period.averageDailyPaise)}
                {peakDay ? ` · Highest day ${formatShortDate(peakDay.date)} (${formatCurrency(peakDay.totalPaise)})` : ''}
              </AppText>
            </Card>
            {!annual ? <CategoryBudgets categories={data.categories} budgets={data.budgets} spending={data.summary.categoryBreakdown} /> : null}
            <Card style={styles.card}>
              <AppText variant="heading">By category</AppText>
              <CategoryDonut data={data.summary.categoryBreakdown} />
              {data.summary.categoryBreakdown.map((item) => (
                <View key={item.categoryId} style={styles.row}>
                  <View style={[styles.dot, { backgroundColor: item.color }]} />
                  <AppText variant="label" style={styles.flex}>{item.name}</AppText>
                  <AppText variant="label">{formatCurrency(item.totalPaise)}</AppText>
                </View>
              ))}
            </Card>
            {data.payments.length ? <Card style={styles.card}>
              <AppText variant="heading">By payment method</AppText>
              {data.payments.map((item) => <View key={item.method ?? 'unspecified'} style={styles.row}>
                <AppText variant="label" style={styles.flex}>{item.method ? PAYMENT_LABELS[item.method] : 'Unspecified'}</AppText>
                <View style={styles.values}>
                  {item.spentPaise ? <AppText variant="caption">Spent {formatCurrency(item.spentPaise)}</AppText> : null}
                  {item.receivedPaise ? <AppText variant="caption" color="credit">Received {formatCurrency(item.receivedPaise)}</AppText> : null}
                </View>
              </View>)}
            </Card> : null}
            <Card style={styles.card}>
              <View style={styles.row}>
                <AppText variant="heading" style={styles.flex}>{annual ? 'Spending by month' : 'Daily spending'}</AppText>
                {!annual ? <Button compact variant="text" onPress={() => setCalendar((visible) => !visible)}>
                  {calendar ? 'Chart view' : 'Calendar view'}
                </Button> : null}
              </View>
              {annual ? months.map((item) => <View key={item.label} style={styles.row}>
                <AppText variant="caption" style={styles.monthLabel}>{item.label}</AppText>
                <View style={[styles.barTrack, { backgroundColor: colors.surfaceMuted }]}>
                  <View style={{ height: '100%', width: `${item.value / maxMonth * 100}%`, backgroundColor: colors.primary }} />
                </View>
                <AppText variant="caption" style={styles.values}>{formatCurrency(item.value)}</AppText>
              </View>) : calendar ? <SpendingCalendar month={month} data={data.summary.dailySpending}
                onSelect={(day) => router.navigate({ pathname: '/transactions', params: { day, selection: String(Date.now()) } })} />
                : <DailyBarChart data={data.summary.dailySpending} range={range} />}
            </Card>
          </>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  card: { gap: 10 },
  month: { alignItems: 'flex-start' },
  values: { alignItems: 'flex-end', textAlign: 'right' },
  monthLabel: { width: 32 },
  barTrack: { height: 6, flex: 1, borderRadius: 3, overflow: 'hidden' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
