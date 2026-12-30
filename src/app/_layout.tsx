import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Slot, useRouter, useSegments } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { I18nextProvider } from 'react-i18next';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AccountGateSheet } from '@/components/account-gate-sheet';
import { SubscriptionGateSheet } from '@/components/subscription-gate-sheet';
import { CaptchaHost } from '@/components/captcha-host';
import { OfflineBanner } from '@/components/offline-banner';
import { UpdatePrompt } from '@/components/update-prompt';
import { AccountGateProvider } from '@/hooks/use-account-gate';
import { AuthProvider, useAuth } from '@/hooks/use-auth';
// Efect secundar, doar web: Alert.alert e no-op în react-native-web — fără shim,
// erorile și confirmările erau invizibile în browser (vezi lib/web-alert.ts).
import '@/lib/web-alert';
import { BlockedProvider } from '@/hooks/use-blocked';
import { useLangSync } from '@/hooks/use-lang-sync';
import { usePushNavigation } from '@/hooks/use-push-navigation';
import { PushPermissionRequestProvider } from '@/hooks/use-push-permission-request';
import { SettingsProvider, useSettings } from '@/hooks/use-settings';
import { SubscriptionProvider } from '@/hooks/use-subscription';
import { TermsStatusProvider, useTermsStatus } from '@/hooks/use-terms-status';
import { isBanned } from '@/lib/ban';
import { sessionNeedsMfa } from '@/lib/mfa';
import { resolvePendingLink, takePendingLink } from '@/lib/pending-link';
import i18n from '@/i18n';

function RootLayoutNav() {
  const { session, profile, profileMissing, loading, isGuest } = useAuth();
  const { resolvedScheme, ready, adminViewAs, setAdminViewAs } = useSettings();
  const { loading: termsLoading, needsAcceptance } = useTermsStatus();
  const segments = useSegments();
  const router = useRouter();

  // Tap pe notificare → ecranul potrivit; limba userului → serverul, pentru textul push.
  usePushNavigation();
  useLangSync();

  useEffect(() => {
    if (loading) return;

    // Cast: tipurile rutelor (.expo/types/router.d.ts) sunt generate abia la `expo start`
    // / `expo export`, deci lipsesc pe CI și nu admit nici lista goală (la reload în Expo Go
    // segments chiar e []). Garda compară doar string-uri, nu are nevoie de tipurile exacte.
    const seg = segments as string[];
    const inAuth = seg[0] === '(auth)';
    const inAdmin = seg[0] === '(admin)';
    const inDriver = seg[0] === '(driver)';
    const inMechanic = seg[0] === '(mechanic)';
    const onRoleSelect = inAuth && seg[1] === 'role-select';
    const onBanned = inAuth && seg[1] === 'banned';
    const onTwoFactor = inAuth && seg[1] === 'two-factor';
    // 8.2 (C8.2): cât timp poarta „Termenii s-au actualizat” e jos, doar ecranul ei și cele 3
    // ieșiri care au nevoie de rută proprie (textele și ștergerea contului).
    const onTermsGate =
      inAuth && ['terms-update', 'terms', 'privacy', 'delete-account'].includes(seg[1] ?? '');
    // 8.2 (C8.2): textele deschise din „Continuând, accepți…” de pe alegerea rolului (cont fără profil).
    const onLegal = inAuth && (seg[1] === 'terms' || seg[1] === 'privacy');
    const noRoute = seg.length === 0;
    // Link de profil partajat, trucksos.net/p/<id> (7 sept): ecranul /p/[id] își
    // decide singur soarta — cu sesiune rezolvă rolul și navighează, fără sesiune ține
    // linkul minte (pe web arată pagina de instalare). Garda NU-l ricoșează.
    const inSharedLink = seg[0] === 'p';
    // Linkul de activare din e-mailul de confirmare, trucksos.net/auth/confirm (1.1, Faza C):
    // pe web pagina rămâne afișată (buton „Activează contul", apoi „Cont activat"), pe nativ
    // ecranul verifică și face el `router.replace('/')`. Garda NU-l ricoșează — nici fără
    // sesiune, nici cu sesiunea nou creată fără profil (altfel „Cont activat" ar sări direct
    // la alegerea rolului înainte ca omul să-l vadă).
    const inAuthLink = seg[0] === 'auth';
    // 8.3 (DSA art. 16): trucksos.net/report — sesizare fără cont; ecranul merge cu sau fără sesiune. Garda NU-l ricoșează.
    const inReport = seg[0] === 'report';
    // 1.1 (Faza B): grupul oaspeților. Cu sesiune nu are ce căuta acolo (vezi ramurile de jos).
    const inGuest = seg[0] === '(guest)';

    if (!session) {
      // La delogare, un admin care era în mod șofer/mecanic revine implicit la mod admin.
      if (adminViewAs !== 'admin') setAdminViewAs('admin');
      if (isGuest) {
        // Oaspetele („Continuă fără cont"): (guest), linkurile partajate / de activare și
        // ecranele de autentificare (foaia „Fă-ți cont" duce acolo). Orice altceva — pornirea
        // fără rută sau un grup de cont, de ex. (driver) — ajunge pe anunțurile oaspeților.
        if (!inGuest && !inAuth && !inSharedLink && !inAuthLink && !inReport) {
          router.replace('/(guest)/announcements' as never);
        }
      } else if (!inAuth && !inSharedLink && !inAuthLink && !inReport) {
        router.replace('/(auth)/login');
      }
    } else if (sessionNeedsMfa(session)) {
      // 1.1 (PLAN_1.1_FIX 4.4): contul are autentificarea în doi pași activă, iar sesiunea e
      // încă aal1 (login cu parola/Google/Apple, sau sesiune veche de pe telefon) → întâi codul
      // din aplicația de autentificare. Înaintea oricărei alte ramuri (profil, admin, ban), ca
      // nimic din cont să nu se deschidă fără el; ieșirea e „Deconectare" de pe ecran. Fără
      // factor verificat (toți utilizatorii, inclusiv sesiunile din 1.0.8) ramura nu se atinge.
      if (!onTwoFactor) router.replace('/(auth)/two-factor' as never);
    } else if (profile && termsLoading) {
      // 8.2 (C8.2): starea consimțământului se citește o dată per sesiune (useTermsStatus, max 5 s);
      // până atunci nu rutăm (ecranul de încărcare de mai jos), altfel ecranul de start ar clipi
      // înaintea porții.
    } else if (profile && needsAcceptance) {
      // 8.2 (C8.2): serverul spune că versiunea acceptată nu e TERMS_VERSION (NULL la conturile
      // 1.0.x) → „Termenii s-au actualizat”, pentru TOȚI cu sesiune + profil, inclusiv admini și
      // conturi banate (are Deconectare / Ștergere). Citire picată = fără poartă (lib/terms.ts).
      if (!onTermsGate) router.replace('/(auth)/terms-update' as never);
    } else if (!profile) {
      // Doar cu confirmarea serverului ca nu exista profil (cont nou). O citire picata pe
      // retea nu mai trimite nicaieri: ramane ecranul curent / cel de incarcare (14 oct 2026).
      // 15 oct: o identitate Google/Apple fara cont venita de pe LOGIN nu ajunge aici —
      // use-auth o deconecteaza (profileMissing ramane false) si login-ul explica de ce.
      if (profileMissing && !onRoleSelect && !onLegal && !inAuthLink) router.replace('/(auth)/role-select');
    } else if (profile.role === 'admin') {
      // Adminul poate „intra ca" șofer/mecanic (Faza 16), altfel stă în (admin).
      // Ramura e ÎNAINTEA check-ului de ban — adminii nu ajung pe ecranul de ban.
      if (adminViewAs === 'driver') {
        if (!inDriver && !inSharedLink && !inAuthLink && !inReport) router.replace('/(driver)/announcements');
      } else if (adminViewAs === 'mechanic') {
        if (!inMechanic && !inSharedLink && !inAuthLink && !inReport) router.replace('/(mechanic)/feed');
      } else if (!inAdmin && !inSharedLink && !inAuthLink && !inReport) {
        // Un link amânat de pe un ecran de oaspete nu are echivalent în grupul (admin).
        const pending = takePendingLink();
        const target = pending && !pending.startsWith('/(guest)') ? pending : null;
        router.replace((target ?? '/(admin)/dashboard') as never);
      }
    } else if (isBanned(profile)) {
      // Cont banat (aplicativ): capturat pe ecranul de ban. Sesiunea rămâne validă
      // (mesaj clar + drept GDPR de ștergere self-service).
      if (!onBanned) router.replace('/(auth)/banned');
    } else if (inAuth || noRoute || inAdmin || inGuest) {
      // `|| inAdmin`: un non-admin nu are ce căuta în grupul admin → înapoi acasă.
      // `|| inGuest` (1.1): fost oaspete, acum cu cont → ecranele lui de cont.
      // Linkul amânat (profil partajat deschis fără sesiune, sau ecranul de oaspete de pe
      // care a cerut contul — persistat, deci supraviețuiește OTP-ului / redirectului
      // Google) are prioritate față de ecranul de start; cel de oaspete e tradus pe
      // ecranul echivalent al rolului (resolvePendingLink).
      const side = profile.role === 'driver' ? 'driver' : 'mechanic';
      const home = side === 'driver' ? '/(driver)/announcements' : '/(mechanic)/feed';
      const pending = takePendingLink();
      const target = pending ? resolvePendingLink(pending, side) : null;
      router.replace((target ?? home) as never, { withAnchor: true });
    }
  }, [
    session,
    profile,
    profileMissing,
    loading,
    isGuest,
    segments,
    adminViewAs,
    setAdminViewAs,
    router,
    termsLoading,
    needsAcceptance,
  ]);

  // `ready` evită un flash pe tema greșită cât citim preferința din AsyncStorage.
  // 8.2 (C8.2): și cât citim starea consimțământului — dar nu peste ecranul codului 2FA.
  if (loading || !ready || (termsLoading && !!session && !sessionNeedsMfa(session))) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color="#164F9E" />
      </View>
    );
  }

  return (
    <ThemeProvider value={resolvedScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Slot />
      {/* „Versiune nouă disponibilă" (17 sept): peste orice ecran, doar cu sesiune + profil
          (nu peste auth / ban) sau pentru oaspeți (1.1: app_versions e citibil de anon);
          pe web nu apare. O dată la 24h — vezi useUpdatePrompt. */}
      <UpdatePrompt
        enabled={
          (!!session &&
            !!profile &&
            !isBanned(profile) &&
            !sessionNeedsMfa(session) &&
            // 8.2 (C8.2): nu peste poarta „Termenii s-au actualizat”.
            !needsAcceptance) ||
          (isGuest && !session)
        }
      />
      {/* 1.1 (Faza B2): „Ai nevoie de un cont" — o deschide useAccountGate().requireAccount. */}
      <AccountGateSheet />
      <SubscriptionGateSheet />
      {/* 1.1 (PLAN_1.1_FIX 1.8): Turnstile pe telefon — se montează doar cu cheie configurată. */}
      <CaptchaHost />
      <OfflineBanner />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  // SafeAreaProvider explicit la rădăcină (PLAN_FAZA17.md L1): până acum insets veneau
  // doar din providerul intern al navigatoarelor expo-router, iar ecranul de loading de
  // mai sus era în afara oricărui context de insets.
  return (
    // GestureHandlerRootView: cerut de GestureDetector (swipe-to-reply în chat);
    // expo-router NU îl adaugă singur.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SettingsProvider>
          <I18nextProvider i18n={i18n}>
            <AuthProvider>
              <AccountGateProvider>
                {/* 1.1 (7.6, AUDIT E.21; 5 nov 2026: fără ecran înaintea dialogului sistemului):
                    usePushPermissionRequest().request cere direct dialogul de notificări după
                    alegerea rolului, publicarea unui anunț, o ofertă sau la prima intrare pe
                    ecranul de start. Aici, la rădăcină: alegerea rolului e în (auth), iar
                    ecranele care declanșează cererea se demontează imediat după. */}
                <PushPermissionRequestProvider>
                  <BlockedProvider>
                    {/* 1.1 (8.2, C8.2): starea consimțământului la Termeni — poarta din garda de sus. */}
                    <TermsStatusProvider>
                      <SubscriptionProvider>
                        <RootLayoutNav />
                      </SubscriptionProvider>
                    </TermsStatusProvider>
                  </BlockedProvider>
                </PushPermissionRequestProvider>
              </AccountGateProvider>
            </AuthProvider>
          </I18nextProvider>
        </SettingsProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
