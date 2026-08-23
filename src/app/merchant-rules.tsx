import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { CategoryPicker } from '@/components/entries/category-picker';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/screen';
import { useDataRevision } from '@/db/data-context';
import { listCategories } from '@/db/repositories/categories';
import {
  deleteMerchantCategoryRule,
  listMerchantCategoryRules,
  upsertMerchantCategoryRule,
} from '@/db/repositories/merchant-rules';
import { useAsyncData } from '@/hooks/use-async-data';
import { radius, spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';
import type { MerchantCategoryRule } from '@/types';

export default function MerchantRulesScreen() {
  const db = useSQLiteContext();
  const { revision, refreshData } = useDataRevision();
  const { colors } = useAppTheme();
  const result = useAsyncData(
    async () => ({
      rules: await listMerchantCategoryRules(db),
      categories: await listCategories(db),
    }),
    { rules: [], categories: [] },
    revision,
  );
  const [editing, setEditing] = useState<MerchantCategoryRule | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [autoAdd, setAutoAdd] = useState(true);
  const [saving, setSaving] = useState(false);

  const openEditor = (rule: MerchantCategoryRule) => {
    setEditing(rule);
    setCategoryId(
      result.data.categories.some((category) => category.id === rule.categoryId)
        ? rule.categoryId
        : result.data.categories[0]?.id ?? null,
    );
    setAutoAdd(rule.autoAdd);
  };

  if (result.loading && result.data.rules.length === 0) {
    return (
      <Screen>
        <LoadingState label="Loading merchant rules…" />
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

  const save = async () => {
    if (!editing || !categoryId) return;
    setSaving(true);
    try {
      await upsertMerchantCategoryRule(db, editing.merchantNormalized, categoryId, autoAdd);
      setEditing(null);
      refreshData();
    } catch (error) {
      Alert.alert('Couldn’t save rule', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const remove = (rule: MerchantCategoryRule) => {
    Alert.alert(
      `Remove ${rule.merchantNormalized}?`,
      'Future payments from this merchant will return to the review queue.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove rule',
          style: 'destructive',
          onPress: () =>
            void deleteMerchantCategoryRule(db, rule.id)
              .then(refreshData)
              .catch((error) =>
                Alert.alert('Couldn’t remove rule', error instanceof Error ? error.message : 'Please try again.'),
              ),
        },
      ],
    );
  };

  return (
    <>
      <Screen scroll contentStyle={styles.screen}>
        <View style={styles.intro}>
          <AppText color="muted">
            Rules are created only when you choose “Remember this merchant” while reviewing a transaction.
          </AppText>
        </View>

        {result.data.rules.length === 0 ? (
          <Card>
            <EmptyState
              icon="flash-outline"
              title="No merchant rules"
              message="Review a detected payment and explicitly remember its category to create one."
            />
          </Card>
        ) : (
          result.data.rules.map((rule) => (
            <Card key={rule.id} style={styles.ruleCard}>
              <View
                style={[
                  styles.ruleIcon,
                  { backgroundColor: `${rule.categoryColor ?? colors.primary}20` },
                ]}
              >
                <Ionicons
                  name={(rule.categoryIcon ?? 'storefront-outline') as React.ComponentProps<typeof Ionicons>['name']}
                  size={22}
                  color={rule.categoryColor ?? colors.primary}
                />
              </View>
              <View style={styles.flex}>
                <AppText variant="label">{rule.merchantNormalized}</AppText>
                <AppText variant="caption" color="muted">
                  {rule.categoryName ?? 'Unavailable category'}
                  {rule.categoryIsArchived ? ' (archived) · Auto-add paused' : ` · ${rule.autoAdd ? 'Auto-add on' : 'Review each payment'}`}
                </AppText>
              </View>
              <Pressable accessibilityLabel={`Edit ${rule.merchantNormalized} rule`} onPress={() => openEditor(rule)}>
                <Ionicons name="create-outline" size={22} color={colors.primary} />
              </Pressable>
              <Pressable accessibilityLabel={`Remove ${rule.merchantNormalized} rule`} onPress={() => remove(rule)}>
                <Ionicons name="trash-outline" size={21} color={colors.expense} />
              </Pressable>
            </Card>
          ))
        )}
      </Screen>

      <Modal
        visible={editing !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditing(null)}
      >
        <Screen scroll includeBottomInset contentStyle={styles.modalContent}>
          <View style={styles.modalHeader}>
            <View style={styles.flex}>
              <AppText variant="title">Edit merchant rule</AppText>
              <AppText color="muted">{editing?.merchantNormalized}</AppText>
            </View>
            <Button compact variant="ghost" onPress={() => setEditing(null)}>
              Close
            </Button>
          </View>
          <CategoryPicker
            categories={result.data.categories}
            value={categoryId}
            onChange={setCategoryId}
          />
          <View style={styles.toggleRow}>
            <View style={styles.flex}>
              <AppText variant="label">Add future payments automatically</AppText>
              <AppText variant="caption" color="muted">
                Turn this off to review every matching payment instead.
              </AppText>
            </View>
            <Switch
              accessibilityLabel="Add future merchant payments automatically"
              value={autoAdd}
              onValueChange={setAutoAdd}
              trackColor={{ false: colors.border, true: colors.primarySoft }}
              thumbColor={autoAdd ? colors.primary : colors.textMuted}
            />
          </View>
          <Button disabled={!categoryId} loading={saving} onPress={() => void save()}>
            Save rule
          </Button>
        </Screen>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { gap: spacing.md },
  intro: { marginBottom: spacing.sm },
  ruleCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  ruleIcon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  modalContent: { gap: spacing.xl },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
