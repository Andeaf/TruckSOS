import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/empty-state';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';

export function SubscriptionLoadError({
  title,
  onBack,
  onRetry,
}: {
  title: string;
  onBack: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ThemedView style={styles.container}>
      <ScreenHeader title={title} onBack={onBack} />
      <EmptyState icon="cloud-off" title={t('guest.loadErrorTitle')} />
      <View style={styles.action}>
        <Button title={t('subscription.retry')} onPress={onRetry} />
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  action: { padding: Spacing.four },
});
