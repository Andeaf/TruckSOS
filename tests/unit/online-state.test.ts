import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  FOREGROUND_DELAY_MS,
  FOREGROUND_MIN_AWAY_MS,
  FOREGROUND_MIN_GAP_MS,
  RECONNECT_DELAY_MS,
  createReconnectGate,
  initialConnectivity,
  readReachable,
  recheckDelayMs,
  reduceConnectivity,
  shouldRefreshOn,
  type ConnectivityEvent,
  type ConnectivityModel,
  type NetworkLike,
} from '@/lib/online-state';

const WIFI: NetworkLike = { type: 'WIFI', isConnected: true, isInternetReachable: true };
const CELL: NetworkLike = { type: 'CELLULAR', isConnected: true, isInternetReachable: true };
const NONE: NetworkLike = { type: 'NONE', isConnected: false, isInternetReachable: false };

function run(start: ConnectivityModel, events: ConnectivityEvent[]) {
  let model = start;
  const reasons: (string | null)[] = [];
  for (const event of events) {
    const step = reduceConnectivity(model, event);
    model = step.model;
    reasons.push(step.reason);
  }
  return { model, reasons };
}

const net = (state: NetworkLike): ConnectivityEvent => ({ kind: 'network', state });
const app = (state: string, now: number): ConnectivityEvent => ({ kind: 'app-state', state, now });

describe('readReachable', () => {
  it('preferă isInternetReachable, apoi isConnected, apoi presupune online', () => {
    expect(readReachable({ isInternetReachable: false, isConnected: true })).toBe(false);
    expect(readReachable({ isConnected: false })).toBe(false);
    expect(readReachable({ isInternetReachable: true, isConnected: false })).toBe(true);
    expect(readReachable({})).toBe(true);
  });
});

describe('reduceConnectivity — rețea', () => {
  it('prima citire e doar reperul, fără declanșare', () => {
    const { model, reasons } = run(initialConnectivity('active', 0), [net(WIFI)]);
    expect(reasons).toEqual([null]);
    expect(model.online).toBe(true);
  });

  it('prima citire offline nu declanșează, iar revenirea de după da', () => {
    const { reasons } = run(initialConnectivity('active', 0), [net(NONE), net(WIFI)]);
    expect(reasons).toEqual([null, 'reconnected']);
  });

  it('offline → online declanșează o singură dată', () => {
    const { reasons } = run(initialConnectivity('active', 0), [net(WIFI), net(NONE), net(WIFI), net(WIFI)]);
    expect(reasons).toEqual([null, null, 'reconnected', null]);
  });

  it('căderea rețelei nu declanșează nimic', () => {
    const { reasons, model } = run(initialConnectivity('active', 0), [net(WIFI), net(NONE)]);
    expect(reasons).toEqual([null, null]);
    expect(model.online).toBe(false);
  });

  it('schimbarea tipului cu internet declanșează network-changed, nu și trecerea la offline', () => {
    const { reasons } = run(initialConnectivity('active', 0), [net(WIFI), net(CELL), net(NONE), net(CELL)]);
    expect(reasons).toEqual([null, 'network-changed', null, 'reconnected']);
  });

  it('revenirea pe alt tip de rețea e tot reconnected, nu network-changed', () => {
    const { reasons } = run(initialConnectivity('active', 0), [net(WIFI), net(NONE), net(CELL)]);
    expect(reasons[2]).toBe('reconnected');
  });

  it('fără informație (web, modul lipsă) rămâne online și nu declanșează', () => {
    const { reasons, model } = run(initialConnectivity('active', 0), [net({}), net({})]);
    expect(reasons).toEqual([null, null]);
    expect(model.online).toBe(true);
  });
});

describe('reduceConnectivity — prim-plan', () => {
  it('fundal → activ declanșează foreground, cu durata absenței', () => {
    const step = run(initialConnectivity('active', 0), [app('background', 1000)]);
    const back = reduceConnectivity(step.model, app('active', 31000));
    expect(back.reason).toBe('foreground');
    expect(back.awayMs).toBe(30000);
    expect(back.model.awaySince).toBeNull();
  });

  it('inactive → background → active numără de la prima plecare', () => {
    const away = run(initialConnectivity('active', 0), [app('inactive', 1000), app('background', 5000)]);
    expect(away.model.awaySince).toBe(1000);
    expect(reduceConnectivity(away.model, app('active', 9000)).awayMs).toBe(8000);
  });

  it('activ → activ nu declanșează', () => {
    const { reasons } = run(initialConnectivity('active', 0), [app('active', 100), app('active', 200)]);
    expect(reasons).toEqual([null, null]);
  });

  it('pornirea din fundal: prima trecere în activ e foreground', () => {
    const { reasons } = run(initialConnectivity('background', 500), [app('active', 2500)]);
    expect(reasons).toEqual(['foreground']);
  });

  it('prim-planul nu strică starea rețelei', () => {
    const { model } = run(initialConnectivity('active', 0), [net(NONE), app('background', 10), app('active', 20)]);
    expect(model.online).toBe(false);
  });
});

describe('shouldRefreshOn', () => {
  it('rețeaua revenită reîncarcă mereu', () => {
    expect(shouldRefreshOn('reconnected', true)).toBe(true);
    expect(shouldRefreshOn('reconnected', null)).toBe(true);
  });

  it('prim-planul reîncarcă doar dacă nu e offline', () => {
    expect(shouldRefreshOn('foreground', true)).toBe(true);
    expect(shouldRefreshOn('foreground', null)).toBe(true);
    expect(shouldRefreshOn('foreground', false)).toBe(false);
  });

  it('schimbarea tipului de rețea nu reîncarcă datele', () => {
    expect(shouldRefreshOn('network-changed', true)).toBe(false);
  });
});

describe('recheckDelayMs', () => {
  it('1 s, apoi 3 s, apoi din 5 în 5 s', () => {
    expect([0, 1, 2, 3, 10].map(recheckDelayMs)).toEqual([1000, 3000, 5000, 5000, 5000]);
  });
});

describe('createReconnectGate', () => {
  let online: boolean | null;
  let runs: number;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-16T10:00:00Z'));
    online = true;
    runs = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function makeGate() {
    return createReconnectGate({ isOnline: () => online, run: () => void (runs += 1) });
  }

  it('amână reîncărcarea după revenirea rețelei', () => {
    const gate = makeGate();
    gate.trigger('reconnected');
    vi.advanceTimersByTime(RECONNECT_DELAY_MS - 1);
    expect(runs).toBe(0);
    vi.advanceTimersByTime(1);
    expect(runs).toBe(1);
  });

  it('rafala de reconectări dă o singură rulare, la ultima', () => {
    const gate = makeGate();
    gate.trigger('reconnected');
    vi.advanceTimersByTime(1000);
    gate.trigger('reconnected');
    vi.advanceTimersByTime(1000);
    expect(runs).toBe(0);
    vi.advanceTimersByTime(RECONNECT_DELAY_MS);
    expect(runs).toBe(1);
  });

  it('nu rulează dacă între timp rețeaua a căzut la loc', () => {
    const gate = makeGate();
    gate.trigger('reconnected');
    online = false;
    vi.advanceTimersByTime(RECONNECT_DELAY_MS);
    expect(runs).toBe(0);
  });

  it('rulează cu starea necunoscută (null)', () => {
    online = null;
    const gate = makeGate();
    gate.trigger('reconnected');
    vi.advanceTimersByTime(RECONNECT_DELAY_MS);
    expect(runs).toBe(1);
  });

  it('prim-planul cât e offline nu programează nimic', () => {
    online = false;
    const gate = makeGate();
    gate.trigger('foreground', FOREGROUND_MIN_AWAY_MS);
    vi.advanceTimersByTime(60000);
    expect(runs).toBe(0);
  });

  it('o absență scurtă (dialog de permisiune, Control Center) nu reîncarcă', () => {
    const gate = makeGate();
    gate.trigger('foreground', FOREGROUND_MIN_AWAY_MS - 1);
    vi.advanceTimersByTime(60000);
    expect(runs).toBe(0);
  });

  it('prim-planul după o absență lungă reîncarcă după o amânare scurtă', () => {
    const gate = makeGate();
    gate.trigger('foreground', FOREGROUND_MIN_AWAY_MS);
    vi.advanceTimersByTime(FOREGROUND_DELAY_MS);
    expect(runs).toBe(1);
  });

  it('prim-planul repetat în rafală respectă pauza minimă dintre rulări', () => {
    const gate = makeGate();
    gate.trigger('foreground', 60000);
    vi.advanceTimersByTime(FOREGROUND_DELAY_MS);
    gate.trigger('foreground', 60000);
    vi.advanceTimersByTime(FOREGROUND_MIN_GAP_MS - FOREGROUND_DELAY_MS - 1);
    expect(runs).toBe(1);
    vi.advanceTimersByTime(FOREGROUND_DELAY_MS + 1);
    gate.trigger('foreground', 60000);
    vi.advanceTimersByTime(FOREGROUND_DELAY_MS);
    expect(runs).toBe(2);
  });

  it('rețeaua revenită nu e blocată de pauza minimă a prim-planului', () => {
    const gate = makeGate();
    gate.trigger('foreground', 60000);
    vi.advanceTimersByTime(FOREGROUND_DELAY_MS);
    gate.trigger('reconnected');
    vi.advanceTimersByTime(RECONNECT_DELAY_MS);
    expect(runs).toBe(2);
  });

  it('prim-planul nu scurtează o reîncărcare deja programată după reconectare', () => {
    const gate = makeGate();
    gate.trigger('reconnected');
    gate.trigger('foreground', 60000);
    vi.advanceTimersByTime(FOREGROUND_DELAY_MS);
    expect(runs).toBe(0);
    vi.advanceTimersByTime(RECONNECT_DELAY_MS);
    expect(runs).toBe(1);
  });

  it('schimbarea tipului de rețea e ignorată', () => {
    const gate = makeGate();
    gate.trigger('network-changed');
    vi.advanceTimersByTime(60000);
    expect(runs).toBe(0);
  });

  it('cancel() anulează rularea programată', () => {
    const gate = makeGate();
    gate.trigger('reconnected');
    gate.cancel();
    vi.advanceTimersByTime(60000);
    expect(runs).toBe(0);
  });
});
