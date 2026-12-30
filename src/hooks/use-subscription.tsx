import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@/hooks/use-auth';
import { useReconnectRefresh } from '@/hooks/use-reconnect-refresh';
import {
  fetchSubscriptionStatus,
  msUntilRecheck,
  type SubscriptionGateReason,
  type SubscriptionStatus,
} from '@/lib/subscription';

interface SubscriptionContextValue {
  status: SubscriptionStatus | null;
  settled: boolean;
  locked: boolean;
  refresh: () => Promise<void>;
  requireSubscription: (reason: SubscriptionGateReason) => boolean;
  gateReason: SubscriptionGateReason | null;
  closeGate: () => void;
}

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const { session, profile } = useAuth();
  const userId = session?.user.id ?? null;
  const mechanicId = userId && profile?.id === userId && profile.role === 'mechanic' ? userId : null;
  const [result, setResult] = useState<{ userId: string; status: SubscriptionStatus | null } | null>(
    null,
  );
  const [gateReason, setGateReason] = useState<SubscriptionGateReason | null>(null);
  const mechanicIdRef = useRef(mechanicId);
  mechanicIdRef.current = mechanicId;
  const requestRef = useRef(0);

  const load = useCallback(async (): Promise<boolean> => {
    const uid = mechanicIdRef.current;
    if (!uid) return true;
    const request = ++requestRef.current;
    const next = await fetchSubscriptionStatus();
    if (request !== requestRef.current || mechanicIdRef.current !== uid) return true;
    if (next.ok) {
      setResult({ userId: uid, status: next.status });
      return true;
    }
    setResult((prev) => (prev?.userId === uid ? prev : { userId: uid, status: null }));
    return false;
  }, []);

  useEffect(() => {
    if (mechanicId) void load();
  }, [mechanicId, load]);

  useReconnectRefresh(load, { enabled: mechanicId !== null });

  const current = mechanicId !== null && result?.userId === mechanicId ? result : null;
  const status = current?.status ?? null;
  const settled = mechanicId === null || current !== null;
  const locked = status?.locked === true;

  useEffect(() => {
    const delay = msUntilRecheck(status, Date.now());
    if (delay === null) return;
    const timer = setTimeout(() => void load(), delay);
    return () => clearTimeout(timer);
  }, [status, load]);

  const refresh = useCallback(async () => {
    await load();
  }, [load]);

  const requireSubscription = useCallback(
    (reason: SubscriptionGateReason) => {
      if (!locked) return true;
      setGateReason(reason);
      return false;
    },
    [locked],
  );
  const closeGate = useCallback(() => setGateReason(null), []);

  const value = useMemo<SubscriptionContextValue>(
    () => ({
      status,
      settled,
      locked,
      refresh,
      requireSubscription,
      gateReason: locked ? gateReason : null,
      closeGate,
    }),
    [status, settled, locked, refresh, requireSubscription, gateReason, closeGate],
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
}

export function useSubscription(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error('useSubscription trebuie folosit sub SubscriptionProvider');
  return ctx;
}
