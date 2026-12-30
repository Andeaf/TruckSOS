import i18n from '@/i18n';
import type { Announcement, GuestAnnouncement } from '@/types/database';

/** `numeric` din PostgREST poate veni ca string — îl normalizăm la număr (sau null). */
export function toNumberOrNull(value: unknown): number | null {
  if (value == null || (typeof value === 'string' && !value.trim())) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Anunțul de oaspete pe forma `Announcement` folosită de carduri și de hartă: coordonatele
 * APROXIMATIVE (~1 km) iau locul celor exacte, câmpurile pe care oaspetele nu le vede rămân goale.
 * Locația scrisă de șofer nu ajunge la oaspeți (migrarea 20261205000100: `location` e NULL în
 * `guest_announcements`); în locul ei cardul și harta arată „Zonă aproximativă (~1 km)” doar când
 * anunțul are ambele coordonate aproximative. Fără coordonate, `location` rămâne gol.
 */
export function guestAnnouncementToAnnouncement(g: GuestAnnouncement): Announcement {
  const latitude = toNumberOrNull(g.lat_approx);
  const longitude = toNumberOrNull(g.lng_approx);
  const hasCoords = latitude != null && longitude != null;
  return {
    id: g.id,
    driver_id: g.driver_id,
    description: g.description,
    location: g.location?.trim() ? g.location : hasCoords ? i18n.t('guest.approxArea') : '',
    status: g.status,
    mechanic_id: null,
    truck_make: g.truck_make,
    truck_model: g.truck_model,
    truck_year: g.truck_year,
    plate_number: null,
    chassis_number: null,
    latitude,
    longitude,
    hidden_from_history: false,
    source_lang: null,
    source_lang_detected: false,
    created_at: g.created_at,
    updated_at: g.created_at,
  };
}

export type VisitorAnnouncementRow = GuestAnnouncement & { distance_km: number | string | null };

export function visitorRowToAnnouncement(
  row: VisitorAnnouncementRow,
): Announcement & { driver: null; distance_km: number | null } {
  return {
    ...guestAnnouncementToAnnouncement(row),
    driver: null,
    distance_km: toNumberOrNull(row.distance_km),
  };
}
