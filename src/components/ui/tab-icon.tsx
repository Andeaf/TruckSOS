import { View, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { CountBadge } from '@/components/ui/count-badge';

/**
 * Iconiță de tab cu bulină opțională: punct (`dot`: noutăți Feed/Candidaturi din Faza 14.10,
 * Market din 8 sept 2026) sau număr (`badge`: necitite Chat, rapoarte admin).
 *
 * De ce în interiorul iconiței și nu `tabBarBadge`: pe web, peste 1024px, bara devine
 * `WebSidebar`, care randează DOAR `options.tabBarIcon` și `tabBarLabel` — `tabBarBadge` e
 * ignorat acolo (vezi web-sidebar.tsx). Bulina desenată aici apare identic pe toate platformele.
 *
 * Trăia local în `(mechanic)/_layout.tsx`; mutat aici pe 8 sept, când bulina de
 * Market a avut nevoie de el și în layout-ul șoferului.
 */
export function TabIcon({
  name,
  color,
  size,
  dot,
  badge,
}: {
  name: keyof typeof Feather.glyphMap;
  color: string;
  size: number;
  dot?: boolean;
  badge?: string | number;
}) {
  return (
    <View>
      <Feather name={name} size={size} color={color} />
      {badge !== undefined ? (
        <CountBadge value={badge} style={styles.badge} />
      ) : dot ? (
        <View style={styles.dot} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -7,
    left: '55%',
  },
  dot: {
    position: 'absolute',
    top: -3,
    right: -5,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#ef4444',
  },
});
