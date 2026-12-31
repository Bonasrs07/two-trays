import { describe, expect, it } from 'vitest';
import type { Change } from '../../shared/change';
import { orderOf } from '../../shared/order';

let count = 0;
type Body = Change extends infer C ? (C extends Change ? Omit<C, 'id' | 'table'> : never) : never;
const change = (body: Body): Change =>
  ({ id: `00000000-0000-4000-8000-${String(++count).padStart(12, '0')}`, table: '1', ...body }) as Change;

describe('rule 1: every portion counts, and a cancel removes only the portion the waiter saw', () => {
  it('keeps what both trays added', () => {
    const order = orderOf([
      change({ tray: 'A', kind: 'add', item: 'lemonade' }),
      change({ tray: 'B', kind: 'add', item: 'lemonade' }),
    ], '1');
    expect(order.lines).toMatchObject([{ item: 'lemonade', portions: [{ tray: 'A' }, { tray: 'B' }] }]);
    expect(order.total).toBe(900);
  });

  it('leaves the portion added on the other tray', () => {
    const seen = change({ tray: 'A', kind: 'add', item: 'soup' });
    const unseen = change({ tray: 'B', kind: 'add', item: 'soup' });
    const order = orderOf([seen, unseen, change({ tray: 'A', kind: 'cancel', portion: seen.id })], '1');
    expect(order.lines[0]?.portions.map((portion) => portion.id)).toEqual([unseen.id]);
  });

  it('cancels a portion once when both trays cancel it', () => {
    const one = change({ tray: 'A', kind: 'add', item: 'soup' });
    const two = change({ tray: 'A', kind: 'add', item: 'soup' });
    const order = orderOf([
      one, two,
      change({ tray: 'A', kind: 'cancel', portion: two.id }),
      change({ tray: 'B', kind: 'cancel', portion: two.id }),
    ], '1');
    expect(order.total).toBe(650);
  });
});

describe('rule 2: two notes both stay until someone picks', () => {
  const first = change({ tray: 'A', kind: 'note', text: 'Nut allergy', replaces: [] });
  const second = change({ tray: 'B', kind: 'note', text: 'In a hurry', replaces: [] });

  it('keeps both when neither waiter saw the other', () => {
    expect(orderOf([first, second], '1').notes.map((note) => note.text)).toEqual(['Nut allergy', 'In a hurry']);
  });

  it('keeps one after a waiter who saw both picks it', () => {
    const pick = change({ tray: 'B', kind: 'note', text: 'Nut allergy', replaces: [first.id, second.id] });
    expect(orderOf([first, second, pick], '1').notes).toMatchObject([{ ids: [pick.id], text: 'Nut allergy' }]);
  });

  it('counts the same note written twice as one', () => {
    const same = change({ tray: 'B', kind: 'note', text: 'Nut allergy', replaces: [] });
    expect(orderOf([first, same], '1').notes).toHaveLength(1);
  });
});

describe('rule 3: money that was taken stays, and the difference is shown', () => {
  const burger = change({ tray: 'A', kind: 'add', item: 'burger' });
  const paid = change({ tray: 'A', kind: 'pay', cents: 1400 });

  it('is settled when the money matches', () => {
    expect(orderOf([burger, paid], '1')).toMatchObject({ paid: 1400, due: 0 });
  });

  it('shows what is left when the other tray added something', () => {
    const cake = change({ tray: 'B', kind: 'add', item: 'cake' });
    expect(orderOf([burger, paid, cake], '1').due).toBe(700);
  });

  it('shows what to give back when both trays took the money', () => {
    const again = change({ tray: 'B', kind: 'pay', cents: 1400 });
    expect(orderOf([burger, paid, again], '1').due).toBe(-1400);
    const back = change({ tray: 'B', kind: 'pay', cents: -1400 });
    expect(orderOf([burger, paid, again, back], '1').due).toBe(0);
  });
});

it('gives the same order whatever sequence the changes arrive in', () => {
  // A small generator with a fixed seed, so a failure repeats.
  let seed = 7;
  const random = (below: number): number => (seed = (seed * 48271) % 2147483647) % below;
  const shuffle = <T,>(list: T[]): T[] => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = random(i + 1);
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy;
  };

  for (let round = 0; round < 200; round++) {
    const changes: Change[] = [];
    for (let step = 0; step < 25; step++) {
      const tray = random(2) === 0 ? 'A' : 'B';
      const adds = changes.filter((entry) => entry.kind === 'add');
      const notes = changes.filter((entry) => entry.kind === 'note');
      const choice = random(5);
      if (choice === 1 && adds.length > 0) changes.push(change({ tray, kind: 'cancel', portion: adds[random(adds.length)]!.id }));
      else if (choice === 2) changes.push(change({ tray, kind: 'note', text: random(2) ? 'Nut allergy' : 'In a hurry', replaces: notes.filter(() => random(2) === 0).map((note) => note.id) }));
      else if (choice === 3) changes.push(change({ tray, kind: 'pay', cents: 100 * (1 + random(20)) }));
      else changes.push(change({ tray, kind: 'add', item: random(2) ? 'soup' : 'cake' }));
    }
    const twice = [...changes, ...changes.slice(0, 5)];
    expect(orderOf(shuffle(twice), '1')).toEqual(orderOf(changes, '1'));
  }
});

it('keeps tables apart', () => {
  const other = { ...change({ tray: 'A', kind: 'add', item: 'soup' }), table: '2' } as Change;
  expect(orderOf([other], '1').lines).toEqual([]);
});
