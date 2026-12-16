import { describe, expect, it } from 'vitest';

import {
  applyIncomingMessage,
  collectLastMessageTimes,
  conversationActivityAt,
  laterTimestamp,
  sortByActivity,
  withLastMessageTimes,
} from '@/lib/conversation-activity';

type Conv = { id: string; created_at: string | null; last_message_at?: string | null };

const conv = (id: string, created_at: string | null, last_message_at?: string | null): Conv => ({
  id,
  created_at,
  last_message_at,
});

describe('laterTimestamp', () => {
  it('compară după momentul real, nu după text (offset și fracții diferite)', () => {
    expect(laterTimestamp('2026-12-16T10:00:00+00:00', '2026-12-16T12:30:00+03:00')).toBe(
      '2026-12-16T10:00:00+00:00',
    );
    expect(laterTimestamp('2026-12-16T10:00:00.100000+00:00', '2026-12-16T10:00:00.900000+00:00')).toBe(
      '2026-12-16T10:00:00.900000+00:00',
    );
  });

  it('ignoră valorile lipsă sau invalide', () => {
    expect(laterTimestamp(null, '2026-12-16T10:00:00Z')).toBe('2026-12-16T10:00:00Z');
    expect(laterTimestamp('2026-12-16T10:00:00Z', undefined)).toBe('2026-12-16T10:00:00Z');
    expect(laterTimestamp('nu-e-data', '2026-12-16T10:00:00Z')).toBe('2026-12-16T10:00:00Z');
    expect(laterTimestamp(null, null)).toBeNull();
    expect(laterTimestamp('nu-e-data', '')).toBeNull();
  });
});

describe('conversationActivityAt', () => {
  it('fără ultim mesaj cunoscut: crearea conversației', () => {
    expect(conversationActivityAt(conv('a', '2026-12-16T09:00:00Z'))).toBe('2026-12-16T09:00:00Z');
    expect(conversationActivityAt(conv('a', '2026-12-16T09:00:00Z', null))).toBe('2026-12-16T09:00:00Z');
  });

  it('cu ultim mesaj mai nou: ora mesajului', () => {
    expect(
      conversationActivityAt(conv('a', '2026-12-16T09:00:00Z', '2026-12-16T09:05:00Z')),
    ).toBe('2026-12-16T09:05:00Z');
  });

  it('un last_message_at mai vechi decât crearea nu trage ora înapoi', () => {
    expect(
      conversationActivityAt(conv('a', '2026-12-16T09:00:00Z', '2026-12-16T08:00:00Z')),
    ).toBe('2026-12-16T09:00:00Z');
  });

  it('created_at nul și fără mesaj: text gol, nu aruncă', () => {
    expect(conversationActivityAt(conv('a', null))).toBe('');
  });
});

describe('sortByActivity', () => {
  it('cea mai recentă activitate prima, fără să modifice lista primită', () => {
    const input = [
      conv('vechi', '2026-12-01T10:00:00Z'),
      conv('nou', '2026-12-10T10:00:00Z'),
      conv('vechi-cu-mesaj', '2026-11-01T10:00:00Z', '2026-12-15T10:00:00Z'),
    ];
    expect(sortByActivity(input).map((c) => c.id)).toEqual(['vechi-cu-mesaj', 'nou', 'vechi']);
    expect(input.map((c) => c.id)).toEqual(['vechi', 'nou', 'vechi-cu-mesaj']);
  });

  it('egalitate: păstrează ordinea de intrare; datele invalide merg la coadă', () => {
    const input = [
      conv('fara-data', null),
      conv('a', '2026-12-10T10:00:00Z'),
      conv('b', '2026-12-10T10:00:00Z'),
    ];
    expect(sortByActivity(input).map((c) => c.id)).toEqual(['a', 'b', 'fara-data']);
  });
});

describe('collectLastMessageTimes', () => {
  it('ia ultimul mesaj din fiecare conversație', () => {
    expect(
      collectLastMessageTimes([
        { id: 'a', messages: [{ created_at: '2026-12-16T10:00:00Z' }] },
        { id: 'b', messages: [] },
        { id: 'c', messages: null },
        { id: 'd' },
      ]),
    ).toEqual({ a: '2026-12-16T10:00:00Z' });
  });

  it('păstrează valoarea mai nouă deja cunoscută (refresh în zbor cât a sosit un eveniment)', () => {
    expect(
      collectLastMessageTimes(
        [{ id: 'a', messages: [{ created_at: '2026-12-16T10:00:00Z' }] }],
        { a: '2026-12-16T10:05:00Z', z: '2026-12-16T09:00:00Z' },
      ),
    ).toEqual({ a: '2026-12-16T10:05:00Z', z: '2026-12-16T09:00:00Z' });
  });

  it('o valoare mai nouă din server o înlocuiește pe cea cunoscută', () => {
    expect(
      collectLastMessageTimes(
        [{ id: 'a', messages: [{ created_at: '2026-12-16T10:10:00Z' }] }],
        { a: '2026-12-16T10:05:00Z' },
      ),
    ).toEqual({ a: '2026-12-16T10:10:00Z' });
  });
});

describe('withLastMessageTimes', () => {
  it('completează last_message_at și păstrează rândurile neschimbate (aceeași referință)', () => {
    const untouched = conv('b', '2026-12-01T10:00:00Z', '2026-12-05T10:00:00Z');
    const rows = [conv('a', '2026-12-01T10:00:00Z'), untouched];
    const out = withLastMessageTimes(rows, {
      a: '2026-12-16T10:00:00Z',
      b: '2026-12-02T10:00:00Z',
    });
    expect(out[0].last_message_at).toBe('2026-12-16T10:00:00Z');
    expect(out[1]).toBe(untouched);
    expect(rows[0].last_message_at).toBeUndefined();
  });

  it('fără informație despre conversație, rămâne cum era', () => {
    const row = conv('a', '2026-12-01T10:00:00Z');
    expect(withLastMessageTimes([row], {})[0]).toBe(row);
  });
});

describe('applyIncomingMessage', () => {
  const rows = [
    conv('a', '2026-12-10T10:00:00Z', '2026-12-16T10:00:00Z'),
    conv('b', '2026-12-09T10:00:00Z', '2026-12-12T10:00:00Z'),
    conv('c', '2026-11-01T10:00:00Z'),
  ];

  it('mesaj nou: ora conversației devine ora mesajului, iar lista se reordonează', () => {
    const out = applyIncomingMessage(rows, {
      conversation_id: 'c',
      created_at: '2026-12-16T11:00:00.123456+00:00',
    });
    expect(out.known).toBe(true);
    expect(out.rows.map((r) => r.id)).toEqual(['c', 'a', 'b']);
    expect(conversationActivityAt(out.rows[0])).toBe('2026-12-16T11:00:00.123456+00:00');
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('eveniment mai vechi, dezordonat sau duplicat: aceeași listă, ora nu merge înapoi', () => {
    const older = applyIncomingMessage(rows, {
      conversation_id: 'a',
      created_at: '2026-12-15T10:00:00Z',
    });
    expect(older.known).toBe(true);
    expect(older.rows).toBe(rows);

    const duplicate = applyIncomingMessage(rows, {
      conversation_id: 'a',
      created_at: '2026-12-16T10:00:00Z',
    });
    expect(duplicate.rows).toBe(rows);
  });

  it('două evenimente în ordine inversă: câștigă cel mai nou', () => {
    const first = applyIncomingMessage(rows, {
      conversation_id: 'b',
      created_at: '2026-12-16T12:00:00Z',
    });
    const second = applyIncomingMessage(first.rows, {
      conversation_id: 'b',
      created_at: '2026-12-16T11:00:00Z',
    });
    expect(second.rows).toBe(first.rows);
    expect(conversationActivityAt(second.rows[0])).toBe('2026-12-16T12:00:00Z');
  });

  it('conversație necunoscută: lista neschimbată și semnal pentru reîncărcare', () => {
    const out = applyIncomingMessage(rows, {
      conversation_id: 'necunoscuta',
      created_at: '2026-12-16T11:00:00Z',
    });
    expect(out.known).toBe(false);
    expect(out.rows).toBe(rows);
  });

  it('created_at lipsă sau invalid: ignorat', () => {
    for (const created_at of [null, undefined, '', 'nu-e-data']) {
      const out = applyIncomingMessage(rows, { conversation_id: 'a', created_at });
      expect(out.known).toBe(true);
      expect(out.rows).toBe(rows);
    }
  });

  it('conversație cu created_at invalid: mesajul valid o repară', () => {
    const broken = [conv('x', null)];
    const out = applyIncomingMessage(broken, {
      conversation_id: 'x',
      created_at: '2026-12-16T11:00:00Z',
    });
    expect(conversationActivityAt(out.rows[0])).toBe('2026-12-16T11:00:00Z');
  });
});
