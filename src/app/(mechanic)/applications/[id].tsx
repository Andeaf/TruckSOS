import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { ApplyBottomSheet } from '@/components/apply-bottom-sheet';
import { Avatar } from '@/components/avatar';
import { MiniMap } from '@/components/mini-map';
import { PhotoGallery } from '@/components/photo-gallery';
import { ScreenHeader } from '@/components/screen-header';
import { SubscriptionLoadError } from '@/components/subscription-load-error';
import { SubscriptionLockedView } from '@/components/subscription-locked-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { IconButton } from '@/components/ui/icon-button';
import { Radius, Spacing } from '@/constants/theme';
import { approxCoordinate, useAdminMechanicMask } from '@/hooks/use-admin-mask';
import { useSignedUrl } from '@/hooks/use-signed-urls';
import { useSubscription } from '@/hooks/use-subscription';
import { useTheme } from '@/hooks/use-theme';
import {
  useApplication,
  withdrawApplication,
  dismissApplication,
} from '@/hooks/use-announcements';
import { useAnnouncementPhotos } from '@/hooks/use-announcement-photos';
import { useAnnouncementTranslation } from '@/hooks/use-announcement-translation';
import type { ApplicationStatus, PriceType } from '@/types/database';
import { openInGoogleMaps, openInMaps } from '@/lib/location';

const STATUS_COLORS: Record<ApplicationStatus, { color: string; bg: string }> = {
  pending:  { color: '#f59e0b', bg: '#f59e0b1A' },
  accepted: { color: '#22c55e', bg: '#22c55e1A' },
  rejected: { color: '#ef4444', bg: '#ef44441A' },
};

function StatusBadge({ status }: { status: ApplicationStatus }) {
  const { t } = useTranslation();
  const { color, bg } = STATUS_COLORS[status];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeLabel, { color }]}>
        {t(`mechanic.applications.status_${status}`)}
      </Text>
    </View>
  );
}

function priceLabel(priceType: PriceType, amount: number, currency: string, t: (k: string) => string) {
  const typeLabel = priceType === 'fixed'
    ? t('mechanic.apply.priceTypeFixed')
    : t('mechanic.apply.priceTypeHourly');
  return `${amount} ${currency} · ${typeLabel}`;
}

function SectionTitle({ label }: { label: string }) {
  return <ThemedText type="smallBold" style={styles.sectionTitle}>{label}</ThemedText>;
}

function InfoRow({ icon, text }: { icon: React.ComponentProps<typeof MaterialIcons>['name']; text: string }) {
  const theme = useTheme();
  return (
    <View style={styles.infoRow}>
      <MaterialIcons name={icon} size={14} color={theme.textSecondary} />
      {/* 15 sept: selectabil — locația/șasiul se copiază (ex. în Google Maps / Waze). */}
      <ThemedText themeColor="textSecondary" type="small" style={styles.infoText} selectable>
        {text}
      </ThemedText>
    </View>
  );
}

function ApplicationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { application: fetched, loading, failed, refresh } = useApplication(id);
  // Hook-ul pune `null` și când cererea pică (rețea slabă): la o reîncărcare păstrăm ultima
  // candidatură afișată (a ACESTUI id), în loc să golim ecranul din cauza unei erori trecătoare.
  const [lastItem, setLastItem] = useState(fetched);
  if (fetched && fetched !== lastItem) setLastItem(fetched);
  const item = fetched ?? (lastItem?.id === id ? lastItem : null);
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const adminMask = useAdminMechanicMask();
  const { locked, settled, requireSubscription } = useSubscription();
  const [sheetVisible, setSheetVisible] = useState(false);

  // 1.1: reîncărcare la fiecare REVENIRE pe ecran (din chat, din notificare) și la
  // pull-to-refresh — statusul (acceptată/respinsă) apare fără ieșire din ecran. Ales în locul
  // Realtime (mai ieftin, fără abonamente noi): aceeași cerere de până acum, doar repetată.
  // Primul focus al unui id se sare: `useApplication` încarcă deja la montare.
  const firstFocusIdRef = useRef<string | null>(null);
  // Reîncărcarea în zbor: o cerere venită între timp (focus, pull, onSuccess după editare) NU
  // se aruncă — răspunsul în zbor poate fi plecat înainte de schimbare (prețul vechi), deci
  // `pendingReloadRef` repornește încărcarea o dată după el, iar apelantul o așteaptă.
  const reloadPromiseRef = useRef<Promise<void> | null>(null);
  const pendingReloadRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const reload = useCallback((): Promise<void> => {
    if (reloadPromiseRef.current) {
      pendingReloadRef.current = true;
      return reloadPromiseRef.current;
    }
    pendingReloadRef.current = false;
    const promise = (async () => {
      try {
        do {
          pendingReloadRef.current = false;
          await refresh();
        } while (pendingReloadRef.current);
      } finally {
        reloadPromiseRef.current = null;
      }
    })();
    reloadPromiseRef.current = promise;
    return promise;
  }, [refresh]);
  useFocusEffect(
    useCallback(() => {
      if (firstFocusIdRef.current !== id) {
        firstFocusIdRef.current = id;
        return;
      }
      void reload();
    }, [id, reload])
  );
  const onPullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);
  // `id` din rută e al APLICAȚIEI; anunțul (deci pozele) se știe abia după load.
  const { photos } = useAnnouncementPhotos(item?.announcement?.id ?? '');
  const driverAvatarUrl = useSignedUrl(item?.announcement?.driver?.avatar_path);
  // 1.1 (H3): „Tradu” pe descriere. Selectul candidaturii nu cere `source_lang*` (ar pica pe
  // un server fără migrarea 20261028) → butonul e vizibil până la prima detecție.
  const translation = useAnnouncementTranslation(item?.announcement ?? null);
  const handleTranslate = () => {
    // 1.1 (B): oaspeții primesc pop-upul de cont aici
    translation.translate();
  };

  // Spinner pe tot ecranul doar până la prima încărcare; reîncărcările păstrează conținutul.
  if ((loading && !item) || (!item?.announcement && !settled)) {
    return (
      <ThemedView style={[styles.container, styles.centered, { paddingTop: insets.top }]}>
        <ActivityIndicator color={theme.textSecondary} />
      </ThemedView>
    );
  }

  if (locked && failed && !item?.announcement) {
    return (
      <SubscriptionLoadError
        title={t('mechanic.applications.detailTitle')}
        onBack={() => router.back()}
        onRetry={() => void reload()}
      />
    );
  }

  if (locked && !item?.announcement) {
    return (
      <SubscriptionLockedView
        title={t('mechanic.applications.detailTitle')}
        reason="viewAnnouncement"
        onBack={() => router.back()}
      />
    );
  }

  if (!item || !item.announcement) {
    return (
      <ThemedView style={[styles.container, { paddingTop: insets.top }]}>
        <IconButton
          label={t('a11y.back')}
          onPress={() => router.back()}
          style={styles.backButton}
          hitSlop={12}
          icon={<MaterialIcons name="arrow-back" size={24} color={theme.textSecondary} />}
        />
      </ThemedView>
    );
  }

  const { announcement } = item;
  const conversationId = announcement.conversations?.[0]?.id ?? null;
  const isResubmittable = item.status === 'rejected' && announcement.status === 'open';
  const isDismissable = !isResubmittable && (item.status === 'rejected' || announcement.status === 'cancelled');
  // Admin „ca mecanic” (1.1): cât candidatura nu e acceptată, vede ce vede un mecanic —
  // fără plăcuță/VIN, poziția la ~1 km. Mască client-side, doar pentru teste (use-admin-mask).
  const masked = adminMask && item.status !== 'accepted';
  const plateNumber = masked ? null : announcement.plate_number;
  const chassisNumber = masked ? null : announcement.chassis_number;
  const latitude = masked ? approxCoordinate(announcement.latitude) : announcement.latitude;
  const longitude = masked ? approxCoordinate(announcement.longitude) : announcement.longitude;

  const truckLine = announcement.truck_make || announcement.truck_model
    ? [announcement.truck_make, announcement.truck_model, announcement.truck_year].filter(Boolean).join(' ')
    : null;

  function handleWithdraw() {
    Alert.alert(
      t('mechanic.applications.withdrawConfirmTitle'),
      t('mechanic.applications.withdrawConfirmMessage'),
      [
        { text: t('driver.announcements.cancelConfirmCancel'), style: 'cancel' },
        {
          text: t('mechanic.applications.withdrawConfirmOk'),
          style: 'destructive',
          onPress: async () => {
            await withdrawApplication(item!.id);
            router.back();
          },
        },
      ]
    );
  }

  function handleDismiss() {
    Alert.alert(
      t('mechanic.applications.dismissConfirmTitle'),
      undefined,
      [
        { text: t('driver.announcements.cancelConfirmCancel'), style: 'cancel' },
        {
          text: t('mechanic.applications.dismissConfirmOk'),
          style: 'destructive',
          onPress: async () => {
            const err = await dismissApplication(item!.id);
            if (err) Alert.alert(t('common.error'), err);
            else router.back();
          },
        },
      ]
    );
  }

  return (
    <ThemedView style={styles.container}>
      <ScreenHeader
        title={t('mechanic.applications.detailTitle')}
        onBack={() => router.back()}
        right={<StatusBadge status={item.status} />}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onPullRefresh}
            tintColor={theme.brand}
            colors={[theme.brand]}
          />
        }>
        <SectionTitle label={t('mechanic.applications.sectionAnnouncement')} />
        <ThemedView type="backgroundElement" style={styles.section}>
          <View style={styles.personRow}>
            <Avatar
              url={driverAvatarUrl}
              name={announcement.driver?.full_name}
              size={36}
              userId={announcement.driver_id}
            />
            <ThemedText>{announcement.driver?.full_name ?? t('common.defaultUser')}</ThemedText>
          </View>
          <InfoRow icon="location-on" text={announcement.location} />
          {latitude != null && longitude != null ? (
            <>
              <MiniMap latitude={latitude} longitude={longitude} />
              {/* iOS: două butoane EGALE, unul lângă altul (Apple + Google Maps —
                  mulți nu folosesc Apple Maps). Android: doar Google, ca înainte. */}
              <View style={styles.mapsButtonsRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => openInMaps(latitude, longitude)}
                  style={({ pressed }) => [
                    styles.mapsButton,
                    Platform.OS === 'ios' && styles.mapsButtonHalf,
                    pressed && styles.pressed,
                  ]}
                  hitSlop={8}>
                  <MaterialIcons name="directions" size={16} color="#22c55e" />
                  <ThemedText style={styles.mapsButtonText} numberOfLines={1} adjustsFontSizeToFit>
                    {t(
                      Platform.OS === 'ios'
                        ? 'mechanic.feed.openInMapsIos'
                        : 'mechanic.feed.openInMaps',
                    )}
                  </ThemedText>
                </Pressable>
                {Platform.OS === 'ios' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      openInGoogleMaps(latitude, longitude)
                    }
                    style={({ pressed }) => [
                      styles.mapsButton,
                      styles.mapsButtonHalf,
                      pressed && styles.pressed,
                    ]}
                    hitSlop={8}>
                    <MaterialIcons name="directions" size={16} color="#22c55e" />
                    <ThemedText style={styles.mapsButtonText} numberOfLines={1} adjustsFontSizeToFit>
                      {t('mechanic.feed.openInMaps')}
                    </ThemedText>
                  </Pressable>
                ) : null}
              </View>
            </>
          ) : null}
          <ThemedText themeColor="textSecondary" type="small" style={styles.description} selectable>
            {translation.translated && !translation.translated.sameLanguage && translation.showingTranslation
              ? translation.translated.text
              : announcement.description}
          </ThemedText>
          {translation.translated && !translation.translated.sameLanguage ? (
            <View style={styles.translateRow}>
              {translation.showingTranslation ? (
                <ThemedText themeColor="textSecondary" type="small">
                  {t('common.translate.autoLabel')} ·
                </ThemedText>
              ) : null}
              <Pressable onPress={translation.toggle} hitSlop={8} accessibilityRole="button">
                <ThemedText type="small" style={[styles.translateLink, { color: theme.brand }]}>
                  {t(
                    translation.showingTranslation
                      ? 'common.translate.showOriginal'
                      : 'common.translate.showTranslation',
                  )}
                </ThemedText>
              </Pressable>
            </View>
          ) : translation.canTranslate ? (
            <>
              <Pressable
                onPress={handleTranslate}
                disabled={translation.loading}
                hitSlop={8}
                accessibilityRole="button"
                style={({ pressed }) => [styles.translateButton, pressed && styles.pressed]}>
                {translation.loading ? (
                  <ActivityIndicator size="small" color={theme.brand} />
                ) : (
                  <MaterialIcons name="translate" size={16} color={theme.brand} />
                )}
                <ThemedText type="small" style={[styles.translateLink, { color: theme.brand }]}>
                  {t('common.translate.button')}
                </ThemedText>
              </Pressable>
              {translation.error ? (
                <ThemedText type="small" style={styles.translateError}>
                  {t(translation.error)}
                </ThemedText>
              ) : null}
            </>
          ) : null}
          {truckLine ? <InfoRow icon="local-shipping" text={truckLine} /> : null}
          {plateNumber ? (
            <InfoRow icon="badge" text={`${t('truck.plateLabel')}: ${plateNumber}`} />
          ) : null}
          {chassisNumber ? (
            <InfoRow icon="tag" text={`${t('truck.chassisLabel')}: ${chassisNumber}`} />
          ) : null}
        </ThemedView>

        {photos.length > 0 ? (
          <>
            <SectionTitle label={t('photos.sectionTitle')} />
            <ThemedView type="backgroundElement" style={styles.section}>
              <PhotoGallery photos={photos} />
            </ThemedView>
          </>
        ) : null}

        <SectionTitle label={t('mechanic.applications.sectionOffer')} />
        <ThemedView type="backgroundElement" style={styles.section}>
          <ThemedText type="smallBold" style={styles.price}>
            {priceLabel(item.price_type, item.price_amount, item.currency, t)}
          </ThemedText>
          {item.message ? (
            <ThemedText themeColor="textSecondary" type="small" style={styles.offerMessage}>
              &quot;{item.message}&quot;
            </ThemedText>
          ) : null}
        </ThemedView>

        <View style={styles.actions}>
          {item.status === 'accepted' && conversationId ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/(mechanic)/conversations/[id]' as never, params: { id: conversationId } }, { withAnchor: true })}
              style={({ pressed }) => [styles.chatButton, pressed && styles.pressed]}>
              <MaterialIcons name="chat" size={16} color="#22c55e" />
              <Text style={styles.chatButtonText}>{t('mechanic.applications.goToChat')}</Text>
            </Pressable>
          ) : null}

          {isResubmittable ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (requireSubscription('apply')) setSheetVisible(true);
              }}
              style={({ pressed }) => [styles.resubmitButton, pressed && styles.pressed]}>
              <Text style={styles.resubmitButtonText}>{t('mechanic.apply.resubmitSheetTitle')}</Text>
            </Pressable>
          ) : null}

          {item.status === 'pending' ? (
            <Pressable
              accessibilityRole="button"
              onPress={handleWithdraw}
              style={({ pressed }) => [styles.withdrawButton, pressed && styles.pressed]}>
              <Text style={styles.withdrawButtonText}>{t('mechanic.applications.withdrawButton')}</Text>
            </Pressable>
          ) : null}

          {isDismissable ? (
            <Pressable
              accessibilityRole="button"
              onPress={handleDismiss}
              style={({ pressed }) => [styles.withdrawButton, pressed && styles.pressed]}>
              <Text style={styles.withdrawButtonText}>{t('mechanic.applications.dismissButton')}</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <ApplyBottomSheet
        visible={sheetVisible}
        announcementId={announcement.id}
        onClose={() => setSheetVisible(false)}
        onSuccess={() => { setSheetVisible(false); void reload(); }}
        applicationId={item.id}
        initialData={{
          priceType: item.price_type,
          priceAmount: item.price_amount,
          currency: item.currency,
          message: item.message || '',
        }}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { justifyContent: 'center', alignItems: 'center' },
  backButton: { padding: 4 },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
  },
  sectionTitle: {
    marginTop: Spacing.two,
    marginBottom: Spacing.one,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontSize: 11,
  },
  section: {
    borderRadius: Radius.card,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  infoText: { flex: 1 },
  mapsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    alignSelf: 'flex-start',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.control,
    borderWidth: 1.5,
    borderColor: '#22c55e',
  },
  mapsButtonText: { color: '#22c55e', fontSize: 14, fontWeight: '600' },
  mapsButtonsRow: { flexDirection: 'row', gap: Spacing.two },
  mapsButtonHalf: { flex: 1, alignSelf: 'auto', justifyContent: 'center' },
  description: { lineHeight: 20 },
  translateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    alignSelf: 'flex-start',
  },
  translateRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.one },
  translateLink: { fontWeight: '600' },
  translateError: { color: '#ef4444' },
  price: { color: '#22c55e', fontSize: 15 },
  offerMessage: { fontStyle: 'italic' },
  actions: { gap: Spacing.two, marginTop: Spacing.two },
  chatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    borderRadius: Radius.control,
    backgroundColor: '#22c55e1A',
    borderWidth: 1,
    borderColor: '#22c55e',
  },
  chatButtonText: { fontSize: 15, fontWeight: '600', color: '#22c55e' },
  resubmitButton: {
    paddingVertical: Spacing.three,
    borderRadius: Radius.control,
    backgroundColor: '#22c55e1A',
    borderWidth: 1,
    borderColor: '#22c55e',
    alignItems: 'center',
  },
  resubmitButtonText: { fontSize: 15, fontWeight: '600', color: '#22c55e' },
  withdrawButton: {
    paddingVertical: Spacing.three,
    borderRadius: Radius.control,
    backgroundColor: '#ef44441A',
    alignItems: 'center',
  },
  withdrawButtonText: { fontSize: 15, fontWeight: '600', color: '#ef4444' },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.badge,
    alignSelf: 'flex-start',
  },
  badgeLabel: { fontSize: 12, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});

export default function ApplicationDetailRoute() {
  const { locked } = useSubscription();
  return <ApplicationDetailScreen key={locked ? 'locked' : 'open'} />;
}
