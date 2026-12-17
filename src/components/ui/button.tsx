import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, PropsWithChildren } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { radius, spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';

import { AppText } from './app-text';

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'text';

interface ButtonProps {
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: ComponentProps<typeof Ionicons>['name'];
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  accessibilityLabel?: string;
  selected?: boolean;
}

export function Button({
  children,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  loading = false,
  compact = false,
  accessibilityLabel,
  selected,
}: PropsWithChildren<ButtonProps>) {
  const { colors, isDark } = useAppTheme();
  const palette = {
    primary: { background: colors.primary, foreground: isDark ? colors.background : colors.white, border: colors.primary },
    secondary: { background: colors.primarySoft, foreground: colors.primary, border: colors.primarySoft },
    danger: { background: `${colors.expense}12`, foreground: colors.expense, border: `${colors.expense}30` },
    ghost: { background: 'transparent', foreground: colors.text, border: colors.border },
    text: { background: 'transparent', foreground: colors.primary, border: 'transparent' },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected, disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      hitSlop={compact ? 3 : 0}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact ? styles.compact : styles.regular,
        { backgroundColor: palette.background, borderColor: palette.border },
        pressed && styles.pressed,
        (disabled || loading) && styles.disabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.foreground} />
      ) : (
        <View style={styles.content}>
          {icon ? <Ionicons name={icon} color={palette.foreground} size={compact ? 16 : 18} /> : null}
          <AppText variant="label" style={{ color: palette.foreground }}>
            {children}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: radius.sm + 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  regular: { minHeight: 48, paddingHorizontal: spacing.lg },
  compact: { minHeight: 38, paddingHorizontal: spacing.md },
  content: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pressed: { opacity: 0.78, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.45 },
});
