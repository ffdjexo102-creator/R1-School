/**
 * Network status — the app's single source of truth for "are we online".
 *
 * Wraps `@react-native-community/netinfo` in a provider so one subscription
 * serves the whole app, exposes a hook for screens, and renders an
 * `OfflineBanner` that other surfaces can drop in. Screens use this to choose
 * between an offline state and a generic error, and it is what makes the
 * offline requirement observable rather than assumed.
 */

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/design/components/AppText';
import { Icon } from '@/design/components/Icon';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';

interface NetworkValue {
  /** False only when the OS confidently reports no connection. */
  isOnline: boolean;
  /** True until the first NetInfo reading arrives. */
  isUnknown: boolean;
}

const NetworkContext = createContext<NetworkValue>({ isOnline: true, isUnknown: true });

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState(true);
  const [isUnknown, setIsUnknown] = useState(true);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      // `isInternetReachable` can be null while the OS is still probing; treat
      // the link state as authoritative until it is known.
      const online = state.isInternetReachable ?? state.isConnected ?? true;
      setIsOnline(Boolean(online));
      setIsUnknown(false);
    });
    // Seed immediately so the banner does not flash on a cold offline start.
    NetInfo.fetch()
      .then((state) => {
        setIsOnline(Boolean(state.isInternetReachable ?? state.isConnected ?? true));
        setIsUnknown(false);
      })
      .catch(() => setIsUnknown(false));
    return unsubscribe;
  }, []);

  const value = useMemo(() => ({ isOnline, isUnknown }), [isOnline, isUnknown]);
  return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>;
}

export function useNetwork(): NetworkValue {
  return useContext(NetworkContext);
}

/** Slim strip shown under the header while the device is offline. */
export function OfflineBanner() {
  const theme = useTheme().theme;
  const { t } = useI18n();
  const { isOnline, isUnknown } = useNetwork();

  if (isOnline || isUnknown) return null;

  return (
    <View
      style={[styles.banner, { backgroundColor: theme.warningSoft }]}
      accessibilityRole="alert">
      <Icon name="cloud-offline-outline" size={16} color={theme.warning} />
      <AppText variant="small" style={{ color: theme.warning }}>
        {t('state.offlineTitle')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
});