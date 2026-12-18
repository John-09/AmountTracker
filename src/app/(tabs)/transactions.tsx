import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, SectionList, StyleSheet, View } from 'react-native';
import type { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useSQLiteContext } from 'expo-sqlite';

import { SwipeableEntry } from '@/components/transactions/swipeable-entry';
import {
  clearedTransactionFilters, TransactionFilterSheet, type TransactionFilterValues,
} from '@/components/transactions/filter-sheet';
import { TransactionTotalsSummary } from '@/components/transactions/totals-summary';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/icon-button';
import { MonthNavigation } from '@/components/ui/month-navigation';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { useDataRevision } from '@/db/data-context';
import { listCategories } from '@/db/repositories/categories';
import { getEntryReport } from '@/db/repositories/entries';
import { deleteLedgerEntry, undoLedgerEntryDeletion } from '@/features/entries/mutations';
import { useAsyncData } from '@/hooks/use-async-data';
import { exportLedgerCsv } from '@/services/csv-export';
import { radius, spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';
import { PAYMENT_LABELS, type EntryFilters, type EntryGrouping, type EntryGroupTotal, type EntryReport, type LedgerEntry } from '@/types';
import { formatCurrency } from '@/utils/currency';
import { createCustomRange, formatEntryDate, getDateRange, isFullCalendarMonth, isValidLocalDate } from '@/utils/dates';

const PAGE_SIZE = 50;
type TransactionSection = EntryGroupTotal & { loadedCount: number; data: LedgerEntry[] };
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
  const { day, selection } = useLocalSearchParams<{ day?: string; selection?: string }>();
  const { revision, refreshData } = useDataRevision();
  const { colors } = useAppTheme();
  const [applied, setApplied] = useState<TransactionFilterValues>(() => ({
    range: getDateRange('month'), type: 'all', categoryId: null,
  }));
  const [grouping, setGrouping] = useState<EntryGrouping>('date');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set());
  const [deleted, setDeleted] = useState<LedgerEntry | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [showTopButton, setShowTopButton] = useState(false);
  const list = useRef<SectionList<LedgerEntry, TransactionSection>>(null);
  const appliedSelection = useRef<string | undefined>(undefined);
  const mutating = useRef(false);
  const openRow = useRef<SwipeableMethods | null>(null);
  useFocusEffect(useCallback(() => () => {
    openRow.current?.close();
    openRow.current = null;
    setDeleted(null);
  }, []));
  useEffect(() => {
    if (!deleted || undoing) return;
    const timeout = setTimeout(() => setDeleted(null), 10000);
    return () => clearTimeout(timeout);
  }, [deleted, undoing]);
  useFocusEffect(useCallback(() => {
    if (!selection || selection === appliedSelection.current || !day || !isValidLocalDate(day)) return;
    appliedSelection.current = selection;
    setApplied({
      ...clearedTransactionFilters(),
      range: createCustomRange(day, day),
    });
    setSearch('');
    setLimit(PAGE_SIZE);
    setGrouping('date');
    setCollapsedGroups(new Set());
    list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
  }, [day, selection]));
  const filters: EntryFilters = {
    dateRange: applied.range ?? undefined, type: applied.type,
    categoryId: applied.categoryId, paymentMethod: applied.paymentMethod, search, limit,
  };
  const reportKey = JSON.stringify([applied, search, grouping]);
  const result = useAsyncData(async () => ({
    ...await getEntryReport(db, filters, grouping), key: reportKey,
  }), EMPTY_REPORT, `${reportKey}:${limit}:${revision}`);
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
      ...group,
      data: collapsedGroups.has(group.key) ? [] : grouped.get(group.key)!,
      loadedCount: grouped.get(group.key)!.length,
      title: grouping === 'date' ? formatEntryDate(group.title) : group.title,
    }));
  }, [collapsedGroups, grouping, report]);

  const selectedCategory = categories.data.find((category) => category.id === applied.categoryId);
  const activeCount = Number(Boolean(applied.range)) + Number(applied.type !== 'all')
    + Number(Boolean(applied.categoryId)) + Number(Boolean(applied.paymentMethod));
  const periodLabel = applied.range?.preset === 'custom'
    ? applied.range.startDate === applied.range.endDate ? formatEntryDate(applied.range.startDate)
      : `${formatEntryDate(applied.range.startDate)} – ${formatEntryDate(applied.range.endDate)}`
    : applied.range?.label ?? 'All dates';

  const clearAll = () => {
    setApplied(clearedTransactionFilters()); setSearch(''); setLimit(PAGE_SIZE);
  };
  const toggleGroup = (key: string) => {
    setCollapsedGroups((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const remove = async (entry: LedgerEntry) => {
    if (mutating.current) return;
    mutating.current = true;
    try {
      const removed = await deleteLedgerEntry(db, entry.id);
      if (removed) {
        setDeleted(removed);
        refreshData();
      }
    } catch (error) {
      Alert.alert('Couldn’t delete transaction', error instanceof Error ? error.message : undefined);
    } finally {
      mutating.current = false;
    }
  };
  const undo = async () => {
    if (!deleted || mutating.current) return;
    mutating.current = true;
    setUndoing(true);
    try {
      await undoLedgerEntryDeletion(db, deleted);
      setDeleted(null);
      refreshData();
    } catch (error) {
      Alert.alert('Couldn’t undo deletion', error instanceof Error ? error.message : undefined);
    } finally {
      setUndoing(false);
      mutating.current = false;
    }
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
      <SectionList<LedgerEntry, TransactionSection>
        ref={list}
        style={styles.list}
        sections={result.error ? [] : sections}
        keyExtractor={(entry) => entry.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        onScroll={(event) => setShowTopButton(event.nativeEvent.contentOffset.y > 560)}
        scrollEventThrottle={80}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.headerContent}>
            <PageHeader title="Transactions" eyebrow="Your ledger" subtitle="Search and filter your complete ledger."
              action={<View style={styles.headerActions}>
                <IconButton icon="download-outline" label="Export filtered transactions as CSV" loading={exporting} onPress={() => void onExport()} />
                <IconButton icon="add-outline" label="Add transaction" primary onPress={() => Alert.alert('Add transaction', 'What would you like to record?', [
                  { text: 'Expense', onPress: () => router.push('/add-expense') },
                  { text: 'Credit', onPress: () => router.push('/add-credit') },
                  { text: 'Cancel', style: 'cancel' },
                ])} />
              </View>} />
            <View style={styles.searchRow}>
              <View style={styles.flex}>
                <TextField label="Search notes" hideLabel variant="search" accessibilityLabel="Search transaction notes" placeholder="Search your notes"
                  value={search} onChangeText={(value) => { setSearch(value); setLimit(PAGE_SIZE); }} />
              </View>
              <Button compact variant="ghost" icon="options-outline" accessibilityLabel="Open transaction filters"
                onPress={() => { Keyboard.dismiss(); setFiltersOpen(true); }}>
                Filters{activeCount ? ` · ${activeCount}` : ''}
              </Button>
            </View>
            <View style={styles.chips}>
              {applied.range && isFullCalendarMonth(applied.range) ? (
                <MonthNavigation range={applied.range} onChange={(range) => {
                  setApplied((previous) => ({ ...previous, range }));
                  setLimit(PAGE_SIZE);
                }} />
              ) : <View style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}>
                <Ionicons name="calendar-outline" size={15} color={colors.textMuted} />
                <AppText variant="caption" color="muted">{periodLabel}</AppText>
              </View>}
              {applied.type !== 'all' ? <View style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}>
                <AppText variant="caption" color="muted">{applied.type === 'expense' ? 'Expenses only' : 'Credits only'}</AppText>
              </View> : null}
              {applied.categoryId ? <View style={[styles.chip, { backgroundColor: colors.primarySoft }]}>
                <AppText variant="caption" color="primary">{selectedCategory?.name ?? 'Selected category'}</AppText>
              </View> : null}
              {applied.paymentMethod ? <View style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}>
                <AppText variant="caption" color="muted">
                  {applied.paymentMethod === 'unspecified' ? 'Payment unspecified' : PAYMENT_LABELS[applied.paymentMethod]}
                </AppText>
              </View> : null}
              {activeCount || search ? <Button compact variant="text" onPress={clearAll}>Clear all</Button> : null}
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
                <AppText variant="label">Category totals</AppText>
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
          <Pressable style={styles.sectionHeader} accessibilityRole="button"
            accessibilityLabel={`${section.title}, ${section.count} ${section.count === 1 ? 'entry' : 'entries'}`}
            accessibilityState={{ expanded: !collapsedGroups.has(section.key) }}
            onPress={() => toggleGroup(section.key)}>
            {section.color ? <View style={[styles.dot, { backgroundColor: section.color }]} /> : null}
            <AppText variant="label" color="muted" style={styles.flex}>{section.title}</AppText>
            <AppText variant="caption" color="muted">{section.count} {section.count === 1 ? 'entry' : 'entries'}</AppText>
            <Ionicons name={collapsedGroups.has(section.key) ? 'chevron-forward' : 'chevron-down'} size={16} color={colors.textMuted} />
          </Pressable>
        )}
        renderItem={({ item, index }) => (
          <View style={[styles.entryCard, { backgroundColor: colors.surface, borderBottomColor: colors.border }, index === 0 && styles.firstEntry]}>
            <SwipeableEntry entry={item} showDate={grouping === 'category'}
              onEdit={() => router.push({ pathname: '/edit-entry', params: { id: item.id } })}
              onDuplicate={() => router.push({
                pathname: item.type === 'expense' ? '/add-expense' : '/add-credit', params: { copy: item.id },
              })}
              onOpen={(row) => {
                if (openRow.current !== row) openRow.current?.close();
                openRow.current = row;
              }}
              onDelete={() => void remove(item)} />
          </View>
        )}
        renderSectionFooter={({ section }) => (
          <View style={[styles.subtotal, collapsedGroups.has(section.key) && styles.firstEntry, { backgroundColor: colors.surface }]}>
            <AppText variant="caption" color="muted">
              {grouping === 'date' ? 'Day total' : `${section.title} total`}
              {section.loadedCount < section.count ? ` · all ${section.count} matches` : ''}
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
        ListFooterComponent={
          <View style={styles.footer}>
            {current && !result.error && report.entries.length < report.totals.count ? (
              <View style={styles.loadMore}>
                <Button variant="ghost" loading={result.loading} onPress={() => setLimit((value) => value + PAGE_SIZE)}>Load more transactions</Button>
                <AppText variant="caption" color="muted">Totals already include every matching entry.</AppText>
              </View>
            ) : null}
            <TransactionTotalsSummary totals={current ? report.totals : null} type={applied.type}
              loading={updating} error={Boolean(result.error)} />
          </View>
        }
      />
      {showTopButton ? <View style={styles.topButton}>
        <IconButton icon="chevron-up" label="Scroll to top"
          onPress={() => list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: true })} />
      </View> : null}
      {deleted ? (
        <View style={[styles.undo, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AppText variant="label" style={styles.flex} accessibilityLiveRegion="polite">Transaction deleted</AppText>
          <Button compact variant="text" loading={undoing} onPress={() => void undo()}>Undo</Button>
        </View>
      ) : null}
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
  listContent: { padding: 20, paddingTop: 16, paddingBottom: 24 },
  headerContent: { gap: 12, paddingBottom: 4 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  headerActions: { flexDirection: 'row', gap: 8 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 },
  grouping: { flexDirection: 'row', borderRadius: radius.md, padding: spacing.xs },
  categorySummary: { gap: 8, padding: 14 },
  categoryTotalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 2 },
  groupButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, borderRadius: 9, paddingVertical: 9 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingTop: 18, paddingBottom: 9 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  entryCard: { paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  itemSeparator: { height: 0 },
  firstEntry: { borderTopLeftRadius: 14, borderTopRightRadius: 14, overflow: 'hidden' },
  subtotal: { padding: 12, marginBottom: 8, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, gap: 4 },
  subtotalAmounts: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm },
  footer: { gap: spacing.lg, marginTop: spacing.lg },
  loadMore: { gap: spacing.sm, alignItems: 'center' },
  undo: { position: 'absolute', top: 8, left: 20, right: 20, flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderRadius: 12, paddingLeft: 14, paddingRight: 6 },
  topButton: { position: 'absolute', top: 12, right: 20 },
});
