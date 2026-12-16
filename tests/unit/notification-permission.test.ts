import { describe, expect, it } from 'vitest';

import {
  becameGranted,
  enableAction,
  isNotificationPermissionGranted,
  shouldShowSystemBlockedNotice,
  toPermissionSnapshot,
  type PermissionSnapshot,
} from '@/lib/notification-permission';

function snap(overrides: Partial<PermissionSnapshot> = {}): PermissionSnapshot {
  return { status: 'denied', canAskAgain: false, granted: false, iosStatus: null, ...overrides };
}

const granted = snap({ status: 'granted', granted: true, canAskAgain: true });
const deniedForever = snap({ status: 'denied', canAskAgain: false });
const deniedOnce = snap({ status: 'denied', canAskAgain: true });
const undetermined = snap({ status: 'undetermined', canAskAgain: true });
const iosProvisional = snap({ status: 'undetermined', canAskAgain: true, iosStatus: 3 });

describe('toPermissionSnapshot', () => {
  it('citește status, canAskAgain, granted și ios.status', () => {
    expect(toPermissionSnapshot({ status: 'granted', canAskAgain: true, granted: true, ios: { status: 2 } })).toEqual({
      status: 'granted',
      canAskAgain: true,
      granted: true,
      iosStatus: 2,
    });
  });

  it('câmpuri lipsă → nedeterminată, fără drept de cerere', () => {
    expect(toPermissionSnapshot({})).toEqual({
      status: 'undetermined',
      canAskAgain: false,
      granted: false,
      iosStatus: null,
    });
  });
});

describe('isNotificationPermissionGranted', () => {
  it('acordată prin status sau prin granted', () => {
    expect(isNotificationPermissionGranted(granted)).toBe(true);
    expect(isNotificationPermissionGranted(snap({ status: 'granted' }))).toBe(true);
    expect(isNotificationPermissionGranted(snap({ granted: true }))).toBe(true);
  });

  it('iOS provisional contează ca acordată', () => {
    expect(isNotificationPermissionGranted(iosProvisional)).toBe(true);
  });

  it('refuzată sau nedeterminată → neacordată', () => {
    expect(isNotificationPermissionGranted(deniedForever)).toBe(false);
    expect(isNotificationPermissionGranted(deniedOnce)).toBe(false);
    expect(isNotificationPermissionGranted(undetermined)).toBe(false);
    expect(isNotificationPermissionGranted(snap({ iosStatus: 1 }))).toBe(false);
  });
});

describe('shouldShowSystemBlockedNotice', () => {
  it('comutator pornit + permisiune refuzată → mesajul apare', () => {
    expect(shouldShowSystemBlockedNotice(true, deniedForever)).toBe(true);
    expect(shouldShowSystemBlockedNotice(true, deniedOnce)).toBe(true);
  });

  it('permisiune încă necerută → nimic (pornirea comutatorului o cere)', () => {
    expect(shouldShowSystemBlockedNotice(true, undetermined)).toBe(false);
  });

  it('comutator oprit → nimic, oricare ar fi permisiunea', () => {
    expect(shouldShowSystemBlockedNotice(false, deniedForever)).toBe(false);
    expect(shouldShowSystemBlockedNotice(false, granted)).toBe(false);
  });

  it('permisiune acordată (inclusiv iOS provisional) → nimic', () => {
    expect(shouldShowSystemBlockedNotice(true, granted)).toBe(false);
    expect(shouldShowSystemBlockedNotice(true, iosProvisional)).toBe(false);
  });

  it('stare necunoscută (web, Expo Go, emulator, eroare) → nimic', () => {
    expect(shouldShowSystemBlockedNotice(true, null)).toBe(false);
  });
});

describe('enableAction', () => {
  it('acordată → înregistrare token', () => {
    expect(enableAction(granted)).toBe('register');
    expect(enableAction(iosProvisional)).toBe('register');
  });

  it('se mai poate cere → dialogul sistemului', () => {
    expect(enableAction(undetermined)).toBe('ask');
    expect(enableAction(deniedOnce)).toBe('ask');
  });

  it('refuz definitiv → setările telefonului', () => {
    expect(enableAction(deniedForever)).toBe('open-settings');
  });

  it('stare necunoscută → înregistrare (iese tăcut unde push-ul nu e disponibil)', () => {
    expect(enableAction(null)).toBe('register');
  });
});

describe('becameGranted', () => {
  it('neacordată → acordată = true (întoarcere din setările telefonului)', () => {
    expect(becameGranted(deniedForever, granted)).toBe(true);
    expect(becameGranted(undetermined, iosProvisional)).toBe(true);
  });

  it('rămasă acordată, rămasă refuzată sau retrasă = false', () => {
    expect(becameGranted(granted, granted)).toBe(false);
    expect(becameGranted(deniedForever, deniedOnce)).toBe(false);
    expect(becameGranted(granted, deniedForever)).toBe(false);
  });

  it('prima citire (fără stare anterioară) sau stare necunoscută = false', () => {
    expect(becameGranted(null, granted)).toBe(false);
    expect(becameGranted(deniedForever, null)).toBe(false);
  });
});
