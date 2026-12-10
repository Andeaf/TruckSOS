import { Platform } from 'react-native';

/**
 * Captcha Cloudflare Turnstile pentru Supabase Auth (26 oct 2026, AUDIT #4 / PLAN_1.1_FIX 1.8,
 * decizia D10).
 *
 * Supabase verifică `captchaToken` pe signUp, signInWithPassword, resetPasswordForEmail și resend
 * DOAR când „Attack Protection → Captcha" e pornit în dashboard — și atunci pentru TOȚI clienții,
 * inclusiv 1.0.6–1.0.8, care nu trimit niciun token și n-ar mai putea intra. De aceea:
 *   - clientul 1.1 trimite tokenul de îndată ce are o cheie (`EXPO_PUBLIC_CAPTCHA_SITE_KEY`);
 *   - fără cheie, `getCaptchaToken()` întoarce `null` și fluxul e identic cu cel de azi;
 *   - comutatorul din Supabase se pornește abia când 1.0.x < 2 % (decommission 11.9 (d)).
 *
 * Web: widget-ul Turnstile (script de la challenges.cloudflare.com, permis în CSP) în mod
 * „interaction-only" — invizibil cât timp Cloudflare nu cere o interacțiune. Nativ: același widget
 * într-un WebView ascuns (`CaptchaHost`, react-native-webview, OK David 26 oct), care devine vizibil
 * doar dacă Cloudflare cere o interacțiune.
 */

const SITE_KEY = process.env.EXPO_PUBLIC_CAPTCHA_SITE_KEY ?? '';
/** Cheia publică a widget-ului (goală = captcha neconfigurat în acest build). */
export const CAPTCHA_SITE_KEY = SITE_KEY;

/**
 * Fail-open (10 dec 2026): fără token în `CAPTCHA_QUICK_MS` (fără rețea, rețea slabă, script blocat,
 * domeniu respins, Cloudflare care nu răspunde), cererea de Auth pleacă FĂRĂ token. Cu comutatorul
 * din Supabase oprit, trece ca înainte. Termenul se prelungește la `CAPTCHA_INTERACTIVE_MS` (de la
 * începutul cererii) doar dacă Turnstile cere o interacțiune: atunci utilizatorul vede widget-ul
 * (și, pe telefon, butonul de anulare), deci nu e blocat.
 */
export const CAPTCHA_QUICK_MS = 3_000;
export const CAPTCHA_INTERACTIVE_MS = 30_000;

/** Ce primește o încercare de token: semnalul de renunțare și anunțul „Turnstile cere interacțiune”. */
export interface CaptchaAttempt {
  /** Se declanșează când termenul a expirat: widget-ul trebuie scos, promisiunea poate întoarce null. */
  signal: AbortSignal;
  onInteractive: () => void;
}

/**
 * Rulează o încercare de token cu termenul de mai sus. Nu aruncă niciodată: eroare, termen expirat
 * sau `null` de la încercare → `null`.
 */
export function withCaptchaDeadline(
  attempt: (ctx: CaptchaAttempt) => Promise<string | null>,
  quickMs: number = CAPTCHA_QUICK_MS,
): Promise<string | null> {
  const controller = new AbortController();
  const startedAt = Date.now();
  return new Promise<string | null>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout>;
    const settle = (token: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (token === null) controller.abort();
      resolve(token);
    };
    timer = setTimeout(() => settle(null), quickMs);
    const onInteractive = () => {
      if (settled) return;
      clearTimeout(timer);
      timer = setTimeout(() => settle(null), Math.max(0, CAPTCHA_INTERACTIVE_MS - (Date.now() - startedAt)));
    };
    let pending: Promise<string | null>;
    try {
      pending = attempt({ signal: controller.signal, onInteractive });
    } catch {
      settle(null);
      return;
    }
    pending.then(
      (token) => settle(token),
      () => settle(null),
    );
  });
}

/** Pe telefon tokenul vine din WebView-ul montat de `CaptchaHost` (components/captcha-host.tsx). */
type NativeCaptchaHandler = (ctx: CaptchaAttempt) => Promise<string | null>;
let nativeHandler: NativeCaptchaHandler | null = null;
export function registerNativeCaptcha(handler: NativeCaptchaHandler | null): void {
  nativeHandler = handler;
}
const SCRIPT_ID = 'trucksos-turnstile';
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      appearance?: 'always' | 'execute' | 'interaction-only';
      callback: (token: string) => void;
      'before-interactive-callback'?: () => void;
      'error-callback'?: () => void;
      'expired-callback'?: () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
}

interface TurnstileWindow extends Window {
  turnstile?: TurnstileApi;
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadScript(): Promise<TurnstileApi> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const win = window as TurnstileWindow;
    if (win.turnstile) {
      resolve(win.turnstile);
      return;
    }
    const done = () => (win.turnstile ? resolve(win.turnstile) : reject(new Error('turnstile_missing')));
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', done);
      existing.addEventListener('error', () => reject(new Error('script_error')));
      return;
    }
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.addEventListener('load', done);
    script.addEventListener('error', () => {
      scriptPromise = null;
      script.remove();
      reject(new Error('script_error'));
    });
    document.head.appendChild(script);
  });
  return scriptPromise;
}

async function webToken({ signal, onInteractive }: CaptchaAttempt): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  // Încărcarea scriptului nu are timeout propriu: termenul din withCaptchaDeadline o depășește.
  const turnstile = await loadScript();
  if (signal.aborted) return null;
  const container = document.createElement('div');
  // În afara ecranului cât e invizibil; Turnstile îl aduce în față doar dacă cere interacțiune.
  container.style.position = 'fixed';
  container.style.bottom = '16px';
  container.style.right = '16px';
  container.style.zIndex = '9999';
  document.body.appendChild(container);
  let widgetId: string | null = null;
  const cleanup = () => {
    if (widgetId !== null) {
      try {
        turnstile.remove(widgetId);
      } catch {
        // deja scos
      }
    }
    container.remove();
  };
  try {
    return await new Promise<string | null>((resolve) => {
      // Termen expirat → widget-ul se scoate (finally), ca să nu apară mai târziu fără rost.
      signal.addEventListener('abort', () => resolve(null), { once: true });
      widgetId = turnstile.render(container, {
        sitekey: SITE_KEY,
        appearance: 'interaction-only',
        'before-interactive-callback': onInteractive,
        callback: (token) => resolve(token),
        'error-callback': () => resolve(null),
        'expired-callback': () => resolve(null),
      });
    });
  } finally {
    cleanup();
  }
}

/** Captcha-ul e configurat pentru acest build (cheia publică a widget-ului). */
export function captchaConfigured(): boolean {
  return SITE_KEY.length > 0;
}

/**
 * Tokenul Turnstile pentru cererea de Auth care urmează, sau `null` când nu e configurat, nu e
 * disponibil pe platformă sau nu s-a putut obține (serverul decide atunci: fără captcha pornit
 * cererea trece; cu captcha pornit răspunde cu o eroare tradusă de `auth-errors`).
 */
export async function getCaptchaToken(options?: {
  /**
   * Termenul fără interacțiune. Implicit 3 s (Auth: tokenul e opțional cât comutatorul din Supabase
   * e oprit). Sesizarea publică îl cere obligatoriu (EF report-public) → îi dă un termen mai lung.
   */
  quickMs?: number;
}): Promise<string | null> {
  if (!captchaConfigured()) return null;
  const handler = Platform.OS === 'web' ? webToken : nativeHandler;
  if (!handler) return null;
  return withCaptchaDeadline(async (ctx) => {
    try {
      return await handler(ctx);
    } catch (e) {
      console.warn('[captcha] Turnstile indisponibil:', e instanceof Error ? e.message : e);
      return null;
    }
  }, options?.quickMs);
}
