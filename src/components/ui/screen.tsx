import type { PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';

import { spacing } from '@/theme/tokens';
import { useAppTheme } from '@/theme/use-app-theme';

interface ScreenProps {
  scroll?: boolean;
  keyboardAware?: boolean;
  contentStyle?: ViewStyle;
  includeBottomInset?: boolean;
  includeTopInset?: boolean;
}

export function Screen({
  children,
  scroll = false,
  keyboardAware = false,
  contentStyle,
  includeBottomInset = false,
  includeTopInset = true,
}: PropsWithChildren<ScreenProps>) {
  const { colors } = useAppTheme();
  const content = [styles.content, contentStyle];

  return (
    <SafeAreaView
      edges={includeTopInset ? includeBottomInset ? ['top', 'bottom'] : ['top'] : includeBottomInset ? ['bottom'] : []}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      {scroll && keyboardAware ? (
        <KeyboardAwareScrollView
          bottomOffset={spacing.xl}
          contentContainerStyle={content}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </KeyboardAwareScrollView>
      ) : scroll ? (
        <ScrollView
          contentContainerStyle={content}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={content}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: spacing.lg, paddingBottom: spacing.xl },
});
