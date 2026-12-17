import Ionicons from '@expo/vector-icons/Ionicons';
import { forwardRef, useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useAppTheme } from '@/theme/use-app-theme';
import { AppText } from './app-text';

interface TextFieldProps extends TextInputProps {
  label: string;
  error?: string;
  hint?: string;
  variant?: 'default' | 'search' | 'amount';
  hideLabel?: boolean;
}

export const TextField = forwardRef<TextInput, TextFieldProps>(function TextField(
  { label, error, hint, variant = 'default', hideLabel = false, style, onFocus, onBlur, ...props }, ref,
) {
  const { colors } = useAppTheme();
  const [focused, setFocused] = useState(false);
  const amount = variant === 'amount';
  return (
    <View style={styles.wrapper}>
      {!hideLabel ? <AppText variant={amount ? 'eyebrow' : 'label'} color="muted" style={amount && styles.centered}>{label}</AppText> : null}
      <View style={[styles.frame, {
        backgroundColor: amount ? 'transparent' : colors.surface,
        borderColor: amount ? 'transparent' : error ? colors.expense : focused ? colors.primary : colors.border,
      }]}>
        {variant === 'search' ? <Ionicons name="search-outline" size={18} color={colors.textMuted} style={styles.searchIcon} /> : null}
        <TextInput ref={ref} placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary} accessibilityLabel={label} {...props}
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          style={[styles.input, { color: colors.text }, amount && styles.amount, variant === 'search' && styles.search, style]} />
      </View>
      {error ? <AppText variant="caption" color="expense">{error}</AppText>
        : hint ? <AppText variant="caption" color="muted">{hint}</AppText> : null}
    </View>
  );
});
const styles = StyleSheet.create({
  wrapper: { gap: 7 },
  frame: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12 },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15 },
  amount: { minHeight: 78, paddingVertical: 8, fontSize: 40, fontWeight: '500', textAlign: 'center', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  centered: { textAlign: 'center' },
  searchIcon: { marginLeft: 14 },
  search: { minHeight: 44, paddingLeft: 10, fontSize: 14 },
});
