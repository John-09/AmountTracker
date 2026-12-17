import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Keyboard, Pressable, SectionList, StyleSheet, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { EntryRow } from '@/components/entries/entry-row';
import {
  clearedTransactionFilters, TransactionFilterSheet, type TransactionFilterValues,
} from '@/components/transactions/filter-sheet';
import { TransactionTotalsBar } from '@/components/transactions/totals-bar';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { useDataRevision } from '@/db/data-context';
import { listCategories } from '@/db/repositories/categories';
import { getEntryReport } from '@/db/repositories/entries';
import { useAsyncData } from '@/hooks/use-async-data';
import { exportLedgerCsv } from '@/services/csv-export';
import { radius, spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';
import type { EntryFilters, EntryGrouping, EntryReport, LedgerEntry } from '@/types';
import { formatCurrency } from '@/utils/currency';
import { formatEntryDate, getDateRange } from '@/utils/dates';

const PAGE_SIZE = 50;
const EMPTY_REPORT: EntryReport & { key: string } = {
  key: '', entries: [], groups: [],
  totals: { count: 0, expensesPaise: 0, creditsPaise: 0, netPaise: 0 },
};

function groupKey(entry: LedgerEntry, grouping: EntryGrouping) {
  return grouping === 'date' ? entry.entryDate : entry.type === 'credit' ? 'credits' : `category:${entry.categoryId}`;
}

export default function TransactionsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { revision } = useDataRevision();
  const { colors } = useAppTheme();
  const [applied, setApplied] = useState<TransactionFilterValues>(() => ({
    range: getDateRange('month'), type: 'all', categoryId: null,
  }));
  const [grouping, setGrouping] = useState<EntryGrouping>('date');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const filters: EntryFilters = {
    dateRange: applied.range ?? undefined, type: applied.type,
    categoryId: applied.categoryId, search, limit,
  };
  const reportKey = JSON.stringify([applied, search, grouping, revision]);
  const result = useAsyncData(async () => ({
    ...await getEntryReport(db, filters, grouping), key: reportKey,
  }), EMPTY_REPORT, `${reportKey}:${limit}`);
  const categories = useAsyncData(() => listCategories(db, true), [], revision);
  // Never label an older request's rows or totals with the newly applied filters.
  const current = result.data.key === reportKey;
  const report = current ? result.data : EMPTY_REPORT;
  const updating = !current;

  const sections = useMemo(() => {
    const grouped = new Map<string, LedgerEntry[]>();
    for (const entry of report.entries) {
      const key = groupKey(entry, grouping);
      const rows = grouped.get(key) ?? [];
      rows.push(entry);
      grouped.set(key, rows);
    }
    return report.groups.filter((group) => grouped.has(group.key)).map((group) => ({
      ...group, data: grouped.get(group.key)!,
      title: grouping === 'date' ? formatEntryDate(group.title) : group.title,
    }));
  }, [grouping, report]);

  const selectedCategory = categories.data.find((category) => category.id === applied.categoryId);
  const activeCount = Number(Boolean(applied.range)) + Number(applied.type !== 'all') + Number(Boolean(applied.categoryId));
  const periodLabel = applied.range?.preset === 'custom'
    ? `${formatEntryDate(applied.range.startDate)} – ${formatEntryDate(applied.range.endDate)}`
    : applied.range?.label ?? 'All dates';

  const clearAll = () => {
    setApplied(clearedTransactionFilters()); setSearch(''); setLimit(PAGE_SIZE);
  };
  const onExport = async () => {
    setExporting(true);
    try {
      await exportLedgerCsv(db, { ...filters, limit: undefined, offset: undefined });
    } catch (error) {
      Alert.alert('Couldn’t export CSV', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen contentStyle={styles.screen}>
      <SectionList
        style={styles.list}
        sections={result.error ? [] : sections}
        keyExtractor={(entry) => entry.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <View style={styles.titleRow}>
              <AppText variant="title">Transactions</AppText>
              <Button compact variant="ghost" icon="download-outline" loading={exporting}
                accessibilityLabel="Export filtered transactions as CSV" onPress={() => void onExport()}>CSV</Button>
            </View>
            <AppText color="muted">Search and filter your complete ledger.</AppText>
            <View style={styles.actions}>
              <View style={styles.flex}><Button compact icon="remove-circle-outline" onPress={() => router.push('/add-expense')}>Expense</Button></View>
              <View style={styles.flex}><Button compact icon="add-circle-outline" variant="secondary" onPress={() => router.push('/add-credit')}>Credit</Button></View>
            </View>
            <TextField label="Search notes" accessibilityLabel="Search transaction notes" placeholder="Lunch, refund, rent…"
              value={search} onChangeText={(value) => { setSearch(value); setLimit(PAGE_SIZE); }} />

            <View style={styles.titleRow}>
              <Button compact variant="secondary" icon="options-outline" accessibilityLabel="Open transaction filters"
                onPress={() => { Keyboard.dismiss(); setFiltersOpen(true); }}>
                Filters{activeCount ? ` (${activeCount})` : ''}
              </Button>
              {activeCount || search ? <Button compact variant="ghost" onPress={clearAll}>Clear all</Button> : null}
            </View>
            <View style={styles.chips}>
              <View style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}>
                <Ionicons name="calendar-outline" size={15} color={colors.textMuted} />
                <AppText variant="caption" color="muted">{periodLabel}</AppText>
              </View>
              {applied.type !== 'all' ? <View style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}>
                <AppText variant="caption" color="muted">{applied.type === 'expense' ? 'Expenses only' : 'Credits only'}</AppText>
              </View> : null}
              {applied.categoryId ? <View style={[styles.chip, { backgroundColor: colors.primarySoft }]}>
                <AppText variant="caption" color="primary">{selectedCategory?.name ?? 'Selected category'}</AppText>
              </View> : null}
            </View>

            <View style={[styles.grouping, { backgroundColor: colors.surfaceMuted }]} accessibilityRole="tablist">
              {(['date', 'category'] as const).map((option) => (
                <Pressable key={option} accessibilityRole="tab" accessibilityState={{ selected: grouping === option }}
                  accessibilityLabel={option === 'date' ? 'Group by date' : 'Group by category'}
                  onPress={() => { setGrouping(option); setLimit(PAGE_SIZE); }}
                  style={[styles.groupButton, grouping === option && { backgroundColor: colors.surface }]}>
                  <Ionicons name={option === 'date' ? 'calendar-outline' : 'pricetags-outline'} size={17}
                    color={grouping === option ? colors.primary : colors.textMuted} />
                  <AppText variant="label" color={grouping === option ? 'primary' : 'muted'}>By {option}</AppText>
                </Pressable>
              ))}
            </View>
            <AppText variant="caption" color="muted">
              {updating ? 'Updating results…' : result.error ? 'Unable to load results'
                : `${report.entries.length} of ${report.totals.count} matching entries`}
            </AppText>
            {grouping === 'category' && current && !result.error && report.groups.length > 1 ? (
              <Card style={styles.categorySummary}>
                <AppText variant="heading">Category totals</AppText>
                <AppText variant="caption" color="muted">Every category in your filtered results</AppText>
                {report.groups.map((group) => (
                  <View key={group.key} style={styles.categoryTotalRow}>
                    <View style={[styles.dot, { backgroundColor: group.color ?? colors.credit }]} />
                    <View style={styles.flex}>
                      <AppText variant="label">{group.title}</AppText>
                      <AppText variant="caption" color="muted">{group.count} {group.count === 1 ? 'entry' : 'entries'}</AppText>
                    </View>
                    <AppText variant="label" color={group.key === 'credits' ? 'credit' : 'expense'}
                      accessibilityLabel={`${group.title} filtered subtotal: ${formatCurrency(group.key === 'credits' ? group.creditsPaise : group.expensesPaise)}`}>
                      {formatCurrency(group.key === 'credits' ? group.creditsPaise : group.expensesPaise)}
                    </AppText>
                  </View>
                ))}
              </Card>
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            {section.color ? <View style={[styles.dot, { backgroundColor: section.color }]} /> : null}
            <AppText variant="heading" style={styles.flex}>{section.title}</AppText>
            <AppText variant="caption" color="muted">{section.count} {section.count === 1 ? 'entry' : 'entries'}</AppText>
          </View>
        )}
        renderItem={({ item }) => (
          <Card style={styles.entryCard} padded={false}>
            <EntryRow entry={item} showDate={grouping === 'category'}
              onPress={() => router.push({ pathname: '/edit-entry', params: { id: item.id } })} />
          </Card>
        )}
        renderSectionFooter={({ section }) => (
          <View style={[styles.subtotal, { borderColor: colors.border }]}>
            <AppText variant="caption" color="muted">
              {grouping === 'date' ? 'Day total' : `${section.title} total`}
              {section.data.length < section.count ? ` · all ${section.count} matches` : ''}
            </AppText>
            <View style={styles.subtotalAmounts}>
              {section.expensesPaise > 0 || applied.type !== 'credit' && section.creditsPaise === 0
                ? <AppText variant="label" color="expense">Expenses {formatCurrency(section.expensesPaise)}</AppText> : null}
              {section.creditsPaise > 0 ? <AppText variant="label" color="credit">Credits {formatCurrency(section.creditsPaise)}</AppText> : null}
            </View>
          </View>
        )}
        ItemSeparatorComponent={() => <View style={styles.itemSeparator} />}
        ListEmptyComponent={result.error
          ? <ErrorState message={result.error.message} onRetry={() => void result.refresh()} />
          : updating ? <LoadingState label="Loading transactions…" />
            : <EmptyState title="No matching entries" message="Try clearing a filter or choosing a different date range." />}
        ListFooterComponent={current && !result.error && report.entries.length < report.totals.count ? (
          <View style={styles.loadMore}>
            <Button variant="ghost" loading={result.loading} onPress={() => setLimit((value) => value + PAGE_SIZE)}>Load more transactions</Button>
            <AppText variant="caption" color="muted">Totals already include every matching entry.</AppText>
          </View>
        ) : null}
      />
      <TransactionTotalsBar totals={current ? report.totals : null} type={applied.type}
        loading={updating} error={Boolean(result.error)} />
      {filtersOpen ? (
        <TransactionFilterSheet value={applied} categories={categories.data}
          categoriesLoading={categories.loading} categoryError={categories.error?.message}
          onRetryCategories={() => void categories.refresh()}
          onClose={() => setFiltersOpen(false)}
          onApply={(next) => { setApplied(next); setLimit(PAGE_SIZE); setFiltersOpen(false); }} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingBottom: 0, paddingHorizontal: 0, paddingTop: 0 },
  list: { flex: 1 },
  listContent: { padding: spacing.lg, paddingBottom: spacing.xl },
  headerContent: { gap: spacing.md, paddingBottom: spacing.lg },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  grouping: { flexDirection: 'row', borderRadius: radius.md, padding: spacing.xs },
  categorySummary: { gap: spacing.sm },
  categoryTotalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  groupButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: radius.sm, paddingVertical: spacing.md },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  dot: { width: 9, height: 9, borderRadius: 5 },
  entryCard: { paddingHorizontal: spacing.md },
  itemSeparator: { height: spacing.sm },
  subtotal: { paddingVertical: spacing.md, marginTop: spacing.sm, marginBottom: spacing.md, borderBottomWidth: 1, gap: spacing.xs },
  subtotalAmounts: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm },
  loadMore: { gap: spacing.sm, marginTop: spacing.lg, alignItems: 'center' },
});
