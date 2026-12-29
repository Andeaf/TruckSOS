import { describe, expect, it } from 'vitest';

import { waitsForGuard } from '@/lib/push-target';

describe('waitsForGuard', () => {
  it('așteaptă la pornire și pe ecranele de pe care garda te mută', () => {
    expect(waitsForGuard(undefined, '(driver)', false)).toBe(true);
    expect(waitsForGuard('(auth)', '(driver)', false)).toBe(true);
    expect(waitsForGuard('(guest)', '(mechanic)', false)).toBe(true);
    expect(waitsForGuard('(admin)', '(mechanic)', true)).toBe(true);
    expect(waitsForGuard('(driver)', '(mechanic)', true)).toBe(true);
  });

  it('navighează direct în grupul potrivit și de pe ecranele fără gardă', () => {
    expect(waitsForGuard('(driver)', '(driver)', false)).toBe(false);
    expect(waitsForGuard('(admin)', '(admin)', true)).toBe(false);
    expect(waitsForGuard('p', '(mechanic)', false)).toBe(false);
    expect(waitsForGuard('report', '(driver)', true)).toBe(false);
  });
});
