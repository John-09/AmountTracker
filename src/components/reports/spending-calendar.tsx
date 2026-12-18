import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useAppTheme } from '@/theme/use-app-theme';
import type { DailySpending, DateRange } from '@/types';
import { formatCompactCurrency, formatCurrency } from '@/utils/currency';
import { enumerateDates, formatEntryDate, fromLocalDateString, toLocalDateString } from '@/utils/dates';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function SpendingCalendar({ month, data, onSelect }: {
  month: DateRange;
  data: DailySpending[];
  onSelect: (date: string) => void;
}) {
  const { colors } = useAppTheme();
  const today = toLocalDateString();
  const dates = enumerateDates(month.startDate, month.endDate);
  const padding = (fromLocalDateString(month.startDate).getDay() + 6) % 7;
  const days = [...Array<string | null>(padding).fill(null), ...dates];
  const totals = new Map(data.map((day) => [day.date, day.totalPaise]));
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {WEEKDAYS.map((day) => <AppText key={day} variant="caption" color="muted" style={styles.weekday}>{day}</AppText>)}
      </View>
      {Array.from({ length: Math.ceil(days.length / 7) }, (_, week) => (
        <View key={week} style={styles.row}>
          {WEEKDAYS.map((day, column) => {
            const date = days[week * 7 + column];
            if (!date) return <View key={day} style={styles.cell} />;
            const spent = totals.get(date) ?? 0;
            const disabled = date > today;
            return (
              <Pressable key={date} style={[styles.cell, styles.tile, {
                backgroundColor: spent ? colors.primarySoft : colors.surfaceMuted,
                opacity: disabled ? 0.4 : 1,
              }]} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
                accessibilityLabel={`${formatEntryDate(date)}, ${formatCurrency(spent)} spent`}
                onPress={() => onSelect(date)}>
                <AppText variant="label" color={spent ? 'primary' : 'default'}>{Number(date.slice(-2))}</AppText>
                {spent > 0 ? <AppText variant="caption" color="primary" numberOfLines={1}
                  adjustsFontSizeToFit style={styles.amount}>{formatCompactCurrency(spent)}</AppText> : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 5 },
  row: { flexDirection: 'row', gap: 4 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 11 },
  cell: { flex: 1, minWidth: 0, minHeight: 43 },
  tile: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2, borderRadius: 7 },
  amount: { maxWidth: '100%', fontSize: 10 },
});
