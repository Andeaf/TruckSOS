import { StackRouter, type StackNavigationState, type ParamListBase } from '@react-navigation/routers';
import { describe, expect, it, vi } from 'vitest';

import { CONVERSATIONS_LIST_TARGET, subscribeCancelOnBack, type BackSources } from '@/lib/cancel-on-back';

/**
 * BackHandler-ul de pe Android, ca în react-native/Libraries/Utilities/BackHandler.android.js:
 * abonații sunt chemați de la ULTIMUL spre primul, până când unul întoarce `true`.
 */
function fakeBackHandler() {
  const subs: (() => boolean)[] = [];
  return {
    add(handler: () => boolean) {
      subs.push(handler);
      return () => {
        const i = subs.indexOf(handler);
        if (i !== -1) subs.splice(i, 1);
      };
    },
    /** Apăsarea butonului; `true` = consumat de un abonat, `false` = ajunge la sistem. */
    press(): boolean {
      for (let i = subs.length - 1; i >= 0; i--) {
        if (subs[i]()) return true;
      }
      return false;
    },
    get count() {
      return subs.length;
    },
  };
}

function fakeKeys() {
  const listeners = new Set<(key: string) => void>();
  return {
    add(handler: (key: string) => void) {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
    press(key: string) {
      for (const l of listeners) l(key);
    },
    get count() {
      return listeners.size;
    },
  };
}

describe('subscribeCancelOnBack', () => {
  it('Android: primul Back anulează selecția și e consumat; după dezabonare Back-ul trece mai departe', () => {
    const back = fakeBackHandler();
    const navigation = vi.fn(() => true);
    back.add(navigation); // navigarea (NavigationContainer) se abonează prima, la pornire
    const onCancel = vi.fn();
    const unsubscribe = subscribeCancelOnBack({ hardwareBack: back.add }, onCancel);

    expect(back.press()).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(navigation).not.toHaveBeenCalled();

    // Ecranul iese din selecție → efectul se curăță → al doilea Back navighează normal.
    unsubscribe();
    expect(back.count).toBe(1);
    expect(back.press()).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(navigation).toHaveBeenCalledTimes(1);
  });

  it('Android: are prioritate față de useExitConfirm, abonat mai devreme (tab-ul Anunțuri)', () => {
    const back = fakeBackHandler();
    const exitConfirm = vi.fn(() => true); // ar deschide „Închizi aplicația?”
    back.add(exitConfirm);
    const onCancel = vi.fn();
    subscribeCancelOnBack({ hardwareBack: back.add }, onCancel);

    back.press();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(exitConfirm).not.toHaveBeenCalled();
  });

  it('web: Escape anulează selecția, celelalte taste nu', () => {
    const keys = fakeKeys();
    const onCancel = vi.fn();
    const unsubscribe = subscribeCancelOnBack({ keyDown: keys.add }, onCancel);

    keys.press('Enter');
    keys.press('a');
    expect(onCancel).not.toHaveBeenCalled();
    keys.press('Escape');
    expect(onCancel).toHaveBeenCalledTimes(1);

    unsubscribe();
    expect(keys.count).toBe(0);
    keys.press('Escape');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('iOS: nicio sursă de Back → nimic de abonat (selecția se anulează la ieșirea din ecran)', () => {
    const sources: BackSources = {};
    const onCancel = vi.fn();
    const unsubscribe = subscribeCancelOnBack(sources, onCancel);
    expect(() => unsubscribe()).not.toThrow();
    expect(onCancel).not.toHaveBeenCalled();
  });
});

describe('tap pe tab-ul Chat (CONVERSATIONS_LIST_TARGET) — routerul real din React Navigation 7', () => {
  const routeNames = ['index', '[id]', 'channel/[id]'];
  const router = StackRouter({});
  const options = { routeNames, routeParamList: {}, routeGetIdList: {} };

  /** Stiva tab-ului `conversations` după ce ai deschis canalul global din listă. */
  function stackWithChannelOpen(): StackNavigationState<ParamListBase> {
    const initial = router.getInitialState(options);
    const pushed = router.getStateForAction(
      initial,
      { type: 'NAVIGATE', payload: { name: 'channel/[id]', params: { id: 'global' } } },
      options,
    );
    if (!pushed || pushed.type !== 'stack') throw new Error('stiva nu s-a construit');
    return pushed as StackNavigationState<ParamListBase>;
  }

  /** Ce face React Navigation cu `{ screen, pop }` din params (useNavigationBuilder): NAVIGATE în stiva copil. */
  function tabPress(state: StackNavigationState<ParamListBase>, target: { screen: string; pop?: boolean }) {
    return router.getStateForAction(
      state,
      { type: 'NAVIGATE', payload: { name: target.screen, pop: target.pop } },
      options,
    );
  }

  it('bug-ul (1.0.8): fără pop, lista nouă e pusă PESTE canal, deci Back-ul din listă ducea în canal', () => {
    const after = tabPress(stackWithChannelOpen(), { screen: 'index' });
    expect(after?.routes.map((r) => r.name)).toEqual(['index', 'channel/[id]', 'index']);
  });

  it('reparat: cu pop, stiva revine la lista de la bază; Back-ul din listă nu mai are unde urca în stivă', () => {
    const after = tabPress(stackWithChannelOpen(), CONVERSATIONS_LIST_TARGET);
    expect(after?.routes.map((r) => r.name)).toEqual(['index']);
    expect(after?.index).toBe(0);
  });

  it('reparat: același lucru dintr-o conversație directă deschisă', () => {
    const initial = router.getInitialState(options);
    const inChat = router.getStateForAction(
      initial,
      { type: 'NAVIGATE', payload: { name: '[id]', params: { id: 'c1' } } },
      options,
    ) as StackNavigationState<ParamListBase>;
    const after = tabPress(inChat, CONVERSATIONS_LIST_TARGET);
    expect(after?.routes.map((r) => r.name)).toEqual(['index']);
  });
});
