import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { EntryForm } from '@/components/entries/entry-form';
import { Screen } from '@/components/ui/screen';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useDataRevision } from '@/db/data-context';
import { listCategories } from '@/db/repositories/categories';
import { getEntryById } from '@/db/repositories/entries';
import { listExpenseTemplates, removeExpenseTemplate } from '@/db/repositories/templates';
import { createLedgerEntry } from '@/features/entries/mutations';
import { useAsyncData } from '@/hooks/use-async-data';
import type { EntryType } from '@/types';
import { isValidLocalDate, toLocalDateString } from '@/utils/dates';

export function NewEntryScreen({ type }: { type: EntryType }) {
  const db = useSQLiteContext();
  const router = useRouter();
  const { copy, date } = useLocalSearchParams<{ copy?: string; date?: string }>();
  const { revision, refreshData } = useDataRevision();
  const result = useAsyncData(async () => {
    const original = copy ? await getEntryById(db, copy) : null;
    if (copy && original?.type !== type) throw new Error('This transaction is no longer available to duplicate.');
    return {
      copy,
      original,
      categories: type === 'expense' ? await listCategories(db) : [],
      templates: type === 'expense' ? await listExpenseTemplates(db) : [],
    };
  }, null, `${copy ?? ''}:${type}:${revision}`);
  const data = result.data;
  if (result.error) return <Screen includeTopInset={false}>
    <ErrorState message={result.error.message} onRetry={() => void result.refresh()} />
  </Screen>;
  if (!data || data.copy !== copy) return <Screen includeTopInset={false}><LoadingState label="Loading entry form…" /></Screen>;

  const requestedDate = date && isValidLocalDate(date) ? date : toLocalDateString();
  const { original, categories, templates } = data;
  const copyCategory = categories.find((category) => category.id === original?.categoryId);
  const initial = original
    ? { entryDate: requestedDate, amountPaise: original.amountPaise, note: original.note, paymentMethod: original.paymentMethod, categoryId: copyCategory?.id ?? null }
    : { entryDate: requestedDate };

  return (
    <EntryForm key={copy ?? type} type={type} categories={categories} initial={initial} templates={templates}
      onRemoveTemplate={async (id) => {
        await removeExpenseTemplate(db, id);
        await result.refresh();
      }}
      submitLabel={type === 'expense' ? 'Save expense' : 'Add credit'}
      onSubmit={async (draft) => {
        await createLedgerEntry(db, draft);
        refreshData();
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        router.back();
      }}
    />
  );
}
