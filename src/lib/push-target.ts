const GUARDED_GROUPS: ReadonlySet<string> = new Set(['(auth)', '(guest)', '(admin)', '(driver)', '(mechanic)']);

export function waitsForGuard(current: string | undefined, target: string, isAdmin: boolean): boolean {
  if (!current) return true;
  if (current === target || !GUARDED_GROUPS.has(current)) return false;
  return isAdmin || (current !== '(driver)' && current !== '(mechanic)');
}
