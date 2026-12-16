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
import { useFeedBadge, useApplicationsBadge } from '@/hooks/use-mechanic-badges';
import { useMarketBadge } from '@/hooks/use-market-badge';
import { OpenAnnouncementsProvider } from '@/hooks/use-open-announcements';
import { RadiusFilterProvider } from '@/hooks/use-radius-filter';
import { formatBadge } from '@/lib/badge';
import { CONVERSATIONS_LIST_TARGET } from '@/lib/cancel-on-back';
import { useTabPress } from '@/hooks/use-tab-press';

const HIDDEN_TABS = ['profile', 'public-profile'] as const;

export default function MechanicLayout() {
  // RadiusFilterProvider trebuie să învelească componenta care citește `useRadiusFilter`
  // (bulina de Feed respectă raza activă) — de aceea tab-urile sunt un copil separat.
  // OpenAnnouncementsProvider (1.1, faza 4.3) stă înăuntru (citește raza): feed-ul și harta
  // folosesc același set de anunțuri, cu același cache.
  return (
    <RadiusFilterProvider>
      <OpenAnnouncementsProvider>
        <MechanicTabs />
      </OpenAnnouncementsProvider>
    </RadiusFilterProvider>
  );
}

function MechanicTabs() {
  const theme = useTheme();
  const tabPress = useTabPress(HIDDEN_TABS);
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { counts: unreadCounts } = useUnreadCounts(userId);
  const { channels } = useChannels();
  const globalChannel = channels.find((c) => c.type === 'global');
  const { count: channelUnread } = useChannelUnreadCount(userId, globalChannel?.id);
  const totalUnread = Object.values(unreadCounts).reduce((a, b) => a + b, 0) + channelUnread;

  const { hasNew: feedNew, refresh: refreshFeed, markSeen: markFeedSeen } = useFeedBadge(userId);
  const {
    hasNew: appsNew,
    refresh: refreshApps,
    markSeen: markAppsSeen,
  } = useApplicationsBadge(userId);
  const {
    hasNew: marketNew,
    refresh: refreshMarket,
    markSeen: markMarketSeen,
  } = useMarketBadge(userId);

  // Web pe ecran lat: aceleași rute, dar ca bară laterală (design „Web Redesign").
  const wide = useWideLayout();
  // Inaltimea + respiroul de jos ale barei pe nativ (vezi nota din tab-label).
  const tabBarNative = useTabBarNativeStyle();
  // Font comun pentru toate etichetele barei — cea mai lungă dictează mărimea.
  const tabFontSize = useTabLabelFontSize([
    t('mechanic.tabs.map'),
    t('mechanic.tabs.feed'),
    t('mechanic.tabs.applications'),
    t('mechanic.tabs.conversations'),
    t('market.tabTitle'),
  ]);

  return (
    <Tabs
      // Back-ul fizic duce MEREU spre tab-ul de start, nu prin istoricul de
      // tab-uri (cerere 7 aug, consecvent cu șoferul); de pe tab-ul de start,
      // useExitConfirm întreabă dacă închide aplicația. Startul e FEED-ul (acolo
      // aterizează intrarea ca mecanic), nu Harta — fără `initialRouteName`,
      // „initialRoute" ar cădea pe primul tab declarat, adică Harta (bug 26 aug).
      backBehavior="initialRoute"
      initialRouteName="feed"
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
      {/* Harta prima, lângă Feed: sunt două vederi peste aceleași anunțuri deschise. */}
      <Tabs.Screen
        name="map"
        options={{
          title: t('mechanic.tabs.map'),
          tabBarLabel: tabLabel(t('mechanic.tabs.map'), tabFontSize),
          tabBarIcon: ({ color, size }) => <TabIcon name="map" size={size} color={color} />,
        }}
        listeners={tabPress.listenersFor('map', {
          onPress: () => {
            refreshFeed();
            refreshApps();
            refreshMarket();
          },
        })}
      />
      <Tabs.Screen
        name="feed"
        options={{
          title: t('mechanic.tabs.feed'),
          tabBarLabel: tabLabel(t('mechanic.tabs.feed'), tabFontSize),
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="truck" size={size} color={color} dot={feedNew} />
          ),
        }}
        listeners={tabPress.listenersFor('feed', {
          // Deschiderea Feed-ului = „văzut": stinge bulina (scrie feed_last_seen).
          onPress: () => {
            markFeedSeen();
            refreshApps();
            refreshMarket();
          },
        })}
      />
      <Tabs.Screen
        name="applications"
        options={{
          title: t('mechanic.tabs.applications'),
          tabBarLabel: tabLabel(t('mechanic.tabs.applications'), tabFontSize),
          tabBarIcon: ({ color, size }) => (
            <TabIcon name="clipboard" size={size} color={color} dot={appsNew} />
          ),
        }}
        listeners={tabPress.listenersFor('applications', {
          onPress: () => {
            markAppsSeen();
            refreshFeed();
            refreshMarket();
          },
        })}
      />
      <Tabs.Screen
        name="conversations"
        options={{
          title: t('mechanic.tabs.conversations'),
          tabBarLabel: tabLabel(t('mechanic.tabs.conversations'), tabFontSize),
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
          onPress: () => {
            refreshFeed();
            refreshApps();
            refreshMarket();
          },
        })}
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
          onPress: () => {
            markMarketSeen();
            refreshFeed();
            refreshApps();
          },
        })}
      />
      {/* Profilul se deschide din butonul-avatar al antetului (ScreenHeader.profileButton). */}
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="public-profile" options={{ href: null }} />
    </Tabs>
  );
}

// 1.1 (faza 9.1): o eroare la randare aici arată ecranul „Ceva n-a mers” (components/error-boundary.tsx),
// fără să demonteze navigatorul rădăcină.
export { RouteErrorBoundary as ErrorBoundary } from '@/components/error-boundary';
