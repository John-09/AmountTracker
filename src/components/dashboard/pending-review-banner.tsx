import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';

import { AppText } from '../ui/app-text';

export function PendingReviewBanner({ count, onPress }: { count: number; onPress: () => void }) {
  const { colors } = useAppTheme();
  if (count <= 0) return null;

  const label = `${count} detected transaction${count === 1 ? '' : 's'} need review`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.warning },
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.icon, { backgroundColor: `${colors.warning}20` }]}>
        <Ionicons name="alert-circle-outline" size={24} color={colors.warning} />
      </View>
      <View style={styles.flex}>
        <AppText variant="label">{label}</AppText>
        <AppText variant="caption" color="muted">
          Categorize detected payments or ignore them.
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 78,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  icon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
});
