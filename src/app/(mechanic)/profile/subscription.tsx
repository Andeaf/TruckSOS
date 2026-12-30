import { useCallback, useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Radius, Spacing } from '@/constants/theme';
import { useBack } from '@/hooks/use-back';
import { useSubscription } from '@/hooks/use-subscription';
import { useTheme } from '@/hooks/use-theme';
import { describeSubscription, type SubscriptionView } from '@/lib/subscription';

const INCLUDED = ['details', 'offers', 'chat', 'publish', 'market'] as const;
const FREE = ['lists', 'community', 'accepted', 'offers', 'support'] as const;

function StatusCard({ view }: { view: SubscriptionView | null }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(i18n.language, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

  const kind = view?.kind ?? 'none';
  const title =
    view?.kind === 'trial'
      ? t('subscription.daysLeft', { count: view.daysLeft })
      : t(`subscription.state.${kind}.title`);
  const body =
    view?.kind === 'trial'
      ? t('subscription.state.trial.body', { date: day(view.endsAt) })
      : view?.kind === 'renewing' || view?.kind === 'ending'
        ? t(`subscription.state.${view.kind}.body`, { date: day(view.date) })
        : t(`subscription.state.${kind}.body`);

  return (
    <ThemedView type="backgroundElement" style={styles.card}>
      <View style={styles.row}>
        <MaterialIcons
          name={kind === 'visitor' ? 'lock-outline' : 'verified'}
          size={24}
          color={theme.brand}
        />
        <ThemedText style={styles.statusTitle}>{title}</ThemedText>
      </View>
      <ThemedText themeColor="textSecondary">{body}</ThemedText>
    </ThemedView>
  );
}

export default function MechanicSubscriptionScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const goBack = useBack('/(mechanic)/profile');
  const { status, known, refresh } = useSubscription();
  const [refreshing, setRefreshing] = useState(false);
  const view = describeSubscription(status, Date.now());

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const onPullRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  const list = (group: 'included' | 'free', items: readonly string[]) => (
    <ThemedView type="backgroundElement" style={styles.card}>
      <ThemedText type="smallBold">{t(`subscription.${group}.title`)}</ThemedText>
      {items.map((item) => (
        <View key={item} style={styles.row}>
          <MaterialIcons name="check" size={18} color={theme.brand} />
          <ThemedText style={styles.item}>{t(`subscription.${group}.${item}`)}</ThemedText>
        </View>
      ))}
    </ThemedView>
  );

  return (
    <ThemedView style={styles.container}>
      <ScreenHeader title={t('subscription.title')} onBack={goBack} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onPullRefresh} />}>
        {known ? (
          <StatusCard view={view} />
        ) : (
          <ThemedText themeColor="textSecondary">{t('guest.loadErrorDescription')}</ThemedText>
        )}
        {view ? (
          <>
            {list('included', INCLUDED)}
            {list('free', FREE)}
            <ThemedText themeColor="textSecondary" type="small">
              {t('subscription.noCardNeeded')}
            </ThemedText>
            {Platform.OS === 'web' ? (
              <ThemedText themeColor="textSecondary" type="small">
                {t('subscription.webHint')}
              </ThemedText>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three },
  card: { borderRadius: Radius.card, padding: Spacing.three, gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  statusTitle: { flex: 1, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  item: { flex: 1 },
});
