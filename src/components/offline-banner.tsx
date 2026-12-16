import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Spacing } from '@/constants/theme';
import { useIsOnline } from '@/hooks/use-reconnect-refresh';
import { useTheme } from '@/hooks/use-theme';
import { OFFLINE_BANNER_DELAY_MS } from '@/lib/online-state';

export function OfflineBanner() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const segments = useSegments() as string[];
  const online = useIsOnline();
  const [confirmedOffline, setConfirmedOffline] = useState(false);

  useEffect(() => {
    if (online) {
      setConfirmedOffline(false);
      return;
    }
    const timer = setTimeout(() => setConfirmedOffline(true), OFFLINE_BANNER_DELAY_MS);
    return () => clearTimeout(timer);
  }, [online]);

  if (!confirmedOffline || segments[0] === '(auth)') return null;

  return (
    <View
      pointerEvents="none"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { top: insets.top, backgroundColor: theme.text }]}>
      <Text style={[styles.text, { color: theme.background }]} maxFontSizeMultiplier={1.2}>
        {t('common.offlineBanner')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 1000,
    elevation: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    alignItems: 'center',
  },
  text: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
});
