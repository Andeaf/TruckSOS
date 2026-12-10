import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { URL, fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { compareRows, loadExpect, loadPackages, parseOutput, sumsText } from '../../scripts/apply-packages.mjs';

const FIXTURES = fileURLToPath(new URL('./fixtures/apply-packages/', import.meta.url));
const APPLY_DIR = fileURLToPath(new URL('../../supabase/gate/apply/', import.meta.url));

const fixture = (name: string) => readFileSync(join(FIXTURES, name));
const expectFor = (id: string) => loadExpect({ id, dir: join(APPLY_DIR, id) });
const withBomCrlf = (bytes: Buffer) => Buffer.from(`﻿${bytes.toString('utf8').replace(/\r?\n/g, '\r\n')}`, 'utf8');
const asUtf16 = (bytes: Buffer) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(bytes.toString('utf8').replace(/\r?\n/g, '\r\n'), 'utf16le')]);

describe('parseOutput: tabelul CLI-ului (supabase db query fără -o json)', () => {
  it('citește 00-precheck al pachetului oaspeti-locatie și trece de verificare', () => {
    const rows = parseOutput(fixture('oaspeti-locatie-00-precheck.table.out'));
    expect(rows).toHaveLength(8);
    expect(rows[0]).toEqual({
      k: 'anon: SELECT (location) pe public.announcements (asteptat true; false = migrarea e deja aplicata -> STOP)',
      v: 'true',
    });
    expect(rows[2].v).toBe(
      'id:uuid,driver_id:uuid,description:text,location:text,status:text,created_at:timestamp with time zone,truck_make:text,truck_model:text,truck_year:smallint,lat_approx:numeric,lng_approx:numeric',
    );
    expect(rows[5].v).toBe('NULL');
    const result = compareRows(expectFor('oaspeti-locatie')['00-precheck'], rows, 'prod');
    expect(result.ok).toBe(true);
  });

  it('citește 02b al pachetului oaspeti-locatie și trece de verificare', () => {
    const rows = parseOutput(fixture('oaspeti-locatie-02b-probe.table.out'));
    expect(rows.map((r: { v: string }) => r.v)).toEqual(['OK: 42501', 'OK: permis', 'OK: egal', '0', '0', 'OK: intreaga']);
    expect(compareRows(expectFor('oaspeti-locatie')['02b-probe-as-client'], rows, 'prod').ok).toBe(true);
  });

  it('dă aceleași rânduri cu BOM și CRLF, și în UTF-16', () => {
    const lf = fixture('oaspeti-locatie-00-precheck.table.out');
    expect(parseOutput(withBomCrlf(lf))).toEqual(parseOutput(lf));
    expect(parseOutput(asUtf16(lf))).toEqual(parseOutput(lf));
  });

  it('o celulă goală devine text gol, iar NULL rămâne textul NULL', () => {
    const table = ['┌──────┬──────┐', '│ k    │ v    │', '├──────┼──────┤', '│ gol  │      │', '│ nul  │ NULL │', '└──────┴──────┘', ''].join('\n');
    expect(parseOutput(table)).toEqual([
      { k: 'gol', v: '' },
      { k: 'nul', v: 'NULL' },
    ]);
  });

  it('refuză un tabel fără coloanele k și v sau cu un rând rupt', () => {
    const noKv = ['┌───┬───┐', '│ a │ b │', '├───┼───┤', '│ 1 │ 2 │', '└───┴───┘'].join('\n');
    expect(() => parseOutput(noKv)).toThrow(/„k” și „v”/);
    const broken = ['┌───┬───┐', '│ k │ v │', '├───┼───┤', '│ 1 │ 2 │ 3 │', '└───┴───┘'].join('\n');
    expect(() => parseOutput(broken)).toThrow(/3 celule în loc de 2/);
  });
});

describe('parseOutput: JSON', () => {
  it('citește tabloul simplu (-o json) al fazei 5 și trece de verificare', () => {
    const precheck = parseOutput(fixture('faza-5-00-precheck.array.out'));
    expect(precheck).toHaveLength(10);
    expect(compareRows(expectFor('faza-5')['00-precheck'], precheck, 'prod').ok).toBe(true);
    const probe = parseOutput(fixture('faza-5-02b-probe.array.out'));
    expect(probe).toHaveLength(6);
    expect(compareRows(expectFor('faza-5')['02b-probe-as-client'], probe, 'prod').ok).toBe(true);
  });

  it('citește obiectul cu cheia rows, cu BOM și CRLF (ieșirea reală a fazei 4.6)', () => {
    const raw = fixture('faza-4.6-05-check.rows-bom-crlf.out');
    expect(raw.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(raw.includes('\r\n')).toBe(true);
    const rows = parseOutput(raw);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual({ k: 'anunturi open cu mechanic_id (asteptat 0)', v: '0' });
    expect(rows[5].v).toBe('20261031000300,20261101000100,20261101000200,20261101000300');
  });

  it('dă aceleași rânduri pentru tablou și pentru obiectul cu rows, și cu BOM și CRLF', () => {
    const array = fixture('faza-5-00-precheck.array.out');
    const envelope = JSON.stringify({ boundary: 'x', rows: JSON.parse(array.toString('utf8')), warning: 'w' });
    expect(parseOutput(envelope)).toEqual(parseOutput(array));
    expect(parseOutput(withBomCrlf(array))).toEqual(parseOutput(array));
  });

  it('pune text gol în locul lui null', () => {
    expect(parseOutput('[{"k":"a","v":null},{"k":"b","v":5}]')).toEqual([
      { k: 'a', v: '' },
      { k: 'b', v: '5' },
    ]);
  });

  it('refuză ce nu e nici JSON cu rânduri, nici tabel', () => {
    expect(() => parseOutput('Initialising login role...')).toThrow(/nici JSON, nici tabelul/);
    expect(() => parseOutput('{"boundary":"x"}')).toThrow(/JSON fără rânduri/);
  });
});

describe('fără pachete de aplicat', () => {
  it('SHA256SUMS e gol, iar packages.json se citește fără eroare', () => {
    expect(sumsText([])).toBe('');
    expect(Array.isArray(loadPackages())).toBe(true);
  });
});
