import { Pressable, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useSubscription } from '@/hooks/use-subscription';
import { useTheme } from '@/hooks/use-theme';
import { describeSubscription, subscriptionBanner } from '@/lib/subscription';

export function SubscriptionBanner() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const { status } = useSubscription();
  const view = subscriptionBanner(describeSubscription(status, Date.now()));
  if (!view) return null;

  return (
    <Pressable
      onPress={() => router.push('/(mechanic)/profile/subscription' as never, { withAnchor: true })}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.banner,
        { backgroundColor: theme.brandSoft, borderColor: theme.brand },
        pressed && styles.pressed,
      ]}>
      <MaterialIcons
        name={view.kind === 'visitor' ? 'lock-outline' : 'schedule'}
        size={20}
        color={theme.brand}
      />
      <ThemedText type="smallBold" style={[styles.text, { color: theme.brand }]}>
        {view.kind === 'trial'
          ? t('subscription.daysLeft', { count: view.daysLeft })
          : t('subscription.bannerVisitor')}
      </ThemedText>
      <MaterialIcons name="chevron-right" size={22} color={theme.brand} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginHorizontal: Spacing.four,
    marginTop: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.control,
    borderWidth: 1,
  },
  pressed: { opacity: 0.7 },
  text: { flex: 1 },
});
