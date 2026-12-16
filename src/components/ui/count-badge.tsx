import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Radius } from '@/constants/theme';

const BADGE_HEIGHT = 18;

export function CountBadge({
  value,
  style,
}: {
  value: string | number;
  style?: StyleProp<ViewStyle>;
}) {
  const label = String(value);
  if (label === '' || label === '0') return null;
  return (
    <View style={[styles.badge, style]}>
      <Text allowFontScaling={false} numberOfLines={1} style={styles.text}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: BADGE_HEIGHT,
    height: BADGE_HEIGHT,
    paddingHorizontal: 5,
    borderRadius: Radius.circle,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    fontVariant: ['tabular-nums'],
  },
});
