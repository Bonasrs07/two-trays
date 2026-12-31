import type { Change } from './change';
import { MENU, priceOf } from './menu';
import type { ItemId, NoteText, TableId } from './menu';

export type Portion = { id: string; tray: string };
export type Line = { item: ItemId; portions: Portion[] };
/** Two waiters can write the same note. It shows once, and `ids` lists every change behind it. */
export type Note = { text: NoteText; ids: string[]; trays: string[] };

export type Order = {
  lines: Line[];
  /** More than one means that the trays disagreed and nobody has picked yet. */
  notes: Note[];
  total: number;
  paid: number;
  /** Above zero: still to pay. Below zero: to give back. */
  due: number;
};

const byId = (a: { id: string }, b: { id: string }): number => (a.id < b.id ? -1 : 1);

/**
 * Works the order out from everything that happened at one table.
 *
 * This is the only place that knows the conflict rules, and both trays run it. The result does
 * not depend on the sequence of the changes, so two trays that hold the same changes always show
 * the same order.
 */
export function orderOf(changes: Iterable<Change>, table: TableId): Order {
  // A map by id, so the same change arriving twice counts once.
  const known = new Map<string, Change>();
  for (const change of changes) if (change.table === table) known.set(change.id, change);
  const all = [...known.values()].sort(byId);

  // Rule 1. A cancel names one portion. Portions that the waiter did not see are not named, so they stay.
  const cancelled = new Set(all.flatMap((change) => (change.kind === 'cancel' ? [change.portion] : [])));
  const lines = MENU.map(({ id: item }): Line => ({
    item,
    portions: all
      .filter((change) => change.kind === 'add' && change.item === item && !cancelled.has(change.id))
      .map(({ id, tray }) => ({ id, tray })),
  })).filter((line) => line.portions.length > 0);

  // Rule 2. A note replaces only the notes its writer saw. Written apart, both stay.
  const replaced = new Set(all.flatMap((change) => (change.kind === 'note' ? change.replaces : [])));
  const notes: Note[] = [];
  for (const change of all) {
    if (change.kind !== 'note' || replaced.has(change.id)) continue;
    const same = notes.find((note) => note.text === change.text);
    if (same) {
      same.ids.push(change.id);
      if (!same.trays.includes(change.tray)) same.trays.push(change.tray);
    } else notes.push({ text: change.text, ids: [change.id], trays: [change.tray] });
  }

  // Rule 3. Money that a waiter took is a fact. It is added up, and the difference is shown.
  const total = lines.reduce((sum, line) => sum + priceOf(line.item) * line.portions.length, 0);
  const paid = all.reduce((sum, change) => sum + (change.kind === 'pay' ? change.cents : 0), 0);

  return { lines, notes, total, paid, due: total - paid };
}
