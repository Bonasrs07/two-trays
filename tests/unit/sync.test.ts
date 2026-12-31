import 'fake-indexeddb/auto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import type { Env } from '../../server/sync';
import { answer } from '../../server/sync';
import { orderOf } from '../../shared/order';
import { Tray } from '../../web/tray';

// The real server code on Cloudflare's local D1, and two real trays. Only the network is replaced.
let platform: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let shop: string;
let a: Tray;
let b: Tray;

const send: typeof fetch = async (url, init) => answer(new Request(new URL(String(url), 'http://demo.test'), init), platform.env);
const total = (tray: Tray): number => orderOf(tray.changes, '1').total;
const settle = async (): Promise<void> => {
  for (const tray of [a, b, a]) await tray.sync();
};

beforeAll(async () => {
  platform = await getPlatformProxy<Env>({ persist: false });
  const sql = await readFile('migrations/0001_two_trays.sql', 'utf8');
  for (const statement of sql.replace(/--.*$/gm, '').split(';').filter((part) => part.trim())) {
    await platform.env.DB.prepare(statement).run();
  }
});
afterAll(() => platform.dispose());

beforeEach(async () => {
  shop = crypto.randomUUID();
  a = await Tray.open(shop, 'A', send);
  b = await Tray.open(shop, 'B', send);
});

it('ends equal after both trays worked without a connection', async () => {
  await a.record({ kind: 'add', table: '1', item: 'soup' });
  await settle();
  expect(total(b)).toBe(650);

  await a.setConnected(false);
  await b.setConnected(false);
  await a.record({ kind: 'add', table: '1', item: 'burger' });
  await a.record({ kind: 'pay', table: '1', cents: 2050 });
  await b.record({ kind: 'add', table: '1', item: 'cake' });
  await settle();
  expect([total(a), total(b)]).toEqual([2050, 1350]);

  await a.setConnected(true);
  await b.setConnected(true);
  await settle();
  expect(orderOf(a.changes, '1')).toEqual(orderOf(b.changes, '1'));
  expect(orderOf(a.changes, '1')).toMatchObject({ total: 2750, paid: 2050, due: 700 });
  expect([a.waiting, b.waiting]).toEqual([0, 0]);
});

it('stores a change once when the answer is lost and the tray sends it again', async () => {
  const lossy = await Tray.open(shop, 'C', async (...args) => {
    await send(...args);
    throw new TypeError('connection lost');
  });
  await lossy.record({ kind: 'add', table: '1', item: 'soup' });
  await lossy.sync();
  expect(lossy).toMatchObject({ waiting: 1, trouble: 'no connection' });

  const again = await Tray.open(shop, 'C', send);
  expect(again.waiting).toBe(1);
  await again.sync();
  await b.sync();
  expect(again.waiting).toBe(0);
  expect(total(b)).toBe(650);
  const rows = await platform.env.DB.prepare('SELECT count(*) AS n FROM changes WHERE shop = ?').bind(shop).first('n');
  expect(rows).toBe(1);
});

it('keeps unsent changes when the tray is closed and opened again', async () => {
  await a.setConnected(false);
  await a.record({ kind: 'add', table: '1', item: 'burger' });
  const reopened = await Tray.open(shop, 'A', send);
  expect(total(reopened)).toBe(1400);
  expect(reopened.waiting).toBe(1);
});

it('keeps what it received, and asks only for what is new', async () => {
  await a.record({ kind: 'add', table: '1', item: 'burger' });
  await a.sync();
  await b.sync();
  const received: number[] = [];
  const reopened = await Tray.open(shop, 'B', async (...args) => {
    const response = await send(...args);
    received.push(((await response.clone().json()) as { changes: unknown[] }).changes.length);
    return response;
  });
  expect(total(reopened)).toBe(1400);
  await reopened.sync();
  expect(received).toEqual([0]);
});

it('does not lose a change made while an answer is on its way', async () => {
  const slow: Tray = await Tray.open(shop, 'D', async (...args) => {
    const response = await send(...args);
    await slow.record({ kind: 'add', table: '1', item: 'cake' });
    return response;
  });
  await slow.record({ kind: 'add', table: '1', item: 'soup' });
  await slow.sync();
  expect(slow.waiting).toBe(1);
  expect(total(slow)).toBe(1350);
});

it('reads a long history in pages', async () => {
  for (let i = 0; i < 230; i++) await a.record({ kind: 'add', table: '1', item: 'soup' });
  await a.sync();
  await b.sync();
  expect(b.changes.length).toBe(230);
});

it('does not mix two shops', async () => {
  const elsewhere = await Tray.open(crypto.randomUUID(), 'B', send);
  await a.record({ kind: 'add', table: '1', item: 'soup' });
  await a.sync();
  await elsewhere.sync();
  expect(elsewhere.changes).toEqual([]);
});

const post = (body: unknown): Promise<Response> =>
  send('/api/sync', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

it.each([
  ['text that is not JSON', '{'],
  ['no shop', { cursor: 0, changes: [] }],
  ['a dish that is not on the menu', { cursor: 0, changes: [{ id: crypto.randomUUID(), tray: 'A', table: '1', kind: 'add', item: 'caviar' }] }],
  ['half a cent', { cursor: 0, changes: [{ id: crypto.randomUUID(), tray: 'A', table: '1', kind: 'pay', cents: 0.5 }] }],
  ['free text in a note', { cursor: 0, changes: [{ id: crypto.randomUUID(), tray: 'A', table: '1', kind: 'note', text: 'hello', replaces: [] }] }],
])('refuses %s', async (name, body) => {
  const withShop = typeof body === 'object' && name !== 'no shop' ? { shop, ...body } : body;
  expect((await post(withShop)).status).toBe(400);
});

it('stops accepting changes when one shop reaches its limit', async () => {
  const change = (): unknown => ({ id: crypto.randomUUID(), tray: 'A', table: '1', kind: 'add', item: 'soup' });
  for (let i = 0; i < 4; i++) {
    expect((await post({ shop, cursor: 0, changes: Array.from({ length: 100 }, change) })).status).toBe(200);
  }
  expect((await post({ shop, cursor: 0, changes: [change()] })).status).toBe(429);
});

it('deletes changes older than a day when a new shop opens', async () => {
  await a.record({ kind: 'add', table: '1', item: 'soup' });
  await a.sync();
  await platform.env.DB.prepare('UPDATE changes SET created_at = created_at - 90000000 WHERE shop = ?').bind(shop).run();
  await (await Tray.open(crypto.randomUUID(), 'A', send)).sync();
  const left = await platform.env.DB.prepare('SELECT count(*) AS n FROM changes WHERE shop = ?').bind(shop).first('n');
  expect(left).toBe(0);
});
