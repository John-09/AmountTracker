import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useDataRevision } from '@/db/data-context';
import { getDashboardSections, setDashboardSections } from '@/db/repositories/settings';
import { useAsyncData } from '@/hooks/use-async-data';
import { useAppTheme } from '@/theme/use-app-theme';
import { DASHBOARD_SECTIONS, type DashboardSection } from '@/types';

const LABELS: Record<DashboardSection, string> = {
  category: 'Spending by category',
  daily: 'Daily spending chart',
  recent: 'Recent activity',
};

export function DashboardPreferences() {
  const db = useSQLiteContext();
  const { revision, refreshData } = useDataRevision();
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const result = useAsyncData(() => getDashboardSections(db), null, revision);

  const update = async (section: DashboardSection, visible: boolean) => {
    if (!result.data || saving) return;
    const next = result.data.filter((item) => item !== section);
    if (visible) next.push(section);
    setSaving(true);
    try {
      await setDashboardSections(db, next);
      await result.refresh();
      refreshData();
    } catch {
      Alert.alert('Couldn’t save dashboard preference');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <AppText variant="label" style={styles.flex}>Dashboard sections</AppText>
        <Button compact variant="text" onPress={() => setExpanded((open) => !open)}>
          {expanded ? 'Done' : 'Customize dashboard'}
        </Button>
      </View>
      {expanded ? result.error ? <Button compact variant="text" onPress={() => void result.refresh()}>Retry</Button>
        : result.data ? DASHBOARD_SECTIONS.map((section) => (
          <View key={section} style={styles.row}>
            <AppText variant="caption" style={styles.flex}>{LABELS[section]}</AppText>
            <Switch accessibilityLabel={LABELS[section]} value={result.data?.includes(section)}
              disabled={saving} onValueChange={(visible) => void update(section, visible)}
              trackColor={{ false: colors.border, true: colors.primarySoft }}
              thumbColor={result.data?.includes(section) ? colors.primary : colors.textMuted} />
          </View>
        )) : <AppText variant="caption" color="muted">Loading preferences…</AppText> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
