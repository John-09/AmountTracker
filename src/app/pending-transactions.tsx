import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { CategoryPicker } from '@/components/entries/category-picker';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/screen';
import { useDataRevision } from '@/db/data-context';
import { listCategories } from '@/db/repositories/categories';
import { listTransactionCandidates } from '@/db/repositories/transaction-candidates';
import { confirmPendingTransaction, ignorePendingTransaction } from '@/features/transaction-detection/processor';
import { getFinancialSource } from '@/features/transaction-detection/sources';
import { useAsyncData } from '@/hooks/use-async-data';
import { radius, spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';
import type { TransactionCandidate } from '@/types';
import { formatCurrency } from '@/utils/currency';

function sourceLabel(candidate: TransactionCandidate): string {
  const labels = candidate.sourcePackages.map(
    (packageName) => getFinancialSource(packageName)?.label ?? packageName,
  );
  return [...new Set(labels)].join(' + ');
}

export default function PendingTransactionsScreen() {
  const db = useSQLiteContext();
  const { revision, refreshData } = useDataRevision();
  const { colors } = useAppTheme();
  const result = useAsyncData(
    async () => ({
      candidates: await listTransactionCandidates(db, ['PENDING_REVIEW']),
      categories: await listCategories(db),
    }),
    { candidates: [], categories: [] },
    revision,
  );
  const [selectedCategories, setSelectedCategories] = useState<Record<string, string>>({});
  const [rememberMerchants, setRememberMerchants] = useState<Record<string, boolean>>({});
  const [workingKey, setWorkingKey] = useState<string | null>(null);

  if (result.loading && result.data.candidates.length === 0) {
    return (
      <Screen>
        <LoadingState label="Loading detected transactions…" />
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

  const confirm = async (candidate: TransactionCandidate) => {
    const categoryId = selectedCategories[candidate.id] ?? result.data.categories[0]?.id;
    if (!categoryId) {
      Alert.alert('No category available', 'Create an expense category before adding this transaction.');
      return;
    }
    setWorkingKey(`add:${candidate.id}`);
    try {
      await confirmPendingTransaction(
        db,
        candidate.id,
        categoryId,
        Boolean(rememberMerchants[candidate.id] && candidate.merchantNormalized),
      );
      refreshData();
    } catch (error) {
      Alert.alert('Couldn’t add transaction', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setWorkingKey(null);
    }
  };

  const ignore = (candidate: TransactionCandidate) => {
    Alert.alert(
      'Ignore this transaction?',
      'It will not become an expense. Matching notifications for the same payment will stay ignored.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Ignore',
          style: 'destructive',
          onPress: () => {
            setWorkingKey(`ignore:${candidate.id}`);
            void ignorePendingTransaction(db, candidate.id)
              .then(refreshData)
              .catch((error) =>
                Alert.alert('Couldn’t ignore transaction', error instanceof Error ? error.message : 'Please try again.'),
              )
              .finally(() => setWorkingKey(null));
          },
        },
      ],
    );
  };

  return (
    <Screen scroll contentStyle={styles.screen}>
      <View style={styles.intro}>
        <AppText variant="title">Pending transactions</AppText>
        <AppText color="muted">
          Only successful debit notifications appear here. Check each payment before adding it as an expense.
        </AppText>
      </View>

      {result.data.candidates.length === 0 ? (
        <Card>
          <EmptyState
            icon="checkmark-circle-outline"
            title="Nothing needs review"
            message="New detected payments from supported Android notifications will appear here."
          />
        </Card>
      ) : (
        result.data.candidates.map((candidate) => {
          const categoryId = selectedCategories[candidate.id] ?? result.data.categories[0]?.id ?? null;
          const canRemember = Boolean(candidate.merchantNormalized);
          return (
            <Card key={candidate.id} style={styles.candidateCard}>
              <View style={styles.amountRow}>
                <View style={[styles.icon, { backgroundColor: `${colors.warning}20` }]}>
                  <Ionicons name="card-outline" size={22} color={colors.warning} />
                </View>
                <View style={styles.flex}>
                  <AppText variant="heading" numberOfLines={1}>
                    {candidate.merchantRaw ?? 'Unknown merchant'}
                  </AppText>
                  <AppText variant="caption" color="muted">
                    {new Date(candidate.occurredAt).toLocaleString('en-IN')}
                  </AppText>
                </View>
                <AppText variant="heading" color="expense">
                  {formatCurrency(candidate.amountPaise)}
                </AppText>
              </View>

              <View style={[styles.details, { backgroundColor: colors.surfaceMuted }]}>
                <AppText variant="caption" color="muted">
                  Source: {sourceLabel(candidate)}
                </AppText>
                <AppText variant="caption" color="muted">
                  Method: {candidate.paymentMethod === 'UNKNOWN' ? 'Not identified' : candidate.paymentMethod.replace('_', ' ')}
                  {candidate.transactionReference ? ` · Ref ${candidate.transactionReference}` : ''}
                </AppText>
              </View>

              <CategoryPicker
                categories={result.data.categories}
                value={categoryId}
                onChange={(value) =>
                  setSelectedCategories((current) => ({ ...current, [candidate.id]: value }))
                }
              />

              <View style={[styles.ruleRow, !canRemember && styles.disabled]}>
                <View style={styles.flex}>
                  <AppText variant="label">Remember this merchant</AppText>
                  <AppText variant="caption" color="muted">
                    {canRemember
                      ? 'Future successful payments to this merchant will be added automatically.'
                      : 'A merchant name is needed before a rule can be saved.'}
                  </AppText>
                </View>
                <Switch
                  accessibilityLabel={`Remember ${candidate.merchantRaw ?? 'this merchant'}`}
                  disabled={!canRemember}
                  value={Boolean(rememberMerchants[candidate.id])}
                  onValueChange={(value) =>
                    setRememberMerchants((current) => ({ ...current, [candidate.id]: value }))
                  }
                  trackColor={{ false: colors.border, true: colors.primarySoft }}
                  thumbColor={rememberMerchants[candidate.id] ? colors.primary : colors.textMuted}
                />
              </View>

              <View style={styles.actions}>
                <View style={styles.actionButton}>
                  <Button
                    variant="ghost"
                    disabled={workingKey !== null}
                    loading={workingKey === `ignore:${candidate.id}`}
                    onPress={() => ignore(candidate)}
                  >
                    Ignore
                  </Button>
                </View>
                <View style={styles.actionButton}>
                  <Button
                    icon="add-circle-outline"
                    disabled={!categoryId || workingKey !== null}
                    loading={workingKey === `add:${candidate.id}`}
                    onPress={() => void confirm(candidate)}
                  >
                    Add expense
                  </Button>
                </View>
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { gap: spacing.lg },
  intro: { gap: spacing.sm },
  candidateCard: { gap: spacing.lg },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  details: { gap: spacing.xs, padding: spacing.md, borderRadius: radius.sm },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  disabled: { opacity: 0.55 },
  actions: { flexDirection: 'row', gap: spacing.md },
  actionButton: { flex: 1 },
});
