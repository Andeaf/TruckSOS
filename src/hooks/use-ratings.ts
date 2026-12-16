import { useCallback, useEffect, useRef, useState } from 'react';

import { useReconnectRefresh } from '@/hooks/use-reconnect-refresh';
import { translateDbError } from '@/lib/db-errors';
import { supabase } from '@/lib/supabase';
import type { Rating } from '@/types/database';

/**
 * Rating mecanici (PLAN_FAZA9.md §4–§5, Bloc 9.4).
 * Regula „doar cu anunț `resolved` comun" e impusă de RLS, nu de UI — funcțiile de
 * aici doar oglindesc regula ca să nu arătăm butoane care oricum ar fi refuzate.
 */

/** Review afișat pe profilul mecanicului. ANONIM: fără nume, fără driver_id. */
export type PublicReview = Pick<Rating, 'id' | 'stars' | 'comment' | 'created_at'>;

/**
 * Upsert pe (mechanic_id, driver_id): prima dată trece prin politica INSERT, apoi
 * prin UPDATE. Ambele cer un anunț `resolved` comun. Trigger-ul recalculează media.
 * 1.1 (faza 4.3): prin RPC-ul `rate_mechanic` (SECURITY INVOKER, aceleași politici), nu
 * upsert direct pe `ratings` — la decommission mascarea `ratings.driver_id` rămâne doar o
 * migrare. `driver_id` îl pune serverul din sesiune (auth.uid()); parametrul rămâne pentru
 * apelanți.
 */
export async function upsertRating(
  mechanicId: string,
  _driverId: string,
  stars: number,
  comment: string | null,
): Promise<string | null> {
  const { error } = await supabase.rpc('rate_mechanic', {
    p_mechanic_id: mechanicId,
    p_stars: stars,
    p_comment: comment,
  } as never);
  return translateDbError(error);
}

/** Rating-ul MEU pentru un mecanic (pt. pre-completarea sheet-ului la re-evaluare). */
export function useMyRatingFor(mechanicId: string | undefined, driverId: string | undefined) {
  const [rating, setRating] = useState<Rating | null>(null);
  const [loading, setLoading] = useState(true);
  const loadedKeyRef = useRef('');

  const refresh = useCallback(async () => {
    if (!mechanicId || !driverId) { setRating(null); setLoading(false); return; }
    setLoading(true);
    const { data, error } = await supabase
      .from('ratings')
      .select('*')
      .eq('mechanic_id', mechanicId)
      .eq('driver_id', driverId)
      .maybeSingle();
    const key = `${mechanicId}|${driverId}`;
    if (!error) {
      setRating((data as unknown as Rating) ?? null);
      loadedKeyRef.current = key;
    } else if (loadedKeyRef.current !== key) {
      setRating(null);
    }
    setLoading(false);
  }, [mechanicId, driverId]);

  useEffect(() => { refresh(); }, [refresh]);

  useReconnectRefresh(refresh);

  return { rating, loading, refresh };
}

/** Review-urile publice ale unui mecanic — FĂRĂ join la profiles: rămân anonime. */
export function useMechanicReviews(mechanicId: string | undefined) {
  const [reviews, setReviews] = useState<PublicReview[]>([]);
  const [loading, setLoading] = useState(true);
  const loadedKeyRef = useRef('');

  const refresh = useCallback(async () => {
    if (!mechanicId) { setReviews([]); setLoading(false); return; }
    setLoading(true);
    const { data, error } = await supabase
      .from('ratings')
      .select('id, stars, comment, created_at')
      .eq('mechanic_id', mechanicId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (!error) {
      setReviews((data as unknown as PublicReview[]) ?? []);
      loadedKeyRef.current = mechanicId;
    } else if (loadedKeyRef.current !== mechanicId) {
      setReviews([]);
    }
    setLoading(false);
  }, [mechanicId]);

  useEffect(() => { refresh(); }, [refresh]);

  useReconnectRefresh(refresh);

  return { reviews, loading, refresh };
}

/**
 * Poate șoferul curent să evalueze acest mecanic? (= are un anunț `resolved` cu el)
 * Aceeași condiție ca în RLS. Doar `head`, fără să aducem rânduri.
 */
export function useCanRate(mechanicId: string | undefined, driverId: string | undefined) {
  const [canRate, setCanRate] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((n) => n + 1), []);
  useReconnectRefresh(reload, { foreground: false });

  useEffect(() => {
    let active = true;
    if (!mechanicId || !driverId) { setCanRate(false); return; }

    supabase
      .from('announcements')
      .select('id', { count: 'exact', head: true })
      .eq('driver_id', driverId)
      .eq('mechanic_id', mechanicId)
      .eq('status', 'resolved')
      .then(({ count, error }) => { if (active && !error) setCanRate((count ?? 0) > 0); });

    return () => { active = false; };
  }, [mechanicId, driverId, reloadKey]);

  return canRate;
}
