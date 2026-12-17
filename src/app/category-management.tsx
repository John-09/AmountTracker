import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/icon-button';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { useDataRevision } from '@/db/data-context';
import {
  createCategory,
  deleteCategory,
  listCategories,
  reorderCategories,
  setCategoryArchived,
  updateCategory,
} from '@/db/repositories/categories';
import { useAsyncData } from '@/hooks/use-async-data';
import { categoryPalette, radius, spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';
import type { ExpenseCategory } from '@/types';

const ICONS = [
  'restaurant-outline',
  'basket-outline',
  'bus-outline',
  'bag-handle-outline',
  'home-outline',
  'receipt-outline',
  'medkit-outline',
  'game-controller-outline',
  'school-outline',
  'airplane-outline',
  'sparkles-outline',
  'ellipsis-horizontal-circle-outline',
] as const;

export default function CategoryManagementScreen() {
  const db = useSQLiteContext();
  const { revision, refreshData } = useDataRevision();
  const { colors } = useAppTheme();
  const result = useAsyncData(() => listCategories(db, true), [], revision);
  const [editing, setEditing] = useState<ExpenseCategory | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<string>(ICONS[0]);
  const [color, setColor] = useState(categoryPalette[0]);
  const [saving, setSaving] = useState(false);

  const openEditor = (category: ExpenseCategory | null) => {
    setEditing(category);
    setName(category?.name ?? '');
    setIcon(category?.icon ?? ICONS[0]);
    setColor(category?.color ?? categoryPalette[0]);
    setModalOpen(true);
  };

  if (result.loading && result.data.length === 0) {
    return (
      <Screen>
        <LoadingState label="Loading categories…" />
      </Screen>
    );
  }
  if (result.error) {
    return (
      <Screen>
        <ErrorState message={result.error.message} onRetry={() => void result.refresh()} />
      </Screen>
    );
  }

  const active = result.data.filter((category) => !category.isArchived);
  const archived = result.data.filter((category) => category.isArchived);

  const save = async () => {
    setSaving(true);
    try {
      if (editing) await updateCategory(db, editing.id, { name, icon, color });
      else await createCategory(db, { name, icon, color });
      refreshData();
      setModalOpen(false);
    } catch (error) {
      Alert.alert('Couldn’t save category', error instanceof Error ? error.message : 'Please use another name.');
    } finally {
      setSaving(false);
    }
  };

  const move = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= active.length) return;
    const reordered = [...active];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    await reorderCategories(db, reordered.map((category) => category.id));
    refreshData();
  };

  const confirmDelete = (category: ExpenseCategory) => {
    Alert.alert('Delete category?', 'Only unused custom categories can be deleted.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void deleteCategory(db, category.id)
            .then(refreshData)
            .catch((error) => Alert.alert('Can’t delete category', error.message)),
      },
    ]);
  };

  const manageCategory = (category: ExpenseCategory) => Alert.alert(category.name, 'Manage this category', [
    { text: 'Edit category', onPress: () => openEditor(category) },
    { text: category.isArchived ? 'Unarchive' : 'Archive', onPress: () => {
      void setCategoryArchived(db, category.id, !category.isArchived).then(refreshData)
        .catch((error) => Alert.alert('Couldn’t update category', error.message));
    } },
    ...(!category.isDefault ? [{ text: 'Delete category', style: 'destructive' as const, onPress: () => confirmDelete(category) }] : []),
    { text: 'Cancel', style: 'cancel' },
  ]);

  const renderCategory = (category: ExpenseCategory, index?: number) => (
    <Card key={category.id} style={styles.categoryCard}>
      <View style={[styles.categoryIcon, { backgroundColor: `${category.color}15` }]}>
        <Ionicons name={category.icon as React.ComponentProps<typeof Ionicons>['name']} size={18} color={category.color} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${category.name}`} onPress={() => openEditor(category)} style={styles.flex}>
        <AppText variant="label" numberOfLines={1}>{category.name}</AppText>
        <AppText variant="caption" color="muted">{category.isArchived ? 'Archived' : category.isDefault ? 'Default category' : 'Custom category'}</AppText>
      </Pressable>
      {typeof index === 'number' ? <View style={styles.reorderButtons}>
        {([-1, 1] as const).map((direction) => {
          const disabled = index + direction < 0 || index + direction >= active.length;
          return <Pressable key={direction} accessibilityRole="button" accessibilityLabel={`Move ${category.name} ${direction < 0 ? 'up' : 'down'}`}
            disabled={disabled} hitSlop={4} style={styles.reorderButton}
            onPress={() => void move(index, direction).catch((error) => Alert.alert('Couldn’t reorder categories', error.message))}>
            <Ionicons name={direction < 0 ? 'chevron-up' : 'chevron-down'} size={17} color={disabled ? colors.border : colors.textMuted} />
          </Pressable>;
        })}
      </View> : null}
      <IconButton icon="ellipsis-horizontal" label={`Manage ${category.name}`} onPress={() => manageCategory(category)} />
    </Card>
  );

  return (
    <>
      <Screen scroll includeTopInset={false} contentStyle={styles.screen}>
        <PageHeader title="Categories" subtitle="Keep your spending organized."
          action={<IconButton icon="add-outline" label="New category" primary onPress={() => openEditor(null)} />} />
        <AppText variant="eyebrow" color="muted">Active · {active.length}</AppText>
        {active.map((category, index) => renderCategory(category, index))}
        {archived.length ? (
          <>
            <AppText variant="heading" style={styles.archivedHeading}>
              Archived
            </AppText>
            {archived.map((category) => renderCategory(category))}
          </>
        ) : null}
      </Screen>

      <Modal visible={modalOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setModalOpen(false)}>
        <Screen scroll includeBottomInset contentStyle={styles.modalContent}>
          <View style={styles.modalHeader}>
            <AppText variant="title">{editing ? 'Edit category' : 'New category'}</AppText>
            <IconButton icon="close" label="Close category editor" onPress={() => setModalOpen(false)} />
          </View>
          <TextField label="Name" value={name} onChangeText={setName} maxLength={30} placeholder="Category name" />
          <View style={styles.pickerGroup}>
            <AppText variant="label">Icon</AppText>
            <View style={styles.pickerRow}>
              {ICONS.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setIcon(item)}
                  style={[
                    styles.pickerItem,
                    { borderColor: item === icon ? colors.primary : colors.border, backgroundColor: colors.surface },
                  ]}
                >
                  <Ionicons name={item} size={24} color={item === icon ? colors.primary : colors.textMuted} />
                </Pressable>
              ))}
            </View>
          </View>
          <View style={styles.pickerGroup}>
            <AppText variant="label">Color</AppText>
            <View style={styles.colorGrid}>
              {categoryPalette.map((item) => (
                <Pressable
                  key={item}
                  accessibilityLabel={`Select color ${item}`}
                  onPress={() => setColor(item)}
                  style={[styles.colorItem, { backgroundColor: item, borderColor: item === color ? colors.text : item }]}
                >
                  {item === color ? <Ionicons name="checkmark" size={20} color="#FFFFFF" /> : null}
                </Pressable>
              ))}
            </View>
          </View>
          <Button onPress={() => void save()} loading={saving} disabled={!name.trim()}>
            {editing ? 'Save category' : 'Create category'}
          </Button>
        </Screen>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 10 },
  intro: { gap: spacing.lg, marginBottom: spacing.sm },
  flex: { flex: 1 },
  categoryCard: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 12 },
  categoryIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  reorderButtons: { flexDirection: 'row' },
  reorderButton: { width: 28, height: 40, alignItems: 'center', justifyContent: 'center' },
  archivedHeading: { marginTop: spacing.lg },
  modalContent: { gap: spacing.xl },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pickerGroup: { gap: spacing.md },
  pickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pickerItem: { width: 44, height: 44, borderRadius: radius.md, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  colorItem: { width: 46, height: 46, borderRadius: 23, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
});
