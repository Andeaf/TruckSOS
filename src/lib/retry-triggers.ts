import { AppState, type AppStateStatus } from 'react-native';

import {
  initialConnectivity,
  recheckDelayMs,
  reduceConnectivity,
  type ConnectivityModel,
  type ConnectivityReason,
  type NetworkLike,
} from '@/lib/online-state';

/**
 * „Acum merită să reîncerci" (15 oct 2026): un singur abonament la AppState +
 * expo-network, distribuit tuturor celor interesați — zeci de poze pe un ecran,
 * fără câte o pereche de listeneri nativi fiecare. Declanșează la:
 *  - revenirea app-ului în prim-plan (fundal/inactiv → activ);
 *  - rețeaua devenită din nou utilizabilă (internet inaccesibil → accesibil) SAU
 *    schimbarea tipului de conexiune cu internet (Wi‑Fi ↔ date): exact momentul în
 *    care încărcările picate pe rețeaua veche au șanse pe cea nouă.
 * Folosit de `RemoteImage` (poze picate) și `useSignedUrls` (semnări picate).
 */

type Listener = () => void;
export type ConnectivityListener = (event: { reason: ConnectivityReason; awayMs: number }) => void;

const retryListeners = new Set<Listener>();
const connectivityListeners = new Set<ConnectivityListener>();
const onlineListeners = new Set<Listener>();

let started = false;
let model: ConnectivityModel = initialConnectivity('active', Date.now());
let recheckTimer: ReturnType<typeof setTimeout> | null = null;
let recheckAttempt = 0;
let appActive = true;
let readNetworkState: (() => Promise<NetworkLike>) | null = null;

function emit(reason: ConnectivityReason, awayMs: number) {
  retryListeners.forEach((listener) => listener());
  connectivityListeners.forEach((listener) => listener({ reason, awayMs }));
}

function clearRecheck() {
  if (recheckTimer) clearTimeout(recheckTimer);
  recheckTimer = null;
}

function scheduleRecheck() {
  clearRecheck();
  if (!readNetworkState || !appActive) return;
  recheckTimer = setTimeout(() => {
    recheckTimer = null;
    recheck();
  }, recheckDelayMs(recheckAttempt));
}

function recheck() {
  if (!readNetworkState) return;
  readNetworkState()
    .then((state) => applyNetwork(state, true))
    .catch(() => {});
}

function applyNetwork(state: NetworkLike, fromRecheck: boolean) {
  const before = model.online;
  const step = reduceConnectivity(model, { kind: 'network', state });
  model = step.model;
  if (model.online !== before) onlineListeners.forEach((listener) => listener());
  if (step.reason) emit(step.reason, 0);
  if (fromRecheck && model.online === false) recheckAttempt += 1;
  else recheckAttempt = 0;
  if (!fromRecheck || model.online === false) scheduleRecheck();
}

function handleAppState(next: AppStateStatus) {
  const step = reduceConnectivity(model, { kind: 'app-state', state: next, now: Date.now() });
  model = step.model;
  appActive = next === 'active';
  if (!appActive) {
    clearRecheck();
    return;
  }
  if (step.reason) emit(step.reason, step.awayMs);
  recheckAttempt = 0;
  scheduleRecheck();
}

function start() {
  if (started) return;
  started = true;
  model = initialConnectivity(AppState.currentState, Date.now());
  appActive = AppState.currentState === 'active';
  AppState.addEventListener('change', handleAppState);
  try {
    // Lazy, ca în network-diagnosis.ts: fără modulul nativ rămâne doar prim-planul.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Network = require('expo-network') as typeof import('expo-network');
    readNetworkState = () => Network.getNetworkStateAsync();
    Network.addNetworkStateListener((state) => applyNetwork(state, false));
    // Reperul inițial, ca PRIMA reconectare de după abonare să conteze ca schimbare
    // (dacă un eveniment ajunge mai repede, el devine reperul).
    Network.getNetworkStateAsync()
      .then((state) => {
        if (model.online === null) applyNetwork(state, false);
      })
      .catch(() => {});
  } catch {
    // Modul indisponibil → doar prim-planul declanșează.
  }
}

/**
 * Declanșare manuală, pentru gesturi explicite ale userului (pull-to-refresh, 7.3):
 * aceiași ascultători ca la prim-plan / rețea revenită, fără alt efect. Necesară
 * fiindcă un refresh nu mai re-semnează URL-urile încă valide (cache global) — fără
 * ea, o poză care și-a epuizat reîncercările nu s-ar mai reîncărca la refresh.
 */
export function notifyRetryTriggers(): void {
  retryListeners.forEach((listener) => listener());
}

/** Abonare; întoarce dezabonarea. */
export function subscribeRetryTriggers(listener: Listener): () => void {
  start();
  retryListeners.add(listener);
  return () => {
    retryListeners.delete(listener);
  };
}

export function subscribeConnectivity(listener: ConnectivityListener): () => void {
  start();
  connectivityListeners.add(listener);
  return () => {
    connectivityListeners.delete(listener);
  };
}

export function getOnlineState(): boolean | null {
  return model.online;
}

export function subscribeOnlineState(listener: Listener): () => void {
  start();
  onlineListeners.add(listener);
  return () => {
    onlineListeners.delete(listener);
  };
}
