import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Platform, StyleSheet, Switch, View } from 'react-native';

import { useAppLock } from '@/components/privacy/app-lock';
import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useDataRevision } from '@/db/data-context';
import { useAsyncData } from '@/hooks/use-async-data';
import { chooseAutomaticBackupFolder, disableAutomaticBackup, getAutomaticBackupStatus, runAutomaticBackup } from '@/services/automatic-backup';
import { useAppTheme } from '@/theme/use-app-theme';

export function AppLockPreference() {
  const lock = useAppLock();
  const { colors } = useAppTheme();
  if (!lock) return null;

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <AppText variant="label">Biometric lock</AppText>
          <AppText variant="caption" color="muted">Unlock at launch and after 30 seconds away.</AppText>
        </View>
        <Switch accessibilityLabel="Biometric lock" value={lock.enabled} disabled={lock.busy}
          trackColor={{ false: colors.border, true: colors.primarySoft }}
          thumbColor={lock.enabled ? colors.primary : colors.textMuted}
          onValueChange={(value) => {
            void lock.setEnabled(value).catch((error: unknown) => Alert.alert('Couldn’t change app lock',
              error instanceof Error ? error.message : undefined));
          }} />
      </View>
    </Card>
  );
}

export function AutomaticBackupPreference() {
  const db = useSQLiteContext();
  const { revision, refreshData } = useDataRevision();
  const [working, setWorking] = useState(false);
  const result = useAsyncData(() => getAutomaticBackupStatus(db), null, revision);
  if (Platform.OS !== 'android') return null;
  const status = result.data;
  const action = async (fn: () => Promise<void>) => {
    if (working) return;
    setWorking(true);
    try {
      await fn();
    } catch (error) {
      Alert.alert('Couldn’t complete backup', error instanceof Error ? error.message : undefined);
    } finally {
      setWorking(false);
      refreshData();
    }
  };
  return (
    <Card style={styles.card}>
      <AppText variant="label">Automatic backups</AppText>
      <AppText variant="caption" color="muted">
        {status?.folder
          ? 'Daily JSON backups when Android allows background work or when you open the app.'
          : 'Choose an Android folder for daily JSON backups.'}
      </AppText>
      {status?.lastAt ? <AppText variant="caption" color="muted">
        Last automatic backup {new Date(status.lastAt).toLocaleString('en-IN')}
      </AppText> : null}
      {status?.error ? <AppText variant="caption" color="expense">{status.error}</AppText> : null}
      <View style={styles.actions}>
        <Button compact variant="ghost" disabled={!status || working} onPress={() => void action(async () => {
          const selection = await chooseAutomaticBackupFolder(db);
          if (!selection.enabled) return;
          await runAutomaticBackup(db, true);
          if (!selection.backgroundRegistered) {
            Alert.alert('Backups enabled', 'Android background work is unavailable. Backups will run when you open AmountTracker.');
          }
        })}>{status?.folder ? 'Change folder' : 'Choose backup folder'}</Button>
        {status?.folder ? <>
          <Button compact loading={working} onPress={() => void action(async () => {
            const file = await runAutomaticBackup(db, true);
            Alert.alert(file ? 'Backup saved' : 'Backup already running', file ?? undefined);
          })}>Back up now</Button>
          <Button compact variant="text" disabled={working}
            onPress={() => void action(() => disableAutomaticBackup(db))}>Turn off</Button>
        </> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  flex: { flex: 1 },
});
