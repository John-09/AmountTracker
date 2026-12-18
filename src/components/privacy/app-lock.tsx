import * as LocalAuthentication from 'expo-local-authentication';
import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';

const RELOCK_AFTER_MS = 30_000;
const supported = Platform.OS === 'android' || Platform.OS === 'ios';

interface AppLockState {
  enabled: boolean;
  busy: boolean;
  setEnabled: (enabled: boolean) => Promise<void>;
}

const AppLockContext = createContext<AppLockState | null>(null);

export function useAppLock() {
  return useContext(AppLockContext);
}

export function AppLock({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(!supported);
  const [locked, setLocked] = useState(false);
  const [obscured, setObscured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const authorizedOperation = useRef(false);
  const backgroundSince = useRef<number | null>(null);

  useEffect(() => {
    let live = true;
    if (!supported) return;
    void db.getFirstAsync<{ app_lock: number }>('SELECT app_lock FROM device_preferences WHERE id = 1')
      .then((row) => {
        if (live && row) {
          const active = Boolean(row.app_lock);
          setEnabled(active);
          setLocked(active);
          setReady(true);
        }
      }).catch(() => { if (live) setError('Restart AmountTracker to retry loading your lock settings.'); });
    return () => { live = false; };
  }, [db]);

  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (authorizedOperation.current) return;
      if (state === 'active') {
        if (backgroundSince.current !== null && Date.now() - backgroundSince.current >= RELOCK_AFTER_MS) {
          setLocked(true);
        }
        backgroundSince.current = null;
        setObscured(false);
      } else {
        backgroundSince.current ??= Date.now();
        setObscured(true);
      }
    });
    return () => subscription.remove();
  }, [enabled]);

  const verify = async (promptMessage: string): Promise<boolean> => {
    if (authorizedOperation.current) return false;
    authorizedOperation.current = true;
    setBusy(true);
    try {
      const response = await LocalAuthentication.authenticateAsync({ promptMessage, disableDeviceFallback: false });
      return response.success;
    } finally {
      authorizedOperation.current = false;
      setBusy(false);
    }
  };

  const changeEnabled = async (next: boolean) => {
    if (next && (!await LocalAuthentication.hasHardwareAsync() || !await LocalAuthentication.isEnrolledAsync())) {
      throw new Error('Set up fingerprint or face authentication in your device settings first.');
    }
    if (!await verify(next ? 'Enable AmountTracker lock' : 'Turn off AmountTracker lock')) return;
    await db.runAsync('UPDATE device_preferences SET app_lock = ? WHERE id = 1', next ? 1 : 0);
    setEnabled(next);
    setLocked(false);
    setObscured(false);
  };

  const unlock = async () => {
    setError(null);
    try {
      if (await verify('Unlock AmountTracker')) {
        setLocked(false);
        setObscured(false);
      } else {
        setError('Authentication was not completed. Try again to unlock.');
      }
    } catch {
      setError('Authentication is unavailable. Check your device security settings and try again.');
    }
  };

  const hidden = !ready || locked || (enabled && obscured);
  return (
    <AppLockContext.Provider value={supported ? { enabled, busy, setEnabled: changeEnabled } : null}>
      <View style={styles.root}>
        <View style={[styles.root, hidden && styles.hidden]} pointerEvents={hidden ? 'none' : 'auto'}
          importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={hidden}>
          {children}
        </View>
        {hidden ? <View style={StyleSheet.absoluteFill}>
          <Screen includeBottomInset contentStyle={styles.lock}>
            <AppText variant="title">{ready ? 'AmountTracker locked' : 'Opening AmountTracker'}</AppText>
            {error ? <AppText variant="caption" color="expense">{error}</AppText> : null}
            {ready && locked ? <Button icon="lock-open-outline" loading={busy} onPress={() => void unlock()}>Unlock</Button> : null}
          </Screen>
        </View> : null}
      </View>
    </AppLockContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hidden: { opacity: 0 },
  lock: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18 },
});
