import { Pressable, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { SubscriptionGateReason } from '@/lib/subscription';

export function SubscriptionLockedView({
  title,
  reason,
  onBack,
  reportTarget,
}: {
  title: string;
  reason: SubscriptionGateReason;
  onBack: () => void;
  reportTarget?: { type: 'announcement' | 'listing' | 'user'; id: string };
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();

  return (
    <ThemedView style={styles.container}>
      <ScreenHeader title={title} onBack={onBack} />
      <View style={styles.content}>
        <MaterialIcons name="lock-outline" size={52} color={theme.textSecondary} />
        <ThemedText type="subtitle" style={styles.title}>
          {t('subscription.gate.title')}
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.text}>
          {t(`subscription.gate.reason.${reason}`)}
        </ThemedText>
        <View style={styles.action}>
          <Button
            title={t('subscription.gate.open')}
            onPress={() =>
              router.push('/(mechanic)/profile/subscription' as never, { withAnchor: true })
            }
          />
        </View>
        {reportTarget ? (
          <Pressable
            onPress={() => router.push({ pathname: '/report', params: reportTarget } as never)}
            accessibilityRole="link"
            hitSlop={8}>
            <ThemedText type="small" themeColor="textSecondary" style={styles.report}>
              {t('subscription.gate.report')}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  title: { fontSize: 22, lineHeight: 30, textAlign: 'center' },
  text: { textAlign: 'center', lineHeight: 22 },
  action: { alignSelf: 'stretch' },
  report: { textDecorationLine: 'underline', textAlign: 'center' },
});
