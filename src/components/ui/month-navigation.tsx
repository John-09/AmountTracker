import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/use-app-theme';
import type { DateRange } from '@/types';
import { fromLocalDateString, getDateRange, shiftCalendarMonth } from '@/utils/dates';

import { AppText } from './app-text';

export function MonthNavigation({ range, onChange }: {
  range: DateRange;
  onChange: (range: DateRange) => void;
}) {
  const { colors } = useAppTheme();
  const label = fromLocalDateString(range.startDate).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  return (
    <View style={[styles.control, { backgroundColor: colors.surfaceMuted }]}>
      {([-1, 1] as const).map((offset) => {
        const previous = offset === -1;
        const disabled = !previous && range.startDate >= getDateRange('month').startDate;
        return (
          <View key={offset} style={styles.part}>
            {!previous ? <AppText variant="label" style={styles.month}>{label}</AppText> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={previous ? 'Previous month' : 'Next month'}
              accessibilityState={{ disabled }} disabled={disabled} style={styles.arrow}
              onPress={() => onChange(shiftCalendarMonth(range, offset))}>
              <Ionicons name={previous ? 'chevron-back' : 'chevron-forward'} size={18}
                color={disabled ? colors.textMuted : colors.primary} />
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  control: { flexDirection: 'row', borderRadius: 12, overflow: 'hidden' },
  part: { flexDirection: 'row', alignItems: 'center' },
  arrow: { width: 44, minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  month: { textAlign: 'center', paddingHorizontal: 4 },
});
