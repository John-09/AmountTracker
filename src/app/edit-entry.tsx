import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { EntryForm } from '@/components/entries/entry-form';
import { Button } from '@/components/ui/button';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/screen';
import { useDataRevision } from '@/db/data-context';
import { listCategories } from '@/db/repositories/categories';
import { getEntryById } from '@/db/repositories/entries';
import { saveExpenseTemplate } from '@/db/repositories/templates';
import { deleteLedgerEntry, updateLedgerEntry } from '@/features/entries/mutations';
import { useAsyncData } from '@/hooks/use-async-data';

export default function EditEntryScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { revision, refreshData } = useDataRevision();
  const [deleting, setDeleting] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const result = useAsyncData(
    async () => ({
      entry: await getEntryById(db, id),
      categories: await listCategories(db, true),
    }),
    { entry: null, categories: [] },
    `${id}:${revision}`,
  );

  if (result.loading && !result.data.entry) {
    return (
      <Screen includeTopInset={false}>
        <LoadingState label="Loading entry…" />
      </Screen>
    );
  }
  if (result.error || !result.data.entry) {
    return (
      <Screen includeTopInset={false}>
        <ErrorState message={result.error?.message ?? 'This entry no longer exists.'} />
      </Screen>
    );
  }

  const entry = result.data.entry;
  const canSaveTemplate = result.data.categories.some((category) => category.id === entry.categoryId && !category.isArchived);
  const saveTemplate = async () => {
    setSavingTemplate(true);
    try {
      const saved = await saveExpenseTemplate(db, entry);
      if (saved) refreshData();
      Alert.alert(saved ? 'Template saved' : 'Template already exists',
        'You can use it from Quick templates when recording an expense.');
    } catch (error) {
      Alert.alert('Couldn’t save template', error instanceof Error ? error.message : undefined);
    } finally {
      setSavingTemplate(false);
    }
  };
  const confirmDelete = () => {
    Alert.alert('Delete entry?', 'Your balance and reports will update immediately.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setDeleting(true);
          void deleteLedgerEntry(db, entry.id)
            .then(async () => {
              refreshData();
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              router.back();
            })
            .catch((error) => Alert.alert('Couldn’t delete entry', error.message))
            .finally(() => setDeleting(false));
        },
      },
    ]);
  };

  return (
    <EntryForm
      key={entry.updatedAt}
      type={entry.type}
      categories={result.data.categories}
      initial={entry}
      submitLabel="Save changes"
      deleting={deleting}
      onDelete={confirmDelete}
      actions={<>
        <Button variant="ghost" icon="copy-outline" onPress={() => router.push({
          pathname: entry.type === 'expense' ? '/add-expense' : '/add-credit', params: { copy: entry.id },
        })}>Duplicate transaction</Button>
        {canSaveTemplate ? <Button variant="ghost" icon="bookmark-outline" loading={savingTemplate}
          onPress={() => void saveTemplate()}>Save as template</Button> : null}
      </>}
      onSubmit={async (draft) => {
        await updateLedgerEntry(db, entry.id, draft);
        refreshData();
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        router.back();
      }}
    />
  );
}
