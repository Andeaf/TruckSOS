export type TabPressAction = 'switch' | 'pop-to-top' | 'scroll-to-top' | 'reset-to-root';

export interface TabPressContext {
  tabName: string;
  focusedName: string | undefined;
  originName: string | null;
  hiddenNames: readonly string[];
  stackDepth: number;
}

export function decideTabPress(ctx: TabPressContext): TabPressAction {
  if (ctx.focusedName === ctx.tabName) {
    return ctx.stackDepth > 1 ? 'pop-to-top' : 'scroll-to-top';
  }
  const inHiddenTab = ctx.focusedName !== undefined && ctx.hiddenNames.includes(ctx.focusedName);
  if (inHiddenTab && ctx.originName === ctx.tabName && ctx.stackDepth > 1) {
    return 'reset-to-root';
  }
  return 'switch';
}

export function nextOrigin(
  current: string | null,
  focusedName: string,
  hiddenNames: readonly string[],
): string | null {
  return hiddenNames.includes(focusedName) ? current : focusedName;
}

export function stackDepth(nested: { routes?: readonly unknown[] } | undefined): number {
  return nested?.routes?.length ?? 0;
}

export interface TabNavigationLike {
  getState(): {
    index: number;
    routes: readonly {
      key: string;
      name: string;
      params?: object;
      state?: { key?: string; index?: number; routes?: readonly { name?: string }[] };
    }[];
  };
  dispatch(action: { type: string; target?: string }): void;
  navigate(name: string, params?: object): void;
}

export function topRouteName(
  nested: { index?: number; routes?: readonly { name?: string }[] } | undefined,
): string | undefined {
  const routes = nested?.routes;
  if (!routes || routes.length === 0) return undefined;
  return routes[nested?.index ?? routes.length - 1]?.name;
}

export function requestedScreen(params: object | undefined): string | undefined {
  if (!params || !('screen' in params)) return undefined;
  return typeof params.screen === 'string' ? params.screen : undefined;
}

export interface TabPressEvent {
  target?: string;
  preventDefault(): void;
}

export interface HandleTabPressArgs {
  navigation: TabNavigationLike;
  event: TabPressEvent;
  tabName: string;
  hiddenNames: readonly string[];
  originName: string | null;
  chatListTarget?: { screen?: string };
}

export function handleTabPress(args: HandleTabPressArgs): TabPressAction {
  const { navigation, event, tabName, hiddenNames, originName, chatListTarget } = args;
  const state = navigation.getState();
  const route =
    state.routes.find((r) => r.key === event.target) ?? state.routes.find((r) => r.name === tabName);
  const action = decideTabPress({
    tabName,
    focusedName: state.routes[state.index]?.name,
    originName,
    hiddenNames,
    stackDepth: stackDepth(route?.state),
  });

  if (chatListTarget) {
    const top = topRouteName(route?.state) ?? requestedScreen(route?.params);
    const atList = top === undefined || top === chatListTarget.screen;
    if (action !== 'scroll-to-top' || !atList) {
      event.preventDefault();
      navigation.navigate(tabName, chatListTarget);
    }
    return action;
  }

  if (action === 'reset-to-root') {
    event.preventDefault();
    const stackKey = route?.state?.key;
    if (stackKey) navigation.dispatch({ type: 'POP_TO_TOP', target: stackKey });
    navigation.navigate(tabName);
  }
  return action;
}
