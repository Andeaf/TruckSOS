import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import {
  TAB_BAR_WEB_STYLE,
  tabLabel,
  useTabBarNativeStyle,
  useTabLabelFontSize,
} from '@/components/tab-label';
import { AppTabBar, useWideLayout } from '@/components/web-sidebar';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/hooks/use-auth';
import { useUnreadCounts } from '@/hooks/use-chat';
import { useChannels, useChannelUnreadCount } from '@/hooks/use-channel-chat';
import { TabIcon } from '@/components/ui/tab-icon';
import { useMarketBadge } from '@/hooks/use-market-badge';
import { formatBadge } from '@/lib/badge';
import { CONVERSATIONS_LIST_TARGET } from '@/lib/cancel-on-back';
import { useTabPress } from '@/hooks/use-tab-press';

const HIDDEN_TABS = ['profile', 'mechanic-profile', 'public-profile', 'history'] as const;

export default function DriverLayout() {
  const theme = useTheme();
  const tabPress = useTabPress(HIDDEN_TABS);
  const { t } = useTranslation();
  const { session } = useAuth();
  const { counts: unreadCounts } = useUnreadCounts(session?.user.id);
  const { channels } = useChannels();
  const globalChannel = channels.find((c) => c.type === 'global');
  const { count: channelUnread } = useChannelUnreadCount(session?.user.id, globalChannel?.id);
  const totalUnread = Object.values(unreadCounts).reduce((a, b) => a + b, 0) + channelUnread;
  // Bulina de Market (8 sept): „a apărut ceva nou de la ultima ta vizită".
  const {
    hasNew: marketNew,
    refresh: refreshMarket,
    markSeen: markMarketSeen,
  } = useMarketBadge(session?.user.id);
  // Web pe ecran lat: aceleași rute, dar ca bară laterală (design „Web Redesign").
  const wide = useWideLayout();
  // Inaltimea + respiroul de jos ale barei pe nativ (vezi nota din tab-label).
  const tabBarNative = useTabBarNativeStyle();
  // Font comun pentru toate etichetele barei — cea mai lungă dictează mărimea.
  const tabFontSize = useTabLabelFontSize([
    t('driver.tabs.announcements'),
    t('driver.tabs.conversations'),
    t('search.tabTitle'),
    t('market.tabTitle'),
  ]);

  return (
    <Tabs
      // Back-ul fizic duce MEREU spre tab-ul de start (Anunțuri), nu prin istoricul
      // de tab-uri (cerere 7 aug: „de oriunde ajung pe pagina de anunțuri"); de pe
      // Anunțuri, useExitConfirm întreabă dacă închide aplicația. `initialRouteName`
      // explicit (26 aug): fără el, „initialRoute" cade pe primul tab DECLARAT —
      // corect azi, dar fragil la orice reordonare (vezi bug-ul de la mecanic).
      backBehavior="initialRoute"
      initialRouteName="announcements"
      tabBar={(props) => <AppTabBar {...props} />}
      screenListeners={tabPress.screenListeners}
      screenOptions={{
        headerShown: false,
        tabBarPosition: wide ? 'left' : 'bottom',
        tabBarActiveTintColor: theme.brand,
        tabBarInactiveTintColor: theme.textTertiary,
        tabBarStyle: {
          ...TAB_BAR_WEB_STYLE,
          ...tabBarNative,
          backgroundColor: theme.barBackground,
          borderTopWidth: 1,
          borderTopColor: theme.separator,
        },
        // Iconița+eticheta stau ancorate sus în bară — le coborâm puțin spre centru.
        tabBarItemStyle: { paddingTop: 4 },
      }}>
      <Tabs.Screen
        name="announcements"
        options={{
          title: t('driver.tabs.announcements'),
          tabBarLabel: tabLabel(t('driver.tabs.announcements'), tabFontSize),
          tabBarIcon: ({ color, size }) => <TabIcon name="list" size={size} color={color} />,
        }}
        listeners={tabPress.listenersFor('announcements', { onPress: refreshMarket })}
      />
      <Tabs.Screen
        name="conversations"
        options={{
          title: t('driver.tabs.conversations'),
          tabBarLabel: tabLabel(t('driver.tabs.conversations'), tabFontSize),
          tabBarIcon: ({ color, size }) => (
            <TabIcon
              name="message-circle"
              size={size}
              color={color}
              badge={totalUnread > 0 ? formatBadge(totalUnread) : undefined}
            />
          ),
        }}
        listeners={tabPress.listenersFor('conversations', {
          // Tap pe tab-ul Chat → mereu lista de conversații, nu un chat rămas deschis
          // `pop`: scoate din stivă chatul / canalul deschis, nu pune o listă nouă peste el
          // (altfel Back-ul din listă ducea înapoi în canal — bug-ul din 10 dec 2026).
          chatListTarget: CONVERSATIONS_LIST_TARGET,
          onPress: refreshMarket,
        })}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: t('search.tabTitle'),
          tabBarLabel: tabLabel(t('search.tabTitle'), tabFontSize),
          tabBarIcon: ({ color, size }) => <TabIcon name="search" size={size} color={color} />,
        }}
        listeners={tabPress.listenersFor('search', { onPress: refreshMarket })}
      />
      {/* Faza 19: Market ia locul Profilului în bară (strict — restul ordinii neatins). */}
      <Tabs.Screen
        name="market"
        options={{
          title: t('market.tabTitle'),
          tabBarLabel: tabLabel(t('market.tabTitle'), tabFontSize),
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="shopping-bag" size={size} color={color} dot={marketNew} />
          ),
        }}
        listeners={tabPress.listenersFor('market', {
          // Deschiderea Marketului = „văzut": stinge bulina (scrie market_last_seen).
          onPress: markMarketSeen,
        })}
      />
      {/* Profilul se deschide din butonul-avatar al antetului (ScreenHeader.profileButton). */}
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="mechanic-profile" options={{ href: null }} />
      <Tabs.Screen name="public-profile" options={{ href: null }} />
      {/* Istoricul se deschide din Profil, nu are tab propriu. */}
      <Tabs.Screen name="history" options={{ href: null }} />
    </Tabs>
  );
}

// 1.1 (faza 9.1): o eroare la randare aici arată ecranul „Ceva n-a mers” (components/error-boundary.tsx),
// fără să demonteze navigatorul rădăcină.
export { RouteErrorBoundary as ErrorBoundary } from '@/components/error-boundary';
