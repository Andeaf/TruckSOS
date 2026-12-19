import { AuthError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { signInWithApple, signInWithGoogle } from '@/lib/social-auth';

/**
 * Mesajul la eșecul login-ului social (19 dec 2026): codurile cunoscute rămân traduse, restul nu
 * mai ajung brute pe ecran (mesaj generic pe furnizor + `detail` pentru suport).
 * Google e verificat pe calea web (`signInWithOAuth`): calea nativă încarcă modulul Google cu
 * `require` leneș, pe care `vi.mock` nu-l interceptează. Ambele căi trec prin același `socialFailure`.
 */
const env = await vi.hoisted(async () => {
  const { createPlatform } = await import('./mocks/react-native');
  return {
    platform: createPlatform(),
    signInWithIdToken: vi.fn(),
    signInWithOAuth: vi.fn(),
  };
});

vi.mock('react-native', () => ({ Platform: env.platform }));
vi.mock('@/i18n', async () => (await import('./mocks/i18n')).i18nModule);
vi.mock('expo-constants', () => ({
  default: { executionEnvironment: 'standalone', expoConfig: { extra: {} } },
  ExecutionEnvironment: { Bare: 'bare', Standalone: 'standalone', StoreClient: 'storeClient' },
}));
vi.mock('expo-crypto', () => ({
  randomUUID: () => 'raw-nonce',
  digestStringAsync: async () => 'hashed-nonce',
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
vi.mock('expo-apple-authentication', () => ({
  signInAsync: async () => ({ identityToken: 'apple-id-token', authorizationCode: null, fullName: null }),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { signInWithIdToken: env.signInWithIdToken, signInWithOAuth: env.signInWithOAuth } },
}));

const NONCE_MESSAGE = 'Passed nonce and nonce in id_token should either both exist or not.';

beforeEach(() => {
  env.platform.OS = 'ios';
  env.signInWithIdToken.mockReset();
  env.signInWithOAuth.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('signInWithApple: eroarea de la signInWithIdToken', () => {
  it('cod cunoscut (provider_disabled) → mesajul tradus, fără detail', async () => {
    env.signInWithIdToken.mockResolvedValue({
      data: { user: null, session: null },
      error: new AuthError('Unsupported provider: provider is not enabled', 400, 'provider_disabled'),
    });
    const result = await signInWithApple();
    expect(result).toEqual({ error: 'authErrors.provider_disabled' });
    expect(result.detail).toBeUndefined();
    expect(env.signInWithIdToken).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'apple', token: 'apple-id-token', nonce: 'raw-nonce' }),
    );
  });

  it('eroare necunoscută → mesajul generic pe furnizor + detail cu codul și textul brut', async () => {
    env.signInWithIdToken.mockResolvedValue({
      data: { user: null, session: null },
      error: new AuthError(NONCE_MESSAGE, 400, 'bad_jwt'),
    });
    const result = await signInWithApple();
    expect(result.error).toBe('auth.social.errorProvider');
    expect(result.detail).toBe(`bad_jwt — ${NONCE_MESSAGE}`);
    expect(result.error).not.toContain('nonce');
  });

  it('eroare necunoscută fără cod → detail doar cu textul brut', async () => {
    env.signInWithIdToken.mockResolvedValue({
      data: { user: null, session: null },
      error: new AuthError(NONCE_MESSAGE, 400),
    });
    const result = await signInWithApple();
    expect(result.error).toBe('auth.social.errorProvider');
    expect(result.detail).toBe(NONCE_MESSAGE);
  });
});

describe('signInWithGoogle (web): eroarea de la signInWithOAuth', () => {
  beforeEach(() => {
    env.platform.OS = 'web';
  });

  it('cod cunoscut → mesajul tradus, fără detail', async () => {
    env.signInWithOAuth.mockResolvedValue({
      data: { provider: 'google', url: null },
      error: new AuthError('Unsupported provider', 400, 'provider_disabled'),
    });
    expect(await signInWithGoogle()).toEqual({ error: 'authErrors.provider_disabled' });
  });

  it('eroare necunoscută → mesajul generic pe furnizor + detail', async () => {
    env.signInWithOAuth.mockResolvedValue({
      data: { provider: 'google', url: null },
      error: new AuthError(NONCE_MESSAGE, 400, 'bad_jwt'),
    });
    const result = await signInWithGoogle();
    expect(result.error).toBe('auth.social.errorProvider');
    expect(result.detail).toBe(`bad_jwt — ${NONCE_MESSAGE}`);
  });
});
