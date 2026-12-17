import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { useAppTheme } from '@/theme/use-app-theme';

export function IconButton({ icon, label, onPress, primary = false, loading = false }: {
  icon: ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void;
  primary?: boolean; loading?: boolean;
}) {
  const { colors, isDark } = useAppTheme();
  const color = primary ? isDark ? colors.background : colors.white : colors.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: loading, busy: loading }} disabled={loading} hitSlop={4} onPress={onPress}
      style={({ pressed }) => [styles.button, {
        backgroundColor: primary ? colors.primary : colors.surface,
        borderColor: primary ? colors.primary : colors.border,
        opacity: pressed || loading ? .6 : 1,
      }]}>
      {loading ? <ActivityIndicator color={color} /> : <Ionicons name={icon} size={20} color={color} />}
    </Pressable>
  );
}
const styles = StyleSheet.create({ button: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' } });
