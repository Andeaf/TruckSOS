const IOS_STATUS_PROVISIONAL = 3;

export interface PermissionSnapshot {
  status: string;
  canAskAgain: boolean;
  granted: boolean;
  iosStatus: number | null;
}

interface RawPermission {
  status?: string;
  canAskAgain?: boolean;
  granted?: boolean;
  ios?: { status?: number | null } | null;
}

export function toPermissionSnapshot(raw: RawPermission): PermissionSnapshot {
  return {
    status: raw.status ?? 'undetermined',
    canAskAgain: raw.canAskAgain === true,
    granted: raw.granted === true,
    iosStatus: raw.ios?.status ?? null,
  };
}

export function isNotificationPermissionGranted(snapshot: PermissionSnapshot): boolean {
  return (
    snapshot.granted || snapshot.status === 'granted' || snapshot.iosStatus === IOS_STATUS_PROVISIONAL
  );
}

export function shouldShowSystemBlockedNotice(
  switchOn: boolean,
  snapshot: PermissionSnapshot | null
): boolean {
  if (!switchOn || !snapshot || snapshot.status === 'undetermined') return false;
  return !isNotificationPermissionGranted(snapshot);
}

export type EnableAction = 'register' | 'ask' | 'open-settings';

export function enableAction(snapshot: PermissionSnapshot | null): EnableAction {
  if (!snapshot || isNotificationPermissionGranted(snapshot)) return 'register';
  return snapshot.canAskAgain ? 'ask' : 'open-settings';
}

export function becameGranted(
  previous: PermissionSnapshot | null,
  next: PermissionSnapshot | null
): boolean {
  if (!previous || !next) return false;
  return !isNotificationPermissionGranted(previous) && isNotificationPermissionGranted(next);
}
