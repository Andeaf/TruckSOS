import { Alert, Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { AvatarPicker } from '@/components/avatar-picker';
import { RatingBadge } from '@/components/rating-badge';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ListRow, RowGroup, SectionLabel } from '@/components/ui/list-row';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/use-auth';
import { useBack } from '@/hooks/use-back';
import { useSettings } from '@/hooks/use-settings';
import { useSubscription } from '@/hooks/use-subscription';
import { PLAY_STORE_URL, shareApp } from '@/lib/share-app';
import { shareContact } from '@/lib/share-contact';
import { describeSubscription } from '@/lib/subscription';

/**
 * Profilul mecanicului (PLAN_FAZA10.md §4): read-only + navigație.
 * Detaliile profesionale rămân vizibile aici (sunt informație, nu setare);
 * se editează din `profile/edit`, deschis din Setări.
 */
export default function MechanicProfileScreen() {
  const { session, profile, signOut } = useAuth();
  const { setAdminViewAs } = useSettings();
  const { t } = useTranslation();
  const router = useRouter();
  // Faza 19: profilul nu mai e tab — se deschide push-uit din butonul-avatar al antetului.
  const goBack = useBack('/(mechanic)/feed');
  const { status } = useSubscription();
  const subscription = describeSubscription(status, Date.now());

  function detail(icon: keyof typeof MaterialIcons.glyphMap, label: string, value: string | null) {
    return (
      <View style={styles.detail}>
        <View style={styles.detailHeader}>
          <MaterialIcons name={icon} size={16} color="#22c55e" />
          <ThemedText type="smallBold">{label}</ThemedText>
        </View>
        <ThemedText themeColor={value ? undefined : 'textSecondary'}>
          {value || t('profile.emptyField')}
        </ThemedText>
      </View>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <ScreenHeader title={t('profile.myProfileTitle')} onBack={goBack} />

      <ScrollView contentContainerStyle={styles.content}>
        <ThemedView type="backgroundElement" style={styles.identityCard}>
          <AvatarPicker size={64} />
          <View style={styles.identityText}>
            <ThemedText themeColor="textSecondary" type="small">
              {t('profile.connectedAs')}
            </ThemedText>
            <ThemedText type="smallBold" numberOfLines={1}>
              {profile?.full_name}
            </ThemedText>
            <ThemedText themeColor="textSecondary" type="small" numberOfLines={1}>
              {session?.user.email}
            </ThemedText>
            <RatingBadge avg={profile?.rating_avg ?? 0} count={profile?.rating_count ?? 0} />
          </View>
        </ThemedView>

        <SectionLabel>{t('profile.sectionDetails')}</SectionLabel>
        <ThemedView type="backgroundElement" style={styles.detailsCard}>
          {detail('business', t('profile.companyLabel'), profile?.company_name ?? null)}
          {detail('build', t('profile.specializationLabel'), profile?.specialization ?? null)}
          {detail('place', t('profile.activityZoneLabel'), profile?.activity_zone ?? null)}
          {detail('phone', t('profile.phoneLabel'), profile?.phone ?? null)}
          <ThemedText themeColor="textSecondary" type="small">
            {t('profile.phoneHint')}
          </ThemedText>
          {detail('email', t('profile.emailLabel'), profile?.contact_email ?? null)}
        </ThemedView>

        <SectionLabel>{t('profile.sectionAccount')}</SectionLabel>
        <RowGroup>
          {subscription ? (
            <ListRow
              icon="workspace-premium"
              label={t('subscription.title')}
              value={t(
                `subscription.short.${subscription.kind}`,
                subscription.kind === 'trial' ? { count: subscription.daysLeft } : {},
              )}
              onPress={() => router.push('/(mechanic)/profile/subscription' as never)}
            />
          ) : null}
          <ListRow
            icon="settings"
            label={t('settings.title')}
            onPress={() => router.push('/(mechanic)/profile/settings' as never)}
          />
          <ListRow
            icon="description"
            label={t('profile.terms')}
            onPress={() => router.push('/(mechanic)/profile/terms' as never)}
          />
          <ListRow
            icon="shield"
            label={t('profile.privacy')}
            onPress={() => router.push('/(mechanic)/profile/privacy' as never)}
          />
          {/* Pe web nu există sheet de share — în locul rândului stă textul de mai jos. */}
          {Platform.OS !== 'web' ? (
            <ListRow icon="share" label={t('profile.shareApp')} onPress={() => shareApp(t)} />
          ) : null}
          {/* Propriul contact, trimis în afara aplicației (7 sept) — și pe web
              (Web Share API sau clipboard), spre deosebire de recomandarea aplicației. */}
          {profile ? (
            <ListRow
              icon="person-add"
              label={t('shareContact.actionMine')}
              onPress={async () => {
                try {
                  const result = await shareContact(
                    { id: profile.id, name: profile.full_name, role: profile.role },
                    t,
                  );
                  if (result === 'copied') Alert.alert(t('shareContact.copied'));
                } catch {
                  Alert.alert(t('shareContact.error'));
                }
              }}
            />
          ) : null}
        </RowGroup>

        {Platform.OS === 'web' ? (
          <ThemedText themeColor="textSecondary" type="small" style={styles.mobileHint}>
            {t('profile.mobileAppsHint')}{' '}
            <ThemedText
              type="small"
              themeColor="brand"
              onPress={() => Linking.openURL(PLAY_STORE_URL)}>
              {t('profile.mobileAppsLink')}
            </ThemedText>
          </ThemedText>
        ) : null}

        {profile?.role === 'admin' ? (
          <View style={styles.signOut}>
            <RowGroup>
              <ListRow
                icon="admin-panel-settings"
                label={t('admin.backToAdmin')}
                onPress={() => {
                  setAdminViewAs('admin');
                  router.replace('/(admin)/dashboard');
                }}
              />
            </RowGroup>
          </View>
        ) : null}

        <View style={styles.signOut}>
          <ListRow icon="logout" label={t('common.signOut')} destructive onPress={signOut} />
        </View>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.two },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.card,
  },
  identityText: { flex: 1, gap: 2 },
  detailsCard: {
    borderRadius: Radius.card,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  detail: { gap: Spacing.one },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  mobileHint: { marginHorizontal: Spacing.one },
  signOut: { marginTop: Spacing.three },
});
