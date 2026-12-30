import { useRef } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import { useSubscription } from '@/hooks/use-subscription';
import { useTheme } from '@/hooks/use-theme';

export function SubscriptionGateSheet() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { gateReason, closeGate } = useSubscription();
  const lastShown = useRef(gateReason);
  if (gateReason) lastShown.current = gateReason;
  const shown = gateReason ?? lastShown.current;
  if (!shown) return null;

  function openSubscription() {
    closeGate();
    router.push('/(mechanic)/profile/subscription' as never, { withAnchor: true });
  }

  return (
    <Modal
      visible={!!gateReason}
      transparent
      animationType="slide"
      onRequestClose={closeGate}
      statusBarTranslucent
      navigationBarTranslucent>
      <View style={styles.wrapper}>
        <Pressable
          style={styles.backdrop}
          onPress={closeGate}
          accessibilityRole="button"
          accessibilityLabel={t('subscription.gate.later')}
        />
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.backgroundElement },
            Platform.OS !== 'web' && { paddingBottom: insets.bottom + Spacing.three },
          ]}>
          <View style={[styles.handle, { backgroundColor: theme.backgroundSelected }]} />
          <View style={[styles.iconWrap, { backgroundColor: theme.brandSoft }]}>
            <Feather name="lock" size={26} color={theme.brand} />
          </View>
          <ThemedText style={styles.title} maxFontSizeMultiplier={1.3}>
            {t('subscription.gate.title')}
          </ThemedText>
          <ThemedText
            type="small"
            themeColor="textSecondary"
            style={styles.body}
            maxFontSizeMultiplier={1.3}>
            {t(`subscription.gate.reason.${shown}`)}
          </ThemedText>
          <View style={styles.actions}>
            <Button title={t('subscription.gate.open')} onPress={openSubscription} />
            <Pressable onPress={closeGate} style={styles.later} accessibilityRole="button" hitSlop={8}>
              <ThemedText
                themeColor="textSecondary"
                style={styles.laterText}
                maxFontSizeMultiplier={1.3}>
                {t('subscription.gate.later')}
              </ThemedText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    borderTopLeftRadius: Radius.card,
    borderTopRightRadius: Radius.card,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    alignItems: 'center',
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: Radius.badge,
    marginTop: Spacing.two,
    marginBottom: Spacing.three,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: Radius.circle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.three,
  },
  title: { fontSize: 18, lineHeight: 24, fontWeight: '700', textAlign: 'center' },
  body: { textAlign: 'center', marginTop: Spacing.two },
  actions: { gap: Spacing.two, marginTop: Spacing.four, alignSelf: 'stretch' },
  later: { alignSelf: 'center', paddingVertical: Spacing.two },
  laterText: { fontWeight: '600' },
});
