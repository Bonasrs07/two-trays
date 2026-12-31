import type { D1Database } from '@cloudflare/workers-types';
import type { Change } from '../shared/change';
import { readChange } from '../shared/change';

export type Env = { DB: D1Database };

/** What a tray sends: everything it has not sent yet, and the last row it knows. */
export type SyncRequest = { shop: string; cursor: number; changes: Change[] };
/** What it gets back: the rows after that one, its own included. */
export type SyncAnswer = { changes: Change[]; cursor: number; more: boolean };

export const BATCH = 100;
const PAGE = 200;
/** The demo is public, so it has limits. A real shop would have an account instead. */
const PER_SHOP = 400;
const IN_ALL = 50_000;
const DAY = 24 * 60 * 60 * 1000;

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

function read(body: unknown): SyncRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { shop, cursor, changes } = body as Record<string, unknown>;
  if (typeof shop !== 'string' || !/^[0-9a-f-]{36}$/.test(shop)) return null;
  if (typeof cursor !== 'number' || !Number.isSafeInteger(cursor) || cursor < 0) return null;
  if (!Array.isArray(changes) || changes.length > BATCH) return null;
  const clean = changes.map(readChange);
  return clean.includes(null) ? null : { shop, cursor, changes: clean as Change[] };
}

export async function answer(request: Request, env: Env): Promise<Response> {
  if (new URL(request.url).pathname !== '/api/sync') return json({ error: 'Not found' }, 404);
  if (request.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const text = await request.text();
  let input: SyncRequest | null = null;
  try {
    if (text.length <= 100_000) input = read(JSON.parse(text));
  } catch {
    // Not JSON: refused below with everything else that cannot be read.
  }
  if (!input) return json({ error: 'The changes could not be read' }, 400);

  const { shop, cursor, changes } = input;
  if (changes.length > 0 && !(await hasRoom(env.DB, shop, changes.length))) {
    return json({ error: 'This demo shop is full' }, 429);
  }
  if (cursor === 0 && changes.length === 0) await deleteOld(env.DB);

  // The id is unique, so a change that was already stored is skipped. That makes sending again safe.
  const insert = env.DB.prepare('INSERT OR IGNORE INTO changes (id, shop, body, created_at) VALUES (?, ?, ?, ?)');
  const select = env.DB.prepare('SELECT seq, body FROM changes WHERE shop = ? AND seq > ? ORDER BY seq LIMIT ?');
  const results = await env.DB.batch<{ seq: number; body: string }>([
    ...changes.map((change) => insert.bind(change.id, shop, JSON.stringify(change), Date.now())),
    select.bind(shop, cursor, PAGE),
  ]);

  const rows = results.at(-1)!.results;
  return json({
    changes: rows.map((row) => JSON.parse(row.body) as Change),
    cursor: rows.at(-1)?.seq ?? cursor,
    more: rows.length === PAGE,
  } satisfies SyncAnswer);
}

async function hasRoom(db: D1Database, shop: string, extra: number): Promise<boolean> {
  const row = await db
    .prepare('SELECT (SELECT count(*) FROM changes WHERE shop = ?) AS here, (SELECT max(seq) FROM changes) - (SELECT min(seq) FROM changes) AS spread')
    .bind(shop)
    .first<{ here: number; spread: number | null }>();
  return (row?.here ?? 0) + extra <= PER_SHOP && (row?.spread ?? 0) < IN_ALL;
}

/** Looks only at the oldest rows, so the cost stays the same however large the table is. */
async function deleteOld(db: D1Database): Promise<void> {
  await db
    .prepare('DELETE FROM changes WHERE seq IN (SELECT seq FROM changes ORDER BY seq LIMIT 1000) AND created_at < ?')
    .bind(Date.now() - DAY)
    .run();
}
