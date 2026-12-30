import { supabase } from '@/lib/supabase';

export type SubscriptionStore = 'app_store' | 'play_store';

export type SubscriptionStatus = {
  locked: boolean;
  trialEndsAt: string | null;
  subscriptionExpiresAt: string | null;
  willRenew: boolean | null;
  store: SubscriptionStore | null;
};

export type SubscriptionFetch = { ok: true; status: SubscriptionStatus | null } | { ok: false };

export type SubscriptionView =
  | { kind: 'visitor' }
  | { kind: 'trial'; daysLeft: number; endsAt: string }
  | { kind: 'renewing'; date: string }
  | { kind: 'ending'; date: string }
  | { kind: 'active' };

export type SubscriptionGateReason =
  | 'viewAnnouncement'
  | 'viewListing'
  | 'viewProfile'
  | 'message'
  | 'publish'
  | 'apply'
  | 'marketPublish';

const STATUS_TIMEOUT_MS = 8000;
const DAY_MS = 24 * 60 * 60 * 1000;
const TRIAL_BANNER_DAYS = 7;
const MISSING_FUNCTION_CODES: ReadonlySet<string> = new Set(['PGRST202', '42883']);

function dateOrNull(value: unknown): string | null {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;
}

export function parseSubscriptionStatus(row: unknown): SubscriptionStatus | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const r = row as Record<string, unknown>;
  if (r.enforced !== true) return null;
  return {
    locked: r.locked === true,
    trialEndsAt: dateOrNull(r.trial_ends_at),
    subscriptionExpiresAt: dateOrNull(r.subscription_expires_at),
    willRenew: typeof r.will_renew === 'boolean' ? r.will_renew : null,
    store: r.store === 'app_store' || r.store === 'play_store' ? r.store : null,
  };
}

export async function fetchSubscriptionStatus(): Promise<SubscriptionFetch> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const timeout = new Promise<SubscriptionFetch>((resolve) => {
      timer = setTimeout(() => resolve({ ok: false }), STATUS_TIMEOUT_MS);
    });
    const request = Promise.resolve(
      supabase.rpc('my_subscription_status' as never).maybeSingle(),
    ).then(({ data, error }): SubscriptionFetch => {
      if (error) {
        return error.code && MISSING_FUNCTION_CODES.has(error.code)
          ? { ok: true, status: null }
          : { ok: false };
      }
      return { ok: true, status: parseSubscriptionStatus(data) };
    });
    return await Promise.race([request, timeout]);
  } catch {
    return { ok: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function hasLiveSubscription(status: SubscriptionStatus | null, now: number): boolean {
  return !!status?.subscriptionExpiresAt && Date.parse(status.subscriptionExpiresAt) > now;
}

export function describeSubscription(
  status: SubscriptionStatus | null,
  now: number,
): SubscriptionView | null {
  if (!status) return null;
  if (status.locked) return { kind: 'visitor' };
  if (status.subscriptionExpiresAt && hasLiveSubscription(status, now)) {
    return {
      kind: status.willRenew === false ? 'ending' : 'renewing',
      date: status.subscriptionExpiresAt,
    };
  }
  if (status.trialEndsAt) {
    const daysLeft = Math.ceil((Date.parse(status.trialEndsAt) - now) / DAY_MS);
    if (daysLeft > 0) return { kind: 'trial', daysLeft, endsAt: status.trialEndsAt };
  }
  return { kind: 'active' };
}

export function subscriptionBanner(view: SubscriptionView | null): SubscriptionView | null {
  if (!view) return null;
  if (view.kind === 'visitor') return view;
  return view.kind === 'trial' && view.daysLeft <= TRIAL_BANNER_DAYS ? view : null;
}

export function msUntilRecheck(status: SubscriptionStatus | null, now: number): number | null {
  if (!status || status.locked) return null;
  const upcoming = [status.trialEndsAt, status.subscriptionExpiresAt]
    .filter((d): d is string => d !== null)
    .map((d) => Date.parse(d) - now)
    .filter((ms) => ms > 0 && ms <= DAY_MS);
  return upcoming.length > 0 ? Math.min(...upcoming) + 1000 : null;
}

export function conversationOpenWhenLocked(
  announcementStatus: string | null | undefined,
  otherRole: string | null | undefined,
): boolean {
  return announcementStatus === 'accepted' || otherRole === 'admin';
}
