import { describe, expect, it, vi } from 'vitest';

import { guestAnnouncementToAnnouncement, toNumberOrNull } from '@/lib/guest-announcement';
import type { GuestAnnouncement } from '@/types/database';

// `t` întoarce cheia: testul verifică CE cheie i18n alege conversia.
vi.mock('@/i18n', async () => (await import('./mocks/i18n')).i18nModule);

const base: GuestAnnouncement = {
  id: 'a1',
  driver_id: 'd1',
  description: 'Pana de motor',
  location: null,
  status: 'open',
  created_at: '2026-12-05T10:00:00Z',
  truck_make: 'Volvo',
  truck_model: 'FH16',
  truck_year: 2019,
  lat_approx: 44.43,
  lng_approx: 26.1,
};

describe('guestAnnouncementToAnnouncement', () => {
  it('location NULL (serverul de după 20261205000100) → textul „Zonă aproximativă (~1 km)”', () => {
    expect(guestAnnouncementToAnnouncement(base).location).toBe('guest.approxArea');
  });

  it('location goală sau doar spații → același text de rezervă', () => {
    expect(guestAnnouncementToAnnouncement({ ...base, location: '' }).location).toBe('guest.approxArea');
    expect(guestAnnouncementToAnnouncement({ ...base, location: '   ' }).location).toBe('guest.approxArea');
  });

  it('location prezentă (server fără migrare) → rămâne cum e', () => {
    expect(guestAnnouncementToAnnouncement({ ...base, location: 'DN1 km 42' }).location).toBe('DN1 km 42');
  });

  it('coordonatele aproximative iau locul celor exacte; ce nu vede oaspetele rămâne gol', () => {
    const a = guestAnnouncementToAnnouncement({ ...base, lat_approx: '44.43' as unknown as number, lng_approx: null });
    expect(a.latitude).toBe(44.43);
    expect(a.longitude).toBeNull();
    expect(a.plate_number).toBeNull();
    expect(a.chassis_number).toBeNull();
    expect(a.mechanic_id).toBeNull();
    expect(a.updated_at).toBe(base.created_at);
    expect(a.description).toBe('Pana de motor');
  });
});

describe('toNumberOrNull', () => {
  it('număr, string numeric, null, text nenumeric', () => {
    expect(toNumberOrNull(26.1)).toBe(26.1);
    expect(toNumberOrNull('26.10')).toBe(26.1);
    expect(toNumberOrNull(null)).toBeNull();
    expect(toNumberOrNull(undefined)).toBeNull();
    expect(toNumberOrNull('abc')).toBeNull();
  });
});
