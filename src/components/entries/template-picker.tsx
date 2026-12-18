import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAppTheme } from '@/theme/use-app-theme';
import type { ExpenseCategory, ExpenseTemplate } from '@/types';
import { formatCurrency } from '@/utils/currency';

export function TemplatePicker({ templates, categories, onSelect, onRemove }: {
  templates: ExpenseTemplate[];
  categories: ExpenseCategory[];
  onSelect: (template: ExpenseTemplate) => void;
  onRemove: (id: string) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const { colors } = useAppTheme();
  return (
    <Card style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={styles.row}
        onPress={() => setExpanded((open) => !open)}>
        <AppText variant="label" style={styles.flex}>Quick templates</AppText>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} color={colors.textMuted} size={18} />
      </Pressable>
      {expanded ? templates.map((template) => {
        const category = categories.find((item) => item.id === template.categoryId);
        const title = template.note || category?.name || 'Expense';
        return (
          <View key={template.id} style={[styles.row, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
            <Pressable style={[styles.flex, styles.option]} accessibilityRole="button"
              accessibilityLabel={`Use ${title} template`} accessibilityState={{ disabled: !category }} disabled={!category}
              onPress={() => { onSelect(template); setExpanded(false); }}>
              <AppText variant="label" numberOfLines={1}>{title}</AppText>
              <AppText variant="caption" color="muted">
                {formatCurrency(template.amountPaise)} · {category?.name ?? 'Archived category'}
              </AppText>
            </Pressable>
            <Button compact variant="text" icon="trash-outline" accessibilityLabel={`Remove ${title} template`}
              onPress={() => Alert.alert('Remove template?', title, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Remove', style: 'destructive', onPress: () => {
                  void onRemove(template.id).catch(() => Alert.alert('Couldn’t remove template'));
                } },
              ])}>Remove</Button>
          </View>
        );
      }) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  flex: { flex: 1 },
  option: { paddingVertical: 8, gap: 2 },
});
