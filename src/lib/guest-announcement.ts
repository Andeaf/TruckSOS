import i18n from '@/i18n';
import type { Announcement, GuestAnnouncement } from '@/types/database';

/** `numeric` din PostgREST poate veni ca string — îl normalizăm la număr (sau null). */
export function toNumberOrNull(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Anunțul de oaspete pe forma `Announcement` folosită de carduri și de hartă: coordonatele
 * APROXIMATIVE (~1 km) iau locul celor exacte, câmpurile pe care oaspetele nu le vede rămân goale.
 * Locația scrisă de șofer nu ajunge la oaspeți (migrarea 20261205000100: `location` e NULL în
 * `guest_announcements`); în locul ei cardul și harta arată „Zonă aproximativă (~1 km)”.
 */
export function guestAnnouncementToAnnouncement(g: GuestAnnouncement): Announcement {
  return {
    id: g.id,
    driver_id: g.driver_id,
    description: g.description,
    location: g.location?.trim() ? g.location : i18n.t('guest.approxArea'),
    status: g.status,
    mechanic_id: null,
    truck_make: g.truck_make,
    truck_model: g.truck_model,
    truck_year: g.truck_year,
    plate_number: null,
    chassis_number: null,
    latitude: toNumberOrNull(g.lat_approx),
    longitude: toNumberOrNull(g.lng_approx),
    hidden_from_history: false,
    source_lang: null,
    source_lang_detected: false,
    created_at: g.created_at,
    updated_at: g.created_at,
  };
}
