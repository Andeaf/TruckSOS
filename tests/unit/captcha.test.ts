import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CAPTCHA_INTERACTIVE_MS, CAPTCHA_QUICK_MS, withCaptchaDeadline, type CaptchaAttempt } from '@/lib/captcha';

const env = await vi.hoisted(async () => {
  const { createPlatform } = await import('./mocks/react-native');
  return { platform: createPlatform() };
});

vi.mock('react-native', () => ({ Platform: env.platform }));

/** Starea unei promisiuni fără s-o aștepți: 'pending' sau valoarea. */
async function peek<T>(p: Promise<T>): Promise<T | 'pending'> {
  return Promise.race([p, Promise.resolve('pending' as const)]);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('withCaptchaDeadline (fail-open)', () => {
  it('Turnstile nu răspunde deloc → null după 3 s, iar încercarea primește semnalul de renunțare', async () => {
    let ctx: CaptchaAttempt | undefined;
    const result = withCaptchaDeadline((c) => {
      ctx = c;
      return new Promise<string | null>(() => {});
    });

    await vi.advanceTimersByTimeAsync(CAPTCHA_QUICK_MS - 1);
    expect(await peek(result)).toBe('pending');
    expect(ctx?.signal.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(await peek(result)).toBeNull();
    expect(ctx?.signal.aborted).toBe(true);
    expect(CAPTCHA_QUICK_MS).toBe(3_000);
  });

  it('tokenul vine la timp → îl întoarce, fără renunțare', async () => {
    let ctx: CaptchaAttempt | undefined;
    const result = withCaptchaDeadline((c) => {
      ctx = c;
      return new Promise((resolve) => setTimeout(() => resolve('tok'), 1_000));
    });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await peek(result)).toBe('tok');
    expect(ctx?.signal.aborted).toBe(false);
  });

  it('tokenul sosit DUPĂ termen nu mai e folosit: cererea a plecat deja fără el', async () => {
    const result = withCaptchaDeadline(
      () => new Promise((resolve) => setTimeout(() => resolve('tarziu'), CAPTCHA_QUICK_MS + 500)),
    );
    await vi.advanceTimersByTimeAsync(CAPTCHA_QUICK_MS + 1_000);
    expect(await result).toBeNull();
  });

  it('eroare (script blocat, domeniu respins, rețea) → null imediat, fără să aștepte termenul', async () => {
    const rejected = withCaptchaDeadline(() => Promise.reject(new Error('script_error')));
    const thrown = withCaptchaDeadline(() => {
      throw new Error('sync');
    });
    const nulled = withCaptchaDeadline(() => Promise.resolve(null));
    await vi.advanceTimersByTimeAsync(0);
    expect(await peek(rejected)).toBeNull();
    expect(await peek(thrown)).toBeNull();
    expect(await peek(nulled)).toBeNull();
  });

  it('Turnstile cere interacțiune → termenul trece la 30 s de la început (utilizatorul vede widget-ul)', async () => {
    const result = withCaptchaDeadline(({ onInteractive }) => {
      setTimeout(onInteractive, 1_000);
      return new Promise((resolve) => setTimeout(() => resolve('tok'), 10_000));
    });
    await vi.advanceTimersByTimeAsync(CAPTCHA_QUICK_MS);
    expect(await peek(result)).toBe('pending');
    await vi.advanceTimersByTimeAsync(10_000 - CAPTCHA_QUICK_MS);
    expect(await peek(result)).toBe('tok');
  });

  it('interacțiune fără răspuns → null la 30 s de la început, nu mai devreme', async () => {
    const result = withCaptchaDeadline(({ onInteractive }) => {
      setTimeout(onInteractive, 1_000);
      return new Promise<string | null>(() => {});
    });
    await vi.advanceTimersByTimeAsync(CAPTCHA_INTERACTIVE_MS - 1);
    expect(await peek(result)).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(await peek(result)).toBeNull();
  });
});

describe('getCaptchaToken (login, înregistrare, retrimiterea codului, „Am uitat parola”)', () => {
  async function load(key: string) {
    vi.stubEnv('EXPO_PUBLIC_CAPTCHA_SITE_KEY', key);
    vi.resetModules();
    return import('@/lib/captcha');
  }

  it('fără cheie → null imediat, fără Turnstile', async () => {
    env.platform.OS = 'ios';
    const captcha = await load('');
    const handler = vi.fn(() => Promise.resolve('tok'));
    captcha.registerNativeCaptcha(handler);
    expect(await captcha.getCaptchaToken()).toBeNull();
    expect(handler).not.toHaveBeenCalled();
  });

  it('telefon: WebView-ul nu răspunde (fără rețea, scriptul nu se încarcă) → null după 3 s și gazda primește abort (închide foaia)', async () => {
    env.platform.OS = 'android';
    const captcha = await load('0xTEST');
    let signal: AbortSignal | undefined;
    captcha.registerNativeCaptcha((ctx) => {
      signal = ctx.signal;
      return new Promise<string | null>(() => {});
    });
    const result = captcha.getCaptchaToken();
    await vi.advanceTimersByTimeAsync(CAPTCHA_QUICK_MS);
    expect(await peek(result)).toBeNull();
    expect(signal?.aborted).toBe(true);
  });

  it('telefon: gazda nu e montată → null imediat', async () => {
    env.platform.OS = 'ios';
    const captcha = await load('0xTEST');
    captcha.registerNativeCaptcha(null);
    expect(await captcha.getCaptchaToken()).toBeNull();
  });

  it('telefon: tokenul vine → pleacă cu cererea', async () => {
    env.platform.OS = 'ios';
    const captcha = await load('0xTEST');
    captcha.registerNativeCaptcha(() => Promise.resolve('tok'));
    expect(await captcha.getCaptchaToken()).toBe('tok');
  });

  it('web fără document (randare pe server) → null imediat', async () => {
    env.platform.OS = 'web';
    const captcha = await load('0xTEST');
    expect(await captcha.getCaptchaToken()).toBeNull();
  });
});
