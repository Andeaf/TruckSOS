import { useCallback, useRef } from 'react';

import {
  handleTabPress,
  nextOrigin,
  type TabNavigationLike,
  type TabPressEvent,
} from '@/lib/tab-press';

export interface TabPressOptions {
  onPress?: () => void;
  chatListTarget?: { screen?: string };
}

export function useTabPress(hiddenNames: readonly string[]) {
  const originRef = useRef<string | null>(null);

  const screenListeners = useCallback(
    ({ route }: { route: { name: string } }) => ({
      state: () => {
        originRef.current = nextOrigin(originRef.current, route.name, hiddenNames);
      },
    }),
    [hiddenNames],
  );

  const listenersFor = useCallback(
    (tabName: string, options: TabPressOptions = {}) =>
      ({ navigation }: { navigation: TabNavigationLike }) => ({
        tabPress: (event: TabPressEvent) => {
          handleTabPress({
            navigation,
            event,
            tabName,
            hiddenNames,
            originName: originRef.current,
            chatListTarget: options.chatListTarget,
          });
          options.onPress?.();
        },
      }),
    [hiddenNames],
  );

  return { screenListeners, listenersFor };
}
