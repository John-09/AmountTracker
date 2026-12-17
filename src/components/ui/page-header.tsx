import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from './app-text';

export function PageHeader({ title, subtitle, eyebrow, action }: {
  title: string; subtitle?: string; eyebrow?: string; action?: ReactNode;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.copy}>
        {eyebrow ? <AppText variant="eyebrow" color="muted">{eyebrow}</AppText> : null}
        <AppText variant="title">{title}</AppText>
        {subtitle ? <AppText variant="caption" color="muted">{subtitle}</AppText> : null}
      </View>
      {action}
    </View>
  );
}
const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 4 },
  copy: { flex: 1, gap: 5 },
});
