import { MENU, NOTES, TABLES } from './menu';
import type { ItemId, NoteText, TableId } from './menu';

/** What a waiter did. A change says what happened, never what the order looks like afterwards. */
export type Change = { id: string; tray: string; table: TableId } & (
  | { kind: 'add'; item: ItemId }
  | { kind: 'cancel'; portion: string }
  | { kind: 'note'; text: NoteText; replaces: string[] }
  /** Money that changed hands. Below zero is money given back. */
  | { kind: 'pay'; cents: number }
);

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value);

const ID = /^[0-9a-f-]{36}$/;
const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

/** Returns a clean copy with only the known fields, or null. The server stores nothing else. */
export function readChange(input: unknown): Change | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as Record<string, unknown>;
  const { id, tray, table } = raw;
  if (!isId(id) || typeof tray !== 'string' || !/^[A-Z]$/.test(tray) || !isOneOf(TABLES, table)) return null;
  const base = { id, tray, table };

  switch (raw['kind']) {
    case 'add': {
      const item = raw['item'];
      return isOneOf(MENU.map((entry) => entry.id), item) ? { ...base, kind: 'add', item } : null;
    }
    case 'cancel':
      return isId(raw['portion']) ? { ...base, kind: 'cancel', portion: raw['portion'] } : null;
    case 'note': {
      const { text, replaces } = raw;
      if (!isOneOf(NOTES, text) || !Array.isArray(replaces) || replaces.length > 20 || !replaces.every(isId)) return null;
      return { ...base, kind: 'note', text, replaces };
    }
    case 'pay': {
      const cents = raw['cents'];
      const valid = typeof cents === 'number' && Number.isInteger(cents) && cents !== 0 && Math.abs(cents) <= 1_000_000;
      return valid ? { ...base, kind: 'pay', cents } : null;
    }
    default:
      return null;
  }
}
