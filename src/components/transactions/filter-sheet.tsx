import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { radius, spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';
import {
  PAYMENT_LABELS, PAYMENT_METHODS, type DatePreset, type DateRange, type EntryType, type ExpenseCategory,
  type PaymentMethod,
} from '@/types';
import { createCustomRange, getDateRange } from '@/utils/dates';

export interface TransactionFilterValues {
  range: DateRange | null;
  type: EntryType | 'all';
  categoryId: string | null;
  paymentMethod?: PaymentMethod | 'unspecified' | null;
}

export function clearedTransactionFilters(): TransactionFilterValues {
  return { range: null, type: 'all', categoryId: null };
}

const DATE_OPTIONS: { key: DatePreset | 'all'; label: string }[] = [
  { key: 'all', label: 'All dates' },
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'previousMonth', label: 'Last month' },
  { key: 'custom', label: 'Custom dates' },
];

export function TransactionFilterSheet({
  value, categories, categoriesLoading = false, categoryError, onRetryCategories, onApply, onClose,
}: {
  value: TransactionFilterValues;
  categories: ExpenseCategory[];
  categoriesLoading?: boolean;
  categoryError?: string;
  onRetryCategories?: () => void;
  onApply: (next: TransactionFilterValues) => void;
  onClose: () => void;
}) {
  const { colors } = useAppTheme();
  const [preset, setPreset] = useState<DatePreset | 'all'>(value.range?.preset ?? 'all');
  const [startDate, setStartDate] = useState(value.range?.startDate ?? getDateRange('month').startDate);
  const [endDate, setEndDate] = useState(value.range?.endDate ?? getDateRange('month').endDate);
  const [type, setType] = useState(value.type);
  const [categoryId, setCategoryId] = useState(value.categoryId);
  const [paymentMethod, setPaymentMethod] = useState(value.paymentMethod);
  const [error, setError] = useState<string | null>(null);

  const apply = () => {
    try {
      const range = preset === 'all' ? null
        : preset === 'custom' ? createCustomRange(startDate, endDate) : getDateRange(preset);
      onApply({ range, type, categoryId: type === 'credit' ? null : categoryId,
        ...(paymentMethod ? { paymentMethod } : {}) });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Choose a valid date range.');
    }
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss filters" />
        <SafeAreaView
          edges={['bottom']}
          style={[styles.sheet, { backgroundColor: colors.background }]}
          accessibilityViewIsModal
        >
          <View style={styles.heading}>
            <View style={styles.flex}>
              <AppText variant="heading">Filter transactions</AppText>
              <AppText variant="caption" color="muted">Choose what to include in your totals.</AppText>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close filters" style={styles.close}>
              <Ionicons name="close" size={25} color={colors.text} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.group}>
              <AppText variant="label">Date range</AppText>
              <View style={styles.options}>
                {DATE_OPTIONS.map((option) => (
                  <Button key={option.key} compact variant={preset === option.key ? 'secondary' : 'ghost'}
                    selected={preset === option.key}
                    accessibilityLabel={`Date filter: ${option.label}`}
                    onPress={() => { setPreset(option.key); setError(null); }}>
                    {option.label}
                  </Button>
                ))}
              </View>
              {preset === 'custom' ? (
                <View style={styles.group}>
                  <DateField label="From date" value={startDate} onChange={(date) => { setStartDate(date); setError(null); }} />
                  <DateField label="To date" value={endDate} onChange={(date) => { setEndDate(date); setError(null); }} />
                  <AppText variant="caption" color="muted">Both the first and last day are included.</AppText>
                </View>
              ) : null}
              {error ? <AppText color="expense" accessibilityRole="alert">{error}</AppText> : null}
            </View>

            <View style={styles.group}>
              <AppText variant="label">Entry type</AppText>
              <View style={styles.options}>
                {(['all', 'expense', 'credit'] as const).map((option) => (
                  <Button key={option} compact variant={type === option ? 'secondary' : 'ghost'}
                    selected={type === option}
                    accessibilityLabel={`Type filter: ${option === 'all' ? 'All types' : option === 'expense' ? 'Expenses' : 'Credits'}`}
                    onPress={() => { setType(option); if (option !== 'expense') setCategoryId(null); }}>
                    {option === 'all' ? 'All types' : option === 'expense' ? 'Expenses' : 'Credits'}
                  </Button>
                ))}
              </View>
            </View>

            <View style={styles.group}>
              <AppText variant="label">Category</AppText>
              <AppText variant="caption" color="muted">
                {type === 'credit' ? 'Credits do not have an expense category.' : 'Choosing a category shows expenses only.'}
              </AppText>
              {categoryError && type !== 'credit' ? (
                <View style={styles.group}>
                  <AppText color="expense">{categoryError}</AppText>
                  {onRetryCategories ? <Button compact variant="ghost" onPress={onRetryCategories}>Retry categories</Button> : null}
                </View>
              ) : categoriesLoading && categories.length === 0 ? <AppText color="muted">Loading categories…</AppText> : null}
              {type !== 'credit' ? (
                <View style={styles.options}>
                  <Button compact variant={categoryId === null ? 'secondary' : 'ghost'}
                    selected={categoryId === null}
                    accessibilityLabel="Category filter: All categories" onPress={() => setCategoryId(null)}>
                    All categories
                  </Button>
                  {categories.map((category) => (
                    <Button key={category.id} compact variant={categoryId === category.id ? 'secondary' : 'ghost'}
                      selected={categoryId === category.id}
                      accessibilityLabel={`Category filter: ${category.name}`}
                      onPress={() => { setCategoryId(category.id); setType('expense'); }}>
                      {category.name}{category.isArchived ? ' (archived)' : ''}
                    </Button>
                  ))}
                </View>
              ) : null}
            </View>

            <View style={styles.group}>
              <AppText variant="label">Payment method</AppText>
              <View style={styles.options}>
                {([null, ...PAYMENT_METHODS, 'unspecified'] as const).map((method) => {
                  const label = method === 'unspecified' ? 'Unspecified' : method ? PAYMENT_LABELS[method] : 'All methods';
                  const selected = (paymentMethod ?? null) === method;
                  return <Button key={method ?? 'all'} compact selected={selected}
                    variant={selected ? 'secondary' : 'ghost'} accessibilityLabel={`Payment filter: ${label}`}
                    onPress={() => setPaymentMethod(method)}>{label}</Button>;
                })}
              </View>
            </View>
          </ScrollView>

          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <Button compact variant="ghost" onPress={() => {
              setPreset('all'); setType('all'); setCategoryId(null); setPaymentMethod(null); setError(null);
            }}>Reset</Button>
            <View style={styles.flex}><Button icon="checkmark-outline" onPress={apply}>Apply filters</Button></View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000066' },
  sheet: { maxHeight: '92%', borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, overflow: 'hidden' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: 20 },
  close: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 20, gap: 20 },
  group: { gap: spacing.md },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderTopWidth: 1 },
});
