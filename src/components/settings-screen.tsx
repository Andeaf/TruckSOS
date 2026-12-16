import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { ActionSheet, type SheetAction } from '@/components/action-sheet';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ListRow, RowGroup, SectionLabel, SwitchRow } from '@/components/ui/list-row';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/hooks/use-auth';
import { useBack } from '@/hooks/use-back';
import { useModerationNotices } from '@/hooks/use-moderation-notices';
import { useSettings } from '@/hooks/use-settings';
import { useSubmitGuard } from '@/hooks/use-submit-guard';
import { exportMyData } from '@/lib/export-data';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { marketPushPromptKey } from '@/components/market-push-optin-sheet';
import { getCurrentCoords } from '@/lib/location';
import {
  becameGranted,
  enableAction,
  shouldShowSystemBlockedNotice,
  type PermissionSnapshot,
} from '@/lib/notification-permission';
import { getNotificationPermissionSnapshot, registerPushToken } from '@/lib/push';
import { hasPasswordIdentity, socialProviderLabel } from '@/lib/social-auth';
import type { LangPref, ThemePref } from '@/lib/preferences';

/**
 * Ecranul de setări, comun ambelor roluri (PLAN_FAZA10.md §3).
 * Limba și tema se schimbă instant (fără restart) și persistă în AsyncStorage.
 */

const LANGS: LangPref[] = ['auto', 'ro', 'en', 'de'];
const THEMES: ThemePref[] = ['auto', 'light', 'dark'];
/** Raze fixe, nu câmp liber: alegerea e mai rapidă și evită valori absurde. */
const RADII: (number | null)[] = [25, 50, 100, 200, null];

export function SettingsScreen({
  editPath,
  backPath,
  deletePath,
  blockedPath,
  moderationPath,
  changePasswordPath,
  changeEmailPath,
  twoFactorPath,
}: {
  editPath: string;
  backPath: string;
  deletePath: string;
  blockedPath: string;
  moderationPath: string;
  changePasswordPath: string;
  changeEmailPath: string;
  twoFactorPath: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useBack(backPath);
  const { lang, setLang, theme, setTheme } = useSettings();
  const { session, profile, updateProfile } = useAuth();
  const [sheet, setSheet] = useState<'lang' | 'theme' | 'radius' | null>(null);
  const [locating, setLocating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportGuard = useSubmitGuard();
  // PLAN_1.1_FIX 7.9: necititele de moderare (un SELECT la montare; fără view pe server → 0).
  const { unreadCount: moderationUnread } = useModerationNotices();

  const isMechanic = profile?.role === 'mechanic';
  // 1.1 (G): `fetchProfile` citește `select('*')`, deci cheia lipsește din profil cât timp
  // migrarea 20261027 nu e rulată pe server — proba de schemă, fără nicio cerere în plus.
  // Fără coloană, comutatorul nu trimite nimic (UPDATE-ul ar da PGRST204/42703).
  const hasMentionPushColumn = profile != null && 'mention_push_enabled' in profile;

  async function handleMentionPushChange(next: boolean) {
    if (!hasMentionPushColumn) {
      Alert.alert(t('common.error'), t('settings.saveError'));
      return;
    }
    // Pe eroare, refetch-ul din updateProfile readuce valoarea reală a comutatorului.
    const error = await updateProfile({ mention_push_enabled: next });
    if (error) Alert.alert(t('common.error'), t('settings.saveError'));
  }
  const hasPosition = profile?.latitude != null && profile?.longitude != null;

  const userId = session?.user.id;
  const pushOn = profile?.push_enabled ?? true;
  const [permission, setPermission] = useState<PermissionSnapshot | null>(null);
  const permissionRef = useRef<PermissionSnapshot | null>(null);
  const pushOnRef = useRef(pushOn);
  const enablingRef = useRef(false);

  useEffect(() => {
    pushOnRef.current = pushOn;
  }, [pushOn]);

  const refreshPermission = useCallback(async () => {
    const next = await getNotificationPermissionSnapshot();
    const previous = permissionRef.current;
    permissionRef.current = next;
    setPermission(next);
    if (userId && pushOnRef.current && !enablingRef.current && becameGranted(previous, next)) {
      void registerPushToken(userId, { prompt: false });
    }
    return next;
  }, [userId]);

  useEffect(() => {
    void refreshPermission();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPermission();
    });
    return () => sub.remove();
  }, [refreshPermission]);

  function openSystemSettings() {
    Linking.openSettings().catch(() => {});
  }

  async function handlePushChange(next: boolean) {
    void updateProfile({ push_enabled: next });
    if (!next || !userId || enablingRef.current) return;
    enablingRef.current = true;
    try {
      const action = enableAction(await refreshPermission());
      if (action === 'open-settings') {
        openSystemSettings();
        return;
      }
      await registerPushToken(userId, { prompt: true });
      await refreshPermission();
    } finally {
      enablingRef.current = false;
    }
  }

  // 1.1 (6.4): „Descarcă datele mele” — garda sincronă oprește dublul tap înainte de re-randare
  // (serverul dă exportul o dată pe zi; al doilea apel ar consuma doar mesajul „o dată pe zi”).
  function handleExport() {
    void exportGuard(async () => {
      setExporting(true);
      const { error } = await exportMyData();
      setExporting(false);
      if (error) Alert.alert(t('common.error'), error);
    });
  }

  function radiusLabel(km: number | null): string {
    return km == null ? t('settings.radiusOff') : t('settings.radiusKm', { km });
  }

  const radiusActions: SheetAction[] = RADII.map((km) => ({
    label: radiusLabel(km),
    icon: km === (profile?.notify_radius_km ?? null) ? 'check-circle' : 'radio-button-unchecked',
    onPress: () => updateProfile({ notify_radius_km: km }),
  }));

  // Poziția de referință a mecanicului (atelier/domiciliu) — o citim o dată, la cerere.
  // Filtrul de rază n-are sens fără ea, deci o setare eșuată trebuie spusă explicit.
  async function handleSetPosition() {
    setLocating(true);
    const result = await getCurrentCoords();
    setLocating(false);

    if ('error' in result) {
      Alert.alert(t('settings.positionError'));
      return;
    }
    const err = await updateProfile({
      latitude: result.latitude,
      longitude: result.longitude,
    });
    if (err) Alert.alert(t('settings.positionError'));
  }

  // Bifa marchează opțiunea activă; restul primesc cercul gol.
  const langActions: SheetAction[] = LANGS.map((value) => ({
    label: t(`settings.lang.${value}`),
    icon: value === lang ? 'check-circle' : 'radio-button-unchecked',
    onPress: () => setLang(value),
  }));

  const themeActions: SheetAction[] = THEMES.map((value) => ({
    label: t(`settings.theme.${value}`),
    icon: value === theme ? 'check-circle' : 'radio-button-unchecked',
    onPress: () => setTheme(value),
  }));

  return (
    <ThemedView style={styles.container}>
      <ScreenHeader title={t('settings.title')} onBack={goBack} />

      <ScrollView contentContainerStyle={styles.content}>
        <RowGroup>
          <ListRow
            icon="person"
            label={t('settings.editProfile')}
            onPress={() => router.push(editPath as never)}
          />
          {hasPasswordIdentity(session?.user) ? (
            <>
              <ListRow
                icon="lock-outline"
                label={t('settings.changePassword')}
                onPress={() => router.push(changePasswordPath as never)}
              />
              <ListRow
                icon="alternate-email"
                label={t('settings.changeEmail')}
                value={session?.user.email ?? undefined}
                onPress={() => router.push(changeEmailPath as never)}
              />
            </>
          ) : (
            // 6 oct: cont Google/Apple, fără parolă — parola și emailul se gestionează la
            // furnizor; aici doar arătăm cu ce e conectat contul.
            <ListRow
              icon="verified-user"
              label={t('settings.signedInWith', { provider: socialProviderLabel(session?.user) ?? '' })}
              value={session?.user.email ?? undefined}
              chevron={false}
            />
          )}
          {/* PLAN_1.1_FIX 4.4: autentificarea în doi pași, doar pentru conturile admin. */}
          {profile?.role === 'admin' ? (
            <ListRow
              icon="security"
              label={t('twoFactor.title')}
              onPress={() => router.push(twoFactorPath as never)}
            />
          ) : null}
        </RowGroup>

        <SectionLabel>{t('settings.appearance')}</SectionLabel>
        <RowGroup>
          <ListRow
            icon="language"
            label={t('settings.language')}
            value={t(`settings.lang.${lang}`)}
            onPress={() => setSheet('lang')}
          />
          <ListRow
            icon="brightness-6"
            label={t('settings.theme.label')}
            value={t(`settings.theme.${theme}`)}
            onPress={() => setSheet('theme')}
          />
        </RowGroup>

        <SectionLabel>{t('settings.notifications')}</SectionLabel>
        <RowGroup>
          <SwitchRow
            icon="notifications"
            label={t('settings.pushEnabled')}
            value={pushOn}
            // Pornirea comutatorului repară și un token lipsă (ex. permisiunea de
            // notificări acordată ABIA DUPĂ login, din setările Android) — altfel
            // înregistrarea rulează doar la pornirea aplicației. În Expo Go iese tăcut.
            onValueChange={(next) => void handlePushChange(next)}
          />

          {shouldShowSystemBlockedNotice(pushOn, permission) ? (
            <>
              <ListRow icon="notifications-off" label={t('settings.pushBlockedBySystem')} chevron={false} />
              <ListRow icon="settings" label={t('photos.openSettings')} onPress={openSystemSettings} />
            </>
          ) : null}

          {/* 8 sept 2026: Marketul notifică TOȚI utilizatorii la anunț nou, deci are
              nevoie de propriul opt-out. Ascuns cât timp comutatorul global e oprit —
              atunci nu pleacă oricum nimic, iar alegerea rămâne salvată pe server. */}
          {(profile?.push_enabled ?? true) ? (
            <SwitchRow
              icon="storefront"
              label={t('settings.marketPushEnabled')}
              value={profile?.market_push_enabled ?? false}
              onValueChange={(next) => {
                // 7.10: cine alege singur nu mai e întrebat de foaia de opt-in din Market (review 9 nov).
                if (session?.user.id) {
                  AsyncStorage.setItem(marketPushPromptKey(session.user.id), next ? 'accepted' : 'declined').catch(() => {});
                }
                void updateProfile({ market_push_enabled: next });
              }}
            />
          ) : null}

          {/* 1.1 (G): mențiunile și reply-urile din canal vin imediat, peste pauza de
              2 minute a canalului — opt-out separat, dominat de comutatorul global. */}
          {(profile?.push_enabled ?? true) ? (
            <SwitchRow
              icon="alternate-email"
              label={t('settings.mentionPushLabel')}
              value={profile?.mention_push_enabled ?? true}
              onValueChange={(next) => void handleMentionPushChange(next)}
            />
          ) : null}

          {/* Raza și poziția au sens doar pentru mecanic: el primește anunțurile noi. */}
          {isMechanic ? (
            <>
              <ListRow
                icon="radar"
                label={t('settings.radius')}
                value={radiusLabel(profile?.notify_radius_km ?? null)}
                onPress={() => setSheet('radius')}
              />
              <ListRow
                icon="my-location"
                label={t('settings.position')}
                value={
                  locating
                    ? t('settings.positionLoading')
                    : hasPosition
                      ? t('settings.positionSet')
                      : t('settings.positionUnset')
                }
                onPress={handleSetPosition}
              />
            </>
          ) : null}
        </RowGroup>

        {(profile?.push_enabled ?? true) ? (
          <ThemedText themeColor="textSecondary" type="small">
            {t('settings.mentionPushHint')}
          </ThemedText>
        ) : null}

        {isMechanic && profile?.notify_radius_km != null && !hasPosition ? (
          <ThemedText themeColor="textSecondary" type="small">
            {t('settings.radiusNeedsPosition')}
          </ThemedText>
        ) : null}

        {/* Faza 18: gestionarea blocărilor — cerință Apple (Guideline 1.2 UGC). */}
        <SectionLabel>{t('settings.privacySection')}</SectionLabel>
        <RowGroup>
          {/* PLAN_1.1_FIX 7.9 (DSA art. 17): motivarea acțiunilor de moderare asupra conținutului tău. */}
          <ListRow
            icon="gavel"
            label={t('settings.moderationNotices')}
            value={moderationUnread > 0 ? String(moderationUnread) : undefined}
            onPress={() => router.push(moderationPath as never)}
          />
          <ListRow
            icon="block"
            label={t('settings.blockedUsers')}
            onPress={() => router.push(blockedPath as never)}
          />
        </RowGroup>

        <ThemedText themeColor="textSecondary" type="small" style={styles.version}>
          {t('settings.version', { version: Constants.expoConfig?.version ?? '—' })}
        </ThemedText>

        {/* Zonă distructivă, separată vizual: ștergerea contului nu trebuie apăsată din greșeală. */}
        <View style={styles.dangerZone}>
          <RowGroup>
            {/* 1.1 (6.4, GDPR art. 20). ListRow n-are loc de spinner: cât durează, textul din dreapta
                arată „Se pregătește…” și rândul e dezactivat (fără onPress), ca la poziția de mai sus. */}
            <ListRow
              icon="download"
              label={t('settings.exportData')}
              value={exporting ? t('settings.exportLoading') : undefined}
              chevron={!exporting}
              onPress={exporting ? undefined : handleExport}
            />
            <ListRow
              icon="delete-forever"
              label={t('settings.deleteAccount')}
              destructive
              onPress={() => router.push(deletePath as never)}
            />
          </RowGroup>
        </View>
      </ScrollView>

      <ActionSheet
        visible={sheet === 'radius'}
        title={t('settings.radius')}
        actions={radiusActions}
        onClose={() => setSheet(null)}
      />

      <ActionSheet
        visible={sheet === 'lang'}
        title={t('settings.language')}
        actions={langActions}
        onClose={() => setSheet(null)}
      />
      <ActionSheet
        visible={sheet === 'theme'}
        title={t('settings.theme.label')}
        actions={themeActions}
        onClose={() => setSheet(null)}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.two },
  version: { textAlign: 'center', marginTop: Spacing.four },
  dangerZone: { marginTop: Spacing.four },
});
