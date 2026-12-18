import { zodResolver } from '@hookform/resolvers/zod';
import { useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';
import { z } from 'zod';

import { spacing } from '@/theme/tokens';
import { PAYMENT_LABELS, PAYMENT_METHODS, type EntryDraft, type EntryType, type ExpenseCategory, type ExpenseTemplate } from '@/types';
import { paiseToInput, parseAmountToPaise } from '@/utils/currency';
import { isValidLocalDate, toLocalDateString } from '@/utils/dates';

import { AppText } from '../ui/app-text';
import { Card } from '../ui/card';
import { Button } from '../ui/button';
import { DateField } from '../ui/date-field';
import { Screen } from '../ui/screen';
import { TextField } from '../ui/text-field';
import { CategoryPicker } from './category-picker';
import { TemplatePicker } from './template-picker';

const entryFormSchema = z.object({
  amount: z.string().refine((value) => parseAmountToPaise(value) !== null, 'Enter a valid amount.'),
  entryDate: z.string().refine(isValidLocalDate, 'Choose a valid date.'),
  note: z.string().max(120, 'Keep the note within 120 characters.'),
  categoryId: z.string().nullable(),
  paymentMethod: z.enum(PAYMENT_METHODS).nullable(),
});

type EntryFormValues = z.infer<typeof entryFormSchema>;

interface EntryFormProps {
  type: EntryType;
  categories?: ExpenseCategory[];
  initial?: Partial<EntryDraft>;
  submitLabel: string;
  onSubmit: (draft: EntryDraft) => Promise<void>;
  onDelete?: () => void;
  deleting?: boolean;
  actions?: ReactNode;
  templates?: ExpenseTemplate[];
  onRemoveTemplate?: (id: string) => Promise<void>;
}

export function EntryForm({
  type,
  categories = [],
  initial,
  submitLabel,
  onSubmit,
  onDelete,
  deleting = false,
  actions,
  templates = [],
  onRemoveTemplate,
}: EntryFormProps) {
  const [showPaymentMethods, setShowPaymentMethods] = useState(false);
  const {
    control,
    handleSubmit,
    setError,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<EntryFormValues>({
    resolver: zodResolver(entryFormSchema),
    defaultValues: {
      amount: initial?.amountPaise ? paiseToInput(initial.amountPaise) : '',
      entryDate: initial?.entryDate ?? toLocalDateString(),
      note: initial?.note ?? '',
      paymentMethod: initial?.paymentMethod ?? null,
      categoryId: initial?.categoryId !== undefined
        ? initial.categoryId : type === 'expense' ? categories[0]?.id ?? null : null,
    },
  });

  const submit = handleSubmit(async (values) => {
    if (type === 'expense' && !values.categoryId) {
      setError('categoryId', { message: 'Choose an expense category.' });
      return;
    }

    try {
      await onSubmit({
        type,
        amountPaise: parseAmountToPaise(values.amount)!,
        categoryId: type === 'expense' ? values.categoryId : null,
        entryDate: values.entryDate,
        note: values.note.trim() || null,
        paymentMethod: values.paymentMethod,
      });
    } catch (caught) {
      setError('root', {
        message: caught instanceof Error ? caught.message : 'Unable to save this entry.',
      });
    }
  });

  return (
    <Screen scroll keyboardAware includeBottomInset includeTopInset={false} contentStyle={styles.content}>
        <View style={styles.intro}>
          <AppText variant="eyebrow" color="primary">{onDelete ? 'Update transaction' : 'New transaction'}</AppText>
          <AppText variant="title">{type === 'expense' ? 'Record expense' : 'Add credit'}</AppText>
          <AppText variant="caption" color="muted">
            {type === 'expense'
              ? 'Your balance and reports update as soon as you save.'
              : 'Add money received without assigning an income category.'}
          </AppText>
        </View>

        {templates.length && onRemoveTemplate ? (
          <TemplatePicker templates={templates} categories={categories} onRemove={onRemoveTemplate}
            onSelect={(template) => {
              setValue('amount', paiseToInput(template.amountPaise), { shouldDirty: true });
              setValue('categoryId', template.categoryId, { shouldDirty: true });
              setValue('note', template.note, { shouldDirty: true });
              setValue('paymentMethod', template.paymentMethod ?? null, { shouldDirty: true });
              clearErrors(['amount', 'categoryId', 'note']);
            }} />
        ) : null}

        <Card style={styles.amountPanel}>
        <Controller
          control={control}
          name="amount"
          render={({ field: { onBlur, onChange, value } }) => (
            <TextField
              autoFocus={!initial?.amountPaise}
              label="Amount"
              variant="amount"
              placeholder="₹ 0.00"
              keyboardType="decimal-pad"
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.amount?.message}
            />
          )}
        />
        <AppText variant="caption" color="muted" style={styles.currencyLabel}>Indian rupee · INR</AppText>
        </Card>

        {type === 'expense' ? (
          <Controller
            control={control}
            name="categoryId"
            render={({ field: { onChange, value } }) => (
              <CategoryPicker
                categories={categories}
                value={value}
                onChange={onChange}
                error={errors.categoryId?.message}
              />
            )}
          />
        ) : null}

        <Card style={styles.details}>
        <Controller
          control={control}
          name="entryDate"
          render={({ field: { onChange, value } }) => (
            <DateField
              label="Date"
              value={value}
              onChange={onChange}
              maximumDate={new Date()}
              error={errors.entryDate?.message}
            />
          )}
        />

        <Controller control={control} name="paymentMethod" render={({ field: { value, onChange } }) => (
          <View style={styles.payment}>
            <AppText variant="label" color="muted">Payment method</AppText>
            <Button compact variant="ghost" icon={showPaymentMethods ? 'chevron-up' : 'chevron-down'}
              accessibilityLabel="Choose payment method" onPress={() => setShowPaymentMethods((open) => !open)}>
              {value ? PAYMENT_LABELS[value] : 'Unspecified'}
            </Button>
            {showPaymentMethods ? <View style={styles.paymentOptions}>
              {[null, ...PAYMENT_METHODS].map((method) => (
                <Button key={method ?? 'unspecified'} compact selected={value === method}
                  variant={value === method ? 'secondary' : 'ghost'}
                  onPress={() => { onChange(method); setShowPaymentMethods(false); }}>
                  {method ? PAYMENT_LABELS[method] : 'Unspecified'}
                </Button>
              ))}
            </View> : null}
          </View>
        )} />

        <Controller
          control={control}
          name="note"
          render={({ field: { onBlur, onChange, value } }) => (
            <TextField
              label="Note (optional)"
              placeholder={type === 'expense' ? 'Lunch, auto ride…' : 'Opening balance, refund…'}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              error={errors.note?.message}
              maxLength={120}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              style={styles.noteInput}
            />
          )}
        />
        </Card>

        {errors.root?.message ? (
          <AppText color="expense">{errors.root.message}</AppText>
        ) : null}
        <Button
          onPress={() => void submit()}
          loading={isSubmitting}
          icon={type === 'expense' ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'}
        >
          {submitLabel}
        </Button>
        {actions}
        {onDelete ? (
          <Button variant="danger" icon="trash-outline" onPress={onDelete} loading={deleting}>
            Delete entry
          </Button>
        ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20 },
  intro: { gap: spacing.sm },
  amountPanel: { paddingVertical: 20 },
  currencyLabel: { textAlign: 'center', fontSize: 11 },
  details: { gap: 18 },
  payment: { alignItems: 'flex-start', gap: 8 },
  paymentOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  noteInput: { minHeight: 76 },
});
