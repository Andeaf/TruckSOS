import {
  StackRouter,
  TabRouter,
  type NavigationState,
  type ParamListBase,
  type StackNavigationState,
  type TabNavigationState,
} from '@react-navigation/routers';
import { describe, expect, it, vi } from 'vitest';

import { CONVERSATIONS_LIST_TARGET } from '@/lib/cancel-on-back';
import {
  decideTabPress,
  handleTabPress,
  nextOrigin,
  stackDepth,
  type TabNavigationLike,
} from '@/lib/tab-press';

const HIDDEN = ['profile', 'public-profile'] as const;

describe('decideTabPress', () => {
  const base = { tabName: 'announcements', hiddenNames: HIDDEN, originName: null, stackDepth: 1 };

  it('tab focalizat cu ecrane peste rădăcină: pop-to-top', () => {
    expect(decideTabPress({ ...base, focusedName: 'announcements', stackDepth: 2 })).toBe('pop-to-top');
  });

  it('tab focalizat la rădăcină (sau stivă nemontată): derulare sus', () => {
    expect(decideTabPress({ ...base, focusedName: 'announcements', stackDepth: 1 })).toBe('scroll-to-top');
    expect(decideTabPress({ ...base, focusedName: 'announcements', stackDepth: 0 })).toBe('scroll-to-top');
  });

  it('din tab ascuns, pe tab-ul de origine cu detaliu deschis: reset-to-root', () => {
    expect(
      decideTabPress({ ...base, focusedName: 'public-profile', originName: 'announcements', stackDepth: 2 }),
    ).toBe('reset-to-root');
  });

  it('din tab ascuns, pe tab-ul de origine deja la rădăcină: navigare obișnuită', () => {
    expect(
      decideTabPress({ ...base, focusedName: 'profile', originName: 'announcements', stackDepth: 1 }),
    ).toBe('switch');
  });

  it('din tab ascuns, pe ALT tab decât originea: neschimbat', () => {
    expect(
      decideTabPress({ ...base, focusedName: 'public-profile', originName: 'market', stackDepth: 3 }),
    ).toBe('switch');
  });

  it('origine necunoscută (pornire la rece pe un tab ascuns): neschimbat', () => {
    expect(
      decideTabPress({ ...base, focusedName: 'public-profile', originName: null, stackDepth: 3 }),
    ).toBe('switch');
  });

  it('din alt tab VIZIBIL, pe un tab cu detaliu deschis: neschimbat (își păstrează stiva)', () => {
    expect(
      decideTabPress({ ...base, focusedName: 'market', originName: 'market', stackDepth: 2 }),
    ).toBe('switch');
  });
});

describe('nextOrigin', () => {
  it('tab-urile vizibile devin origine, cele ascunse o păstrează', () => {
    expect(nextOrigin(null, 'announcements', HIDDEN)).toBe('announcements');
    expect(nextOrigin('announcements', 'public-profile', HIDDEN)).toBe('announcements');
    expect(nextOrigin('announcements', 'profile', HIDDEN)).toBe('announcements');
    expect(nextOrigin('announcements', 'market', HIDDEN)).toBe('market');
    expect(nextOrigin(null, 'public-profile', HIDDEN)).toBeNull();
  });
});

describe('stackDepth', () => {
  it('numără rutele stivei, 0 fără stivă', () => {
    expect(stackDepth(undefined)).toBe(0);
    expect(stackDepth({})).toBe(0);
    expect(stackDepth({ routes: [1, 2, 3] })).toBe(3);
  });
});

describe('handleTabPress — routerele reale din React Navigation 7', () => {
  const tabNames = ['announcements', 'conversations', 'market', 'profile', 'public-profile'];
  const tabRouter = TabRouter({ backBehavior: 'initialRoute', initialRouteName: 'announcements' });
  const tabOptions = { routeNames: tabNames, routeParamList: {}, routeGetIdList: {} };
  const stackNames = ['index', '[id]', 'channel/[id]'];
  const stackRouter = StackRouter({});
  const stackOptions = { routeNames: stackNames, routeParamList: {}, routeGetIdList: {} };

  type TabState = TabNavigationState<ParamListBase>;
  type NestedStack = StackNavigationState<ParamListBase>;

  function stack(...opened: string[]): NestedStack {
    let state = stackRouter.getInitialState(stackOptions) as NestedStack;
    for (const name of opened) {
      state = stackRouter.getStateForAction(
        state,
        { type: 'NAVIGATE', payload: { name, params: { id: '1' } } },
        stackOptions,
      ) as NestedStack;
    }
    return state;
  }

  function setup(stacks: Record<string, NestedStack>, focused: string) {
    let state = tabRouter.getInitialState(tabOptions) as TabState;
    state = {
      ...state,
      routes: state.routes.map((r) => (stacks[r.name] ? { ...r, state: stacks[r.name] } : r)),
    };
    const focusedState = tabRouter.getStateForAction(
      state,
      { type: 'NAVIGATE', payload: { name: focused } },
      tabOptions,
    ) as TabState;

    const holder = { state: focusedState };
    const navigation: TabNavigationLike = {
      getState: () => holder.state as NavigationState as ReturnType<TabNavigationLike['getState']>,
      navigate: (name, params) => {
        holder.state = tabRouter.getStateForAction(
          holder.state,
          { type: 'NAVIGATE', payload: { name, params } },
          tabOptions,
        ) as TabState;
      },
      dispatch: (action) => {
        holder.state = {
          ...holder.state,
          routes: holder.state.routes.map((r) => {
            const nested = r.state as NestedStack | undefined;
            if (!nested || nested.key !== action.target) return r;
            return {
              ...r,
              state: stackRouter.getStateForAction(nested, { type: 'POP_TO_TOP' }, stackOptions) ?? nested,
            };
          }),
        };
      },
    };
    return { holder, navigation };
  }

  function names(state: TabState, tab: string): string[] {
    const nested = state.routes.find((r) => r.name === tab)?.state as NestedStack | undefined;
    return nested?.routes.map((r) => r.name) ?? [];
  }

  function press(
    navigation: TabNavigationLike,
    tabName: string,
    originName: string | null,
    chatListTarget?: { screen?: string },
  ) {
    const state = navigation.getState();
    const event = {
      target: state.routes.find((r) => r.name === tabName)?.key,
      preventDefault: vi.fn(),
    };
    const focusedBefore = state.routes[state.index].name;
    const action = handleTabPress({ navigation, event, tabName, hiddenNames: HIDDEN, originName, chatListTarget });
    if (focusedBefore !== tabName && event.preventDefault.mock.calls.length === 0) navigation.navigate(tabName);
    return { action, event };
  }

  it('din profilul public deschis din Anunțuri, tap pe Anunțuri duce la listă (stiva se golește)', () => {
    const { holder, navigation } = setup({ announcements: stack('[id]') }, 'public-profile');

    const { action, event } = press(navigation, 'announcements', 'announcements');

    expect(action).toBe('reset-to-root');
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(names(holder.state, 'announcements')).toEqual(['index']);
    expect(holder.state.routes[holder.state.index].name).toBe('announcements');
  });

  it('după resetare, plecarea pe alt tab și revenirea nu mai resetează nimic', () => {
    const { holder, navigation } = setup({ announcements: stack('[id]') }, 'public-profile');
    press(navigation, 'announcements', 'announcements');

    const toMarket = press(navigation, 'market', 'announcements');
    expect(toMarket.action).toBe('switch');
    expect(toMarket.event.preventDefault).not.toHaveBeenCalled();

    const back = press(navigation, 'announcements', 'market');
    expect(back.action).toBe('switch');
    expect(back.event.preventDefault).not.toHaveBeenCalled();
    expect(names(holder.state, 'announcements')).toEqual(['index']);
  });

  it('tap pe ALT tab din profilul public: stiva Anunțurilor rămâne neatinsă', () => {
    const { holder, navigation } = setup(
      { announcements: stack('[id]'), market: stack('[id]') },
      'public-profile',
    );

    const { action, event } = press(navigation, 'market', 'announcements');

    expect(action).toBe('switch');
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(names(holder.state, 'announcements')).toEqual(['index', '[id]']);
    expect(names(holder.state, 'market')).toEqual(['index', '[id]']);
  });

  it('tap pe tab-ul focalizat, cu detaliu deschis: nu blochează, lasă popToTop-ul stivei native', () => {
    const { navigation } = setup({ announcements: stack('[id]') }, 'announcements');

    const { action, event } = press(navigation, 'announcements', 'announcements');

    expect(action).toBe('pop-to-top');
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('tap pe tab-ul focalizat, la rădăcină: nu blochează, ca useScrollToTop să poată derula', () => {
    const { navigation } = setup({ announcements: stack() }, 'announcements');

    const { action, event } = press(navigation, 'announcements', 'announcements');

    expect(action).toBe('scroll-to-top');
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  describe('tab-ul Chat (chatListTarget)', () => {
    it('din alt tab, cu un canal deschis în Chat: preventDefault și navigare cu ținta listei (pop), ca în PR #21', () => {
      const { holder, navigation } = setup({ conversations: stack('channel/[id]') }, 'market');
      const navigate = vi.spyOn(navigation, 'navigate');

      const { event } = press(navigation, 'conversations', 'market', CONVERSATIONS_LIST_TARGET);

      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('conversations', CONVERSATIONS_LIST_TARGET);
      expect(holder.state.routes[holder.state.index].name).toBe('conversations');
    });

    it('din profilul public deschis din Chat: tot lista de conversații', () => {
      const { holder, navigation } = setup({ conversations: stack('[id]') }, 'public-profile');

      const { event } = press(navigation, 'conversations', 'conversations', CONVERSATIONS_LIST_TARGET);

      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(holder.state.routes[holder.state.index].name).toBe('conversations');
    });

    it('focalizat în Chat cu o conversație deschisă: reset la listă (preventDefault + navigate)', () => {
      const { navigation } = setup({ conversations: stack('[id]') }, 'conversations');
      const navigate = vi.spyOn(navigation, 'navigate');

      const { event } = press(navigation, 'conversations', 'conversations', CONVERSATIONS_LIST_TARGET);

      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('conversations', CONVERSATIONS_LIST_TARGET);
    });

    it('focalizat în Chat la lista de conversații: fără preventDefault și fără navigate (derulare sus)', () => {
      const { navigation } = setup({ conversations: stack() }, 'conversations');
      const navigate = vi.spyOn(navigation, 'navigate');

      const { action, event } = press(navigation, 'conversations', 'conversations', CONVERSATIONS_LIST_TARGET);

      expect(action).toBe('scroll-to-top');
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('focalizat în Chat cu o stivă doar cu o conversație (pornire din notificare): navigare la listă', () => {
      const opened = stack('[id]');
      const onlyChat: NestedStack = { ...opened, index: 0, routes: [opened.routes[1]] };
      const { navigation } = setup({ conversations: onlyChat }, 'conversations');
      const navigate = vi.spyOn(navigation, 'navigate');

      const { event } = press(navigation, 'conversations', 'conversations', CONVERSATIONS_LIST_TARGET);

      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('conversations', CONVERSATIONS_LIST_TARGET);
    });

    it('focalizat în Chat cu stiva încă nepublicată, dar cu un canal cerut prin params: navigare la listă', () => {
      const { holder, navigation } = setup({}, 'conversations');
      holder.state = {
        ...holder.state,
        routes: holder.state.routes.map((r) =>
          r.name === 'conversations'
            ? { ...r, params: { screen: 'channel/[id]', params: { id: 'global' } } }
            : r,
        ),
      };
      const navigate = vi.spyOn(navigation, 'navigate');

      const { event } = press(navigation, 'conversations', 'conversations', CONVERSATIONS_LIST_TARGET);

      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('conversations', CONVERSATIONS_LIST_TARGET);
    });
  });
});
