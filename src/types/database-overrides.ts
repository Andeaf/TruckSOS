/**
 * Corecții peste tipurile generate (`./supabase.ts`) pentru view-urile `public.announcements`,
 * `public.profiles` și `public.guest_announcements` (1.1, după faza 4).
 *
 * De ce există: din faza 4, `announcements` și `profiles` sunt VIEW-uri security_invoker peste
 * `app.announcements` / `app.profiles`. `supabase gen types` le pune în `Views` cu TOATE coloanele
 * `| null` în `Row`, `never` în `Insert`/`Update` pe coloanele calculate cu CASE și
 * `Relationships: []` (FK-urile sunt pe `app.*`). Realitatea: scrierile merg prin triggerele
 * INSTEAD OF (toate coloanele scriibile, mai puțin cele generate), NOT NULL-urile sunt cele din
 * tabelele `app.*` (definiția din 20261031000300_baseline_production_schema.sql, mutată neschimbată
 * în 20261101000100_private_tables.sql), iar PostgREST rezolvă embed-urile
 * `profiles!driver_id(...)` / `profiles!mechanic_id(...)` prin view-uri.
 *
 * La următorul `npm run gen:types`: `./supabase.ts` se suprascrie, fișierul acesta rămâne și se
 * aplică peste noul tip. Dacă schema unui view se schimbă (coloană nouă, NOT NULL nou, altă
 * mască CASE, FK nou), override-ul de mai jos trebuie actualizat de mână — altfel o coloană
 * nouă apare cu forma generată (`| null` / `never`), iar una scoasă rămâne aici ca fantomă.
 *
 * Coloane acoperite:
 * - announcements (20): id, driver_id, description, location, status, mechanic_id, created_at,
 *   updated_at, truck_make, truck_model, truck_year, plate_number*, latitude*, longitude*,
 *   hidden_from_history, chassis_number*, lat_approx†, lng_approx†, source_lang,
 *   source_lang_detected; Relationships: driver_id → profiles, mechanic_id → profiles.
 * - profiles (25): id, full_name, role, created_at, specialization, activity_zone, phone*,
 *   rating_avg, rating_count, avatar_path, push_enabled*, notify_radius_km*, latitude*,
 *   longitude*, lang*, deleted_at, company_name, contact_email*, banned_at*, banned_until*,
 *   ban_reason*, address*, vat_number*, market_push_enabled*, mention_push_enabled*.
 * - guest_announcements: doar Relationships (driver_id → profiles).
 * - moderation_notices (8, PLAN_1.1_FIX 7.9; migrarea 20261102000200_reports_moderation.sql):
 *   id, user_id, kind (uniunea literală din CHECK-ul tabelului), reason, target_type, target_id,
 *   created_at, read_at; Insert `never`, Update doar `read_at` (singura coloană cu GRANT UPDATE),
 *   Relationships []. View-ul nu există încă în `supabase.ts` generat — se compară la primul
 *   gen:types de după aplicarea 3.3 pe producție (atunci `kind` vine `string | null` și toate
 *   coloanele `| null`). ATENȚIE la acel moment: MergeDeep îmbină în adâncime, deci `Update` va
 *   primi și coloanele generate (nu doar `read_at`), iar `Insert: never` peste un obiect generat
 *   trebuie re-verificat (probă de tipuri: `insert(...)` și `update({ reason })` trebuie să pice).
 *
 * `*` = coloană mascată cu CASE în view: rămâne `| null` în `Row` chiar dacă e NOT NULL în tabel
 * (push_enabled, lang, market_push_enabled, mention_push_enabled), pentru că view-ul o întoarce
 * NULL celor care n-au voie s-o vadă; în `Insert`/`Update` are tipul real (triggerul o scrie).
 * `†` = coloană GENERATED în tabel: rămâne `never` în `Insert`/`Update` (triggerul n-o scrie).
 * `created_at` / `updated_at` au DEFAULT now() dar NU sunt NOT NULL în tabel → `| null` în `Row`.
 * `status` / `role` rămân `string` (text + CHECK în baza de date), ca la generator.
 *
 * Funcții încă negenerate (migrări din repo neaplicate pe proiectul legat; după aplicare, la
 * următorul `npm run gen:types`, intrarea de aici se poate scoate — forma generată e aceeași):
 * - accept_terms / my_terms_status (faza 8.2, 20261110000100): (p_version, p_source?) → jsonb; fără argumente → jsonb.
 * - report_client_error (faza 9.1, 20261111000100): 7 argumente text → jsonb `{ ok }`.
 * - admin_client_errors (faza 9.1, 20261111000100): p_hours?, p_limit? (integer) → jsonb.
 * - admin_health (faza 9.4, 20261111000300): fără argumente → jsonb.
 * - unread_counts (faza 5, 20261113000100): fără argumente → TABLE(conversation_id uuid, unread integer).
 * - channel_unread_count (faza 5, 20261113000100): p_channel (uuid) → integer.
 * - mark_conversation_read / mark_channel_read (faza 5, 20261113000100): (p_conversation | p_channel,
 *   p_at? timestamptz) → timestamptz (cursorul rezultat).
 */
import type { Database as GeneratedDatabase, Json } from './supabase';

/**
 * Îmbinare recursivă de tipuri obiect: cheile din B câștigă, cheile doar din A rămân neatinse.
 * Obiectele prezente în ambele se îmbină în adâncime; tablourile/tuplurile și valorile simple
 * din B înlocuiesc complet (ex. `Relationships`). Modificatorii `?`/`readonly` din B se păstrează
 * (tip mapat omomorf peste B). Testele sunt în tuplu ca `never` (`x?: never`) să nu se distribuie.
 */
export type MergeDeep<A, B> = Simplify<
  Omit<A, keyof B> & {
    [K in keyof B]: K extends keyof A ? MergeValue<A[K], B[K]> : B[K];
  }
>;

type MergeValue<A, B> = [B] extends [readonly unknown[]]
  ? B
  : [A] extends [readonly unknown[]]
    ? B
    : [A] extends [object]
      ? [B] extends [object]
        ? MergeDeep<A, B>
        : B
      : B;

type Simplify<T> = { [K in keyof T]: T[K] } & {};

type AnnouncementRow = {
  id: string;
  driver_id: string;
  description: string;
  location: string;
  status: string;
  mechanic_id: string | null;
  created_at: string | null;
  updated_at: string | null;
  truck_make: string | null;
  truck_model: string | null;
  truck_year: number | null;
  plate_number: string | null;
  latitude: number | null;
  longitude: number | null;
  hidden_from_history: boolean;
  chassis_number: string | null;
  lat_approx: number | null;
  lng_approx: number | null;
  source_lang: string | null;
  source_lang_detected: boolean;
};

type AnnouncementWrite = {
  id?: string;
  status?: string;
  mechanic_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  truck_make?: string | null;
  truck_model?: string | null;
  truck_year?: number | null;
  plate_number?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  hidden_from_history?: boolean;
  chassis_number?: string | null;
  lat_approx?: never;
  lng_approx?: never;
  source_lang?: string | null;
  source_lang_detected?: boolean;
};

type ProfileRow = {
  id: string;
  full_name: string;
  role: string;
  created_at: string | null;
  specialization: string | null;
  activity_zone: string | null;
  phone: string | null;
  rating_avg: number;
  rating_count: number;
  avatar_path: string | null;
  push_enabled: boolean | null;
  notify_radius_km: number | null;
  latitude: number | null;
  longitude: number | null;
  lang: string | null;
  deleted_at: string | null;
  company_name: string | null;
  contact_email: string | null;
  banned_at: string | null;
  banned_until: string | null;
  ban_reason: string | null;
  address: string | null;
  vat_number: string | null;
  market_push_enabled: boolean | null;
  mention_push_enabled: boolean | null;
};

type ProfileWrite = {
  created_at?: string | null;
  specialization?: string | null;
  activity_zone?: string | null;
  phone?: string | null;
  rating_avg?: number;
  rating_count?: number;
  avatar_path?: string | null;
  push_enabled?: boolean;
  notify_radius_km?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  lang?: string;
  deleted_at?: string | null;
  company_name?: string | null;
  contact_email?: string | null;
  banned_at?: string | null;
  banned_until?: string | null;
  ban_reason?: string | null;
  address?: string | null;
  vat_number?: string | null;
  market_push_enabled?: boolean;
  mention_push_enabled?: boolean;
};

/** Valorile din CHECK-ul `app.moderation_notices.kind` (faza 3.3). */
export type ModerationNoticeKind =
  | 'message_deleted'
  | 'announcement_deleted'
  | 'listing_deleted'
  | 'review_deleted'
  | 'banned';

type ModerationNoticeRow = {
  id: string;
  user_id: string;
  kind: ModerationNoticeKind;
  reason: string | null;
  target_type: string | null;
  target_id: string | null;
  created_at: string;
  read_at: string | null;
};

/** Faza 8.3 (20261110000200): `reports.reporter_id` devine nullable (sesizări publice) și apar 4 coloane noi; tipul generat
 *  le va avea după `gen:types` de după aplicarea migrării pe producție — atunci intrarea de aici se scoate. */
type ReportsOverride = {
  Row: {
    reporter_id: string | null;
    announcement_id: string | null;
    source: string;
    reporter_email: string | null;
    reporter_lang: string | null;
  };
  Insert: {
    reporter_id?: string | null;
    announcement_id?: string | null;
    source?: string;
    reporter_email?: string | null;
    reporter_lang?: string | null;
  };
  Update: {
    reporter_id?: string | null;
    announcement_id?: string | null;
    source?: string;
    reporter_email?: string | null;
    reporter_lang?: string | null;
  };
};

type DatabaseOverrides = {
  public: {
    Tables: {
      reports: ReportsOverride;
    };
    Views: {
      announcements: {
        Row: AnnouncementRow;
        Insert: AnnouncementWrite & {
          driver_id: string;
          description: string;
          location: string;
        };
        Update: AnnouncementWrite & {
          driver_id?: string;
          description?: string;
          location?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'announcements_driver_id_fkey';
            columns: ['driver_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'announcements_mechanic_id_fkey';
            columns: ['mechanic_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: ProfileRow;
        Insert: ProfileWrite & {
          id: string;
          full_name: string;
          role: string;
        };
        Update: ProfileWrite & {
          id?: string;
          full_name?: string;
          role?: string;
        };
        Relationships: [];
      };
      guest_announcements: {
        Relationships: [
          {
            foreignKeyName: 'announcements_driver_id_fkey';
            columns: ['driver_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      // Cheie nouă (lipsește din tipul generat): MergeDeep o adaugă neschimbată (`B[K]`).
      moderation_notices: {
        Row: ModerationNoticeRow;
        Insert: never;
        // Doar read_at are GRANT UPDATE. MergeDeep îmbină Update cu coloanele generate (din 1 dec 2026 view-ul e
        // în supabase.ts), deci celelalte coloane sunt închise explicit cu `never`.
        Update: {
          read_at?: string | null;
          id?: never;
          user_id?: never;
          kind?: never;
          reason?: never;
          target_type?: never;
          target_id?: never;
          created_at?: never;
        };
        Relationships: [];
      };
    };
    Functions: {
      // Forma generatorului pentru funcțiile fără argumente (`Args: never`, ca admin_dashboard_stats).
      // Faza 8.2 (C8.2): consimțământul la Termeni; p_source = 'signup' | 'update' (DEFAULT 'update').
      accept_terms: { Args: { p_version: string; p_source?: string }; Returns: Json };
      my_terms_status: { Args: never; Returns: Json };
      report_client_error: {
        Args: {
          p_app_build: string;
          p_error_type: string;
          p_message: string;
          p_os_version: string;
          p_platform: string;
          p_screen: string;
          p_stack: string;
        };
        Returns: Json;
      };
      admin_client_errors: { Args: { p_hours?: number; p_limit?: number }; Returns: Json };
      admin_health: { Args: never; Returns: Json };
      // Faza 5 (varianta B): necititele într-o singură interogare + cursorul de citire scris pe server.
      unread_counts: { Args: never; Returns: { conversation_id: string; unread: number }[] };
      channel_unread_count: { Args: { p_channel: string }; Returns: number };
      mark_conversation_read: { Args: { p_conversation: string; p_at?: string }; Returns: string };
      mark_channel_read: { Args: { p_channel: string; p_at?: string }; Returns: string };
    };
  };
};

/** Schema folosită de client (`createClient<Database>`): cea generată + corecțiile de mai sus. */
export type Database = MergeDeep<GeneratedDatabase, DatabaseOverrides>;

type PublicSchema = Database['public'];
type PublicRelations = PublicSchema['Tables'] & PublicSchema['Views'];

/** `Row` pentru un tabel sau view din `public`, pe schema corectată. */
export type Tables<Name extends keyof PublicRelations> = PublicRelations[Name]['Row'];
/** `Insert` pentru un tabel sau view scriibil din `public`, pe schema corectată. */
export type TablesInsert<Name extends keyof PublicRelations> = PublicRelations[Name] extends {
  Insert: infer I;
}
  ? I
  : never;
/** `Update` pentru un tabel sau view scriibil din `public`, pe schema corectată. */
export type TablesUpdate<Name extends keyof PublicRelations> = PublicRelations[Name] extends {
  Update: infer U;
}
  ? U
  : never;
