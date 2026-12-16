export interface ActivityConversation {
  created_at: string | null;
  last_message_at?: string | null;
}

export interface IncomingMessageStamp {
  conversation_id: string;
  created_at: string | null | undefined;
}

export interface LastMessageRow {
  id: string;
  messages?: { created_at: string | null }[] | null;
}

export function timestampMs(value: string | null | undefined): number {
  if (!value) return Number.NaN;
  return new Date(value).getTime();
}

export function laterTimestamp(
  a: string | null | undefined,
  b: string | null | undefined,
): string | null {
  const ma = timestampMs(a);
  const mb = timestampMs(b);
  if (Number.isNaN(ma) && Number.isNaN(mb)) return null;
  if (Number.isNaN(ma)) return b ?? null;
  if (Number.isNaN(mb)) return a ?? null;
  return mb > ma ? (b ?? null) : (a ?? null);
}

export function conversationActivityAt(conv: ActivityConversation): string {
  return laterTimestamp(conv.last_message_at, conv.created_at) ?? conv.created_at ?? '';
}

function activityMs(conv: ActivityConversation): number {
  const ms = timestampMs(conversationActivityAt(conv));
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
}

export function sortByActivity<T extends ActivityConversation>(rows: readonly T[]): T[] {
  return rows
    .map((row, index) => ({ row, index, ms: activityMs(row) }))
    .sort((a, b) => (a.ms === b.ms ? a.index - b.index : b.ms > a.ms ? 1 : -1))
    .map((entry) => entry.row);
}

export function collectLastMessageTimes(
  rows: readonly LastMessageRow[],
  known: Readonly<Record<string, string>> = {},
): Record<string, string> {
  const result: Record<string, string> = { ...known };
  for (const row of rows) {
    const later = laterTimestamp(result[row.id], row.messages?.[0]?.created_at);
    if (later) result[row.id] = later;
  }
  return result;
}

export function withLastMessageTimes<T extends ActivityConversation & { id: string }>(
  rows: readonly T[],
  lastById: Readonly<Record<string, string | null | undefined>>,
): T[] {
  return rows.map((row) => {
    const later = laterTimestamp(row.last_message_at, lastById[row.id]);
    if (later === null || later === (row.last_message_at ?? null)) return row;
    return { ...row, last_message_at: later };
  });
}

export function applyIncomingMessage<T extends ActivityConversation & { id: string }>(
  rows: readonly T[],
  message: IncomingMessageStamp,
): { rows: readonly T[]; known: boolean } {
  const at = rows.findIndex((row) => row.id === message.conversation_id);
  if (at === -1) return { rows, known: false };
  const incomingMs = timestampMs(message.created_at);
  if (Number.isNaN(incomingMs) || incomingMs <= activityMs(rows[at])) {
    return { rows, known: true };
  }
  const next = rows.slice();
  next[at] = { ...rows[at], last_message_at: message.created_at };
  return { rows: sortByActivity(next), known: true };
}
