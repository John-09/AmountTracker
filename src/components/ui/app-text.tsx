import type { PropsWithChildren } from 'react';
import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { useAppTheme } from '@/theme/use-app-theme';

type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'caption' | 'label' | 'eyebrow';

interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: 'default' | 'muted' | 'primary' | 'credit' | 'expense' | 'inverse';
  weight?: TextStyle['fontWeight'];
}

export function AppText({
  children,
  variant = 'body',
  color = 'default',
  weight,
  style,
  ...props
}: PropsWithChildren<AppTextProps>) {
  const { colors } = useAppTheme();
  const colorValue = {
    default: colors.text,
    muted: colors.textMuted,
    primary: colors.primary,
    credit: colors.credit,
    expense: colors.expense,
    inverse: colors.white,
  }[color];

  return (
    <Text
      {...props}
      style={[styles.base, variantStyles[variant], { color: colorValue }, weight ? { fontWeight: weight } : null, style]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: {
    fontFamily: 'System',
  },
});

const variantStyles = StyleSheet.create({
  display: { fontSize: 38, lineHeight: 46, fontWeight: '600', letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  title: { fontSize: 27, lineHeight: 33, fontWeight: '600', letterSpacing: -0.8 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: -0.3 },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 17, fontWeight: '400' },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  eyebrow: { fontSize: 10, lineHeight: 15, fontWeight: '600', letterSpacing: 1.4, textTransform: 'uppercase' },
});
