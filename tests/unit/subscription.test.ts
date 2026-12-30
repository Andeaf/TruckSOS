import { beforeEach, describe, expect, it, vi } from 'vitest';

import de from '@/i18n/locales/de.json';
import en from '@/i18n/locales/en.json';
import ro from '@/i18n/locales/ro.json';
import {
  conversationOpenWhenLocked,
  describeSubscription,
  fetchSubscriptionStatus,
  hasLiveSubscription,
  msUntilRecheck,
  parseSubscriptionStatus,
  subscriptionBanner,
  type SubscriptionStatus,
} from '@/lib/subscription';

const { maybeSingle, rpc } = vi.hoisted(() => {
  const single = vi.fn();
  return { maybeSingle: single, rpc: vi.fn(() => ({ maybeSingle: single })) };
});
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

const NOW = Date.parse('2027-02-01T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (ms: number) => new Date(NOW + ms).toISOString();

const ROW = {
  enforced: true,
  locked: false,
  trial_ends_at: at(10 * DAY),
  subscription_expires_at: null,
  will_renew: null,
  store: null,
};
const STATUS: SubscriptionStatus = {
  locked: false,
  trialEndsAt: null,
  subscriptionExpiresAt: null,
  willRenew: null,
  store: null,
};

beforeEach(() => {
  rpc.mockClear();
  maybeSingle.mockReset();
});

describe('parseSubscriptionStatus', () => {
  it('reguli oprite sau fără rând: nimic nu se schimbă în aplicație', () => {
    expect(parseSubscriptionStatus(null)).toBeNull();
    expect(parseSubscriptionStatus([ROW])).toBeNull();
    expect(parseSubscriptionStatus({ ...ROW, enforced: false, locked: true })).toBeNull();
    expect(parseSubscriptionStatus({ ...ROW, enforced: 'true' })).toBeNull();
  });

  it('citește rândul serverului și ignoră valorile necunoscute', () => {
    expect(parseSubscriptionStatus({ ...ROW, locked: true, store: 'app_store' })).toEqual({
      ...STATUS,
      locked: true,
      trialEndsAt: ROW.trial_ends_at,
      store: 'app_store',
    });
    expect(parseSubscriptionStatus({ ...ROW, store: 'x', trial_ends_at: 'x' })).toEqual(STATUS);
  });
});

describe('fetchSubscriptionStatus', () => {
  it('cere un singur rând din my_subscription_status', async () => {
    maybeSingle.mockResolvedValue({ data: { ...ROW, locked: true }, error: null });
    const result = await fetchSubscriptionStatus();
    expect(rpc).toHaveBeenCalledWith('my_subscription_status');
    expect(maybeSingle).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ ok: true, status: { locked: true } });
  });

  it.each(['PGRST202', '42883'])('server fără funcție (%s): fără restricții', async (code) => {
    maybeSingle.mockResolvedValue({ data: null, error: { code, message: 'x' } });
    expect(await fetchSubscriptionStatus()).toEqual({ ok: true, status: null });
  });

  it('niciun rând (șofer, admin): fără restricții', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await fetchSubscriptionStatus()).toEqual({ ok: true, status: null });
  });

  it('eroare sau rețea căzută: rezultat necunoscut, nu blocaj', async () => {
    maybeSingle.mockResolvedValueOnce({ data: null, error: { code: '57014', message: 'x' } });
    expect(await fetchSubscriptionStatus()).toEqual({ ok: false });
    maybeSingle.mockRejectedValueOnce(new TypeError('Network request failed'));
    expect(await fetchSubscriptionStatus()).toEqual({ ok: false });
  });

  it('serverul nu răspunde: renunță după 8 secunde', async () => {
    vi.useFakeTimers();
    try {
      maybeSingle.mockReturnValue(new Promise(() => {}));
      const pending = fetchSubscriptionStatus();
      await vi.advanceTimersByTimeAsync(8000);
      expect(await pending).toEqual({ ok: false });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('describeSubscription', () => {
  it('fără stare: nimic de afișat', () => {
    expect(describeSubscription(null, NOW)).toBeNull();
  });

  it('blocajul vine doar de la server, nu din ceasul telefonului', () => {
    const expired = { ...STATUS, trialEndsAt: at(-3 * DAY) };
    expect(describeSubscription(expired, NOW)).toMatchObject({ kind: 'trial', daysLeft: 1 });
    expect(describeSubscription({ ...expired, locked: true }, NOW)).toEqual({ kind: 'visitor' });
  });

  it('zilele rămase se rotunjesc în sus', () => {
    const left = (ms: number) =>
      describeSubscription({ ...STATUS, trialEndsAt: at(ms) }, NOW);
    expect(left(30 * DAY)).toMatchObject({ daysLeft: 30 });
    expect(left(6 * DAY + 1)).toMatchObject({ daysLeft: 7 });
    expect(left(1000)).toMatchObject({ daysLeft: 1 });
  });

  it('abonamentul plătit are prioritate față de perioada gratuită', () => {
    const paid = {
      ...STATUS,
      trialEndsAt: at(DAY),
      subscriptionExpiresAt: at(20 * DAY),
      willRenew: true,
    };
    expect(describeSubscription(paid, NOW)).toMatchObject({ kind: 'renewing' });
    expect(describeSubscription({ ...paid, willRenew: false }, NOW)).toMatchObject({ kind: 'ending' });
    expect(hasLiveSubscription(paid, NOW)).toBe(true);
    expect(hasLiveSubscription(paid, NOW + 21 * DAY)).toBe(false);
  });

  it('acces fără date de afișat', () => {
    expect(describeSubscription(STATUS, NOW)).toEqual({ kind: 'active' });
  });
});

describe('subscriptionBanner', () => {
  it('apare pentru vizitator și în ultimele 7 zile gratuite', () => {
    const trial = (daysLeft: number) => ({ kind: 'trial' as const, daysLeft, endsAt: at(0) });
    expect(subscriptionBanner({ kind: 'visitor' })).toEqual({ kind: 'visitor' });
    expect(subscriptionBanner(trial(7))).not.toBeNull();
    expect(subscriptionBanner(trial(8))).toBeNull();
    expect(subscriptionBanner({ kind: 'active' })).toBeNull();
    expect(subscriptionBanner(null)).toBeNull();
  });
});

describe('msUntilRecheck', () => {
  it('programează doar expirări din următoarele 24 de ore', () => {
    expect(msUntilRecheck({ ...STATUS, trialEndsAt: at(30 * DAY) }, NOW)).toBeNull();
    expect(msUntilRecheck({ ...STATUS, trialEndsAt: at(5000) }, NOW)).toBe(6000);
    expect(msUntilRecheck({ ...STATUS, trialEndsAt: at(-5000) }, NOW)).toBeNull();
    expect(msUntilRecheck({ ...STATUS, locked: true, trialEndsAt: at(5000) }, NOW)).toBeNull();
    expect(msUntilRecheck(null, NOW)).toBeNull();
  });
});

describe('conversationOpenWhenLocked', () => {
  it('rămân deschise lucrarea acceptată și conversația cu echipa', () => {
    expect(conversationOpenWhenLocked('accepted', 'driver')).toBe(true);
    expect(conversationOpenWhenLocked(null, 'admin')).toBe(true);
    expect(conversationOpenWhenLocked('resolved', 'driver')).toBe(false);
    expect(conversationOpenWhenLocked('open', 'mechanic')).toBe(false);
    expect(conversationOpenWhenLocked(null, undefined)).toBe(false);
  });
});

describe('texte', () => {
  const keys = (value: unknown, prefix = ''): string[] =>
    value && typeof value === 'object'
      ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}${k}.`))
      : [prefix.slice(0, -1).replace(/_few$/, '_other')];

  it('aceleași chei în română, engleză și germană', () => {
    const base = [...new Set(keys(ro.subscription))].sort();
    expect([...new Set(keys(en.subscription))].sort()).toEqual(base);
    expect([...new Set(keys(de.subscription))].sort()).toEqual(base);
  });

  it('fără durată sau preț scrise în text', () => {
    for (const locale of [ro, en, de]) {
      expect(JSON.stringify(locale.subscription)).not.toMatch(/\d|€|RON/);
    }
  });
});
