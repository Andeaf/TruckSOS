import { describe, expect, it, vi } from 'vitest';

import {
  guestAnnouncementToAnnouncement,
  toNumberOrNull,
  visitorRowToAnnouncement,
} from '@/lib/guest-announcement';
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
  it('location NULL + coordonate aproximative → textul „Zonă aproximativă (~1 km)”', () => {
    expect(guestAnnouncementToAnnouncement(base).location).toBe('guest.approxArea');
  });

  it('location goală sau doar spații + coordonate → același text de rezervă', () => {
    expect(guestAnnouncementToAnnouncement({ ...base, location: '' }).location).toBe('guest.approxArea');
    expect(guestAnnouncementToAnnouncement({ ...base, location: '   ' }).location).toBe('guest.approxArea');
  });

  it('location prezentă (server fără migrare) → rămâne cum e', () => {
    expect(guestAnnouncementToAnnouncement({ ...base, location: 'DN1 km 42' }).location).toBe('DN1 km 42');
  });

  it('fără coordonate (ambele null) → location goală, fără text despre zonă', () => {
    const a = guestAnnouncementToAnnouncement({ ...base, lat_approx: null, lng_approx: null });
    expect(a.location).toBe('');
    expect(a.latitude).toBeNull();
    expect(a.longitude).toBeNull();
  });

  it('doar una dintre coordonate lipsește → tratat ca fără coordonate', () => {
    expect(guestAnnouncementToAnnouncement({ ...base, lat_approx: null }).location).toBe('');
    expect(guestAnnouncementToAnnouncement({ ...base, lng_approx: null }).location).toBe('');
  });

  it('coordonate ca string numeric → numere, iar textul de zonă rămâne', () => {
    const a = guestAnnouncementToAnnouncement({
      ...base,
      lat_approx: '44.43' as unknown as number,
      lng_approx: '26.10' as unknown as number,
    });
    expect(a.latitude).toBe(44.43);
    expect(a.longitude).toBe(26.1);
    expect(a.location).toBe('guest.approxArea');
  });

  it('coordonate string goale sau nenumerice → fără coordonate, fără text', () => {
    const a = guestAnnouncementToAnnouncement({
      ...base,
      lat_approx: '' as unknown as number,
      lng_approx: 'abc' as unknown as number,
    });
    expect(a.latitude).toBeNull();
    expect(a.longitude).toBeNull();
    expect(a.location).toBe('');
  });

  it('fără coordonate dar cu location de la server → location rămâne cum e', () => {
    const a = guestAnnouncementToAnnouncement({ ...base, location: 'DN1 km 42', lat_approx: null, lng_approx: null });
    expect(a.location).toBe('DN1 km 42');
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
    expect(toNumberOrNull('')).toBeNull();
    expect(toNumberOrNull('  ')).toBeNull();
  });
});

describe('visitorRowToAnnouncement', () => {
  it('rândul pentru mecanicul fără abonament: zonă aproximativă, fără șofer, distanța ca număr', () => {
    const row = visitorRowToAnnouncement({
      ...base,
      lat_approx: '44.43' as unknown as number,
      distance_km: '12.5',
    });
    expect(row).toMatchObject({
      latitude: 44.43,
      longitude: 26.1,
      location: 'guest.approxArea',
      driver: null,
      distance_km: 12.5,
      plate_number: null,
    });
    expect(visitorRowToAnnouncement({ ...base, distance_km: null }).distance_km).toBeNull();
  });
});
