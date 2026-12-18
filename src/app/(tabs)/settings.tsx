import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';

import { DashboardPreferences } from '@/components/dashboard/dashboard-preferences';
import { AppLockPreference, AutomaticBackupPreference } from '@/components/privacy/privacy-preferences';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { useDataRevision } from '@/db/data-context';
import { getSettings, updateReminderSettings } from '@/db/repositories/settings';
import { useAsyncData } from '@/hooks/use-async-data';
import {
  exportFullBackup,
  pickAndRestoreBackup,
  saveFullBackupToDevice,
} from '@/services/backup';
import { exportLedgerCsv } from '@/services/csv-export';
import {
  requestNotificationPermission,
  resetReminderSchedule,
} from '@/services/notifications';
import { useAppTheme } from '@/theme/use-app-theme';

function formatTime(hour: number, minute: number): string {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

function SettingsAction({
  icon,
  title,
  description,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  description: string;
  onPress: () => void;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}>
      <View style={[styles.actionIcon, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={19} color={colors.primary} />
      </View>
      <View style={styles.flex}>
        <AppText variant="label">{title}</AppText>
        <AppText variant="caption" color="muted">
          {description}
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { revision, refreshData } = useDataRevision();
  const { colors } = useAppTheme();
  const result = useAsyncData(() => getSettings(db), null, revision);
  const [enabled, setEnabled] = useState(false);
  const [hour, setHour] = useState(21);
  const [minute, setMinute] = useState(0);
  const [message, setMessage] = useState('Add expense for today.');
  const [savingReminder, setSavingReminder] = useState(false);
  const [working, setWorking] = useState<string | null>(null);

  useEffect(() => {
    if (!result.data) return;
    const settings = result.data;
    queueMicrotask(() => {
      setEnabled(settings.reminderEnabled);
      setHour(settings.reminderHour);
      setMinute(settings.reminderMinute);
      setMessage(settings.reminderMessage);
    });
  }, [result.data]);

  if (result.loading && !result.data) {
    return (
      <Screen>
        <LoadingState label="Loading settings…" />
      </Screen>
    );
  }
  if (result.error || !result.data) {
    return (
      <Screen>
        <ErrorState message={result.error?.message ?? 'Settings are unavailable.'} onRetry={() => void result.refresh()} />
      </Screen>
    );
  }

  const openTimePicker = () => {
    const value = new Date();
    value.setHours(hour, minute, 0, 0);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'time',
        is24Hour: false,
        onChange: (_, selected) => {
          if (selected) {
            setHour(selected.getHours());
            setMinute(selected.getMinutes());
          }
        },
      });
    }
  };

  const saveReminder = async () => {
    setSavingReminder(true);
    try {
      if (enabled && !(await requestNotificationPermission())) {
        throw new Error('Allow notifications in Android settings to enable reminders.');
      }
      await updateReminderSettings(db, {
        reminderEnabled: enabled,
        reminderHour: hour,
        reminderMinute: minute,
        reminderMessage: message,
      });
      await resetReminderSchedule(db);
      refreshData();
      Alert.alert('Reminder updated', enabled ? `We’ll remind you around ${formatTime(hour, minute)} when no expense exists.` : 'Daily reminders are off.');
    } catch (error) {
      Alert.alert('Couldn’t save reminder', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSavingReminder(false);
    }
  };

  const runTask = async (name: string, task: () => Promise<void>, success?: string) => {
    setWorking(name);
    try {
      await task();
      refreshData();
      if (success) Alert.alert('Done', success);
    } catch (error) {
      Alert.alert('Something went wrong', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setWorking(null);
    }
  };

  const confirmRestore = () => {
    Alert.alert(
      'Restore a backup?',
      'The selected backup will replace the current ledger and settings after the file is validated.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Choose backup',
          onPress: () =>
            void runTask('restore', async () => {
              const restored = await pickAndRestoreBackup(db);
              if (restored) Alert.alert('Backup restored', 'Your balance, entries, categories, and settings are restored.');
            }),
        },
      ],
    );
  };

  const saveBackupLocally = async () => {
    setWorking('save-backup');
    try {
      const filename = await saveFullBackupToDevice(db);
      if (!filename) return;
      refreshData();
      Alert.alert(
        'Backup saved',
        `${filename} was saved in the folder you selected. No account or login was used.`,
      );
    } catch (error) {
      Alert.alert(
        'Couldn’t save backup',
        error instanceof Error ? error.message : 'Please choose another folder and try again.',
      );
    } finally {
      setWorking(null);
    }
  };

  const reminderChanged = enabled !== result.data.reminderEnabled || hour !== result.data.reminderHour
    || minute !== result.data.reminderMinute || message !== result.data.reminderMessage;

  return (
    <Screen scroll contentStyle={styles.screen}>
      <PageHeader title="Settings" eyebrow="Your space" subtitle="Your data stays on this device unless you export it." />
      <View style={[styles.privacyStrip, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />
        <View style={styles.flex}><AppText variant="label" color="primary">Private by default</AppText>
          <AppText variant="caption" color="muted">Offline. No account or subscription.</AppText></View>
      </View>

      <AppText variant="eyebrow" color="muted">Preferences</AppText>
      <Card style={styles.section}>
        <View style={styles.sectionTitleRow}>
          <View style={[styles.actionIcon, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="notifications-outline" size={19} color={colors.textMuted} />
          </View>
          <View style={styles.flex}>
            <AppText variant="label">Daily reminder</AppText>
            <AppText variant="caption" color="muted">{enabled ? `Around ${formatTime(hour, minute)} when no expense exists` : 'A gentle nudge to record your day'}</AppText>
          </View>
          <Switch accessibilityLabel="Enable daily expense reminder" value={enabled} onValueChange={setEnabled}
            trackColor={{ false: colors.border, true: colors.primarySoft }}
            thumbColor={enabled ? colors.primary : colors.textMuted} />
        </View>
        {enabled ? <View style={[styles.reminderOptions, { borderTopColor: colors.border }]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Change reminder time" onPress={openTimePicker}
            style={[styles.timeField, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="time-outline" size={18} color={colors.textMuted} />
            <AppText variant="caption" color="muted" style={styles.flex}>Reminder time</AppText>
            <AppText variant="label">{formatTime(hour, minute)}</AppText>
            <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
          </Pressable>
          {Platform.OS === 'ios' ? <DateTimePicker value={new Date(2020, 0, 1, hour, minute)} mode="time"
            onChange={(_, selected) => { if (selected) { setHour(selected.getHours()); setMinute(selected.getMinutes()); } }} /> : null}
          <TextField label="Notification message" value={message} onChangeText={setMessage} maxLength={100} placeholder="Add expense for today." />
        </View> : null}
        {enabled || reminderChanged ? <Button disabled={!reminderChanged} onPress={() => void saveReminder()} loading={savingReminder}>Save reminder</Button> : null}
      </Card>

      <DashboardPreferences />
      <AppLockPreference />

      <AppText variant="eyebrow" color="muted">Organize</AppText>
      <Card padded={false}>
        <SettingsAction icon="pricetags-outline" title="Expense categories" description="Customize names, colors, and ordering."
          onPress={() => router.push('/category-management')} />
      </Card>

      <View style={styles.sectionHeading}>
        <AppText variant="eyebrow" color="muted">Your data</AppText>
        <AppText variant="caption" color="muted">Last backup: {result.data.lastBackupAt ? new Date(result.data.lastBackupAt).toLocaleDateString('en-IN') : 'Never'}</AppText>
      </View>
      <Card padded={false}>
        <SettingsAction icon="save-outline" title={working === 'save-backup' ? 'Saving backup…' : 'Save JSON backup to phone'}
          description="Keep a copy in a folder you choose." onPress={() => void saveBackupLocally()} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SettingsAction icon="share-outline" title={working === 'share-backup' ? 'Preparing backup…' : 'Share JSON backup'}
          description="Send a full backup to another app or device." onPress={() => void runTask('share-backup', () => exportFullBackup(db))} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SettingsAction icon="refresh-outline" title={working === 'restore' ? 'Restoring…' : 'Restore JSON backup'}
          description="Replace local data from a saved backup." onPress={confirmRestore} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <SettingsAction icon="document-text-outline" title={working === 'csv' ? 'Preparing CSV…' : 'Export all as CSV'}
          description="Take your ledger into a spreadsheet." onPress={() => void runTask('csv', () => exportLedgerCsv(db))} />
      </Card>
      <AutomaticBackupPreference />
      <View style={styles.footerNote}>
        <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
        <AppText variant="caption" color="muted" style={styles.flex}>Keep a backup outside your phone. Uninstalling the app can erase its local data.</AppText>
      </View>
      <AppText variant="caption" color="muted" style={styles.brand}>AmountTracker</AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 16 },
  flex: { flex: 1 },
  privacyStrip: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, padding: 14 },
  section: { gap: 14 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 16, minHeight: 76 },
  actionIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.55 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 62 },
  reminderOptions: { gap: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  timeField: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, padding: 12 },
  footerNote: { flexDirection: 'row', gap: 8, paddingHorizontal: 4 },
  brand: { textAlign: 'center', marginTop: 4, fontSize: 11 },
});
