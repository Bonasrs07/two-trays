import { Tray } from './tray';

/** Each visitor gets an own shop, so nobody sees somebody else's orders. The address holds it. */
export type Shop = { id: string; trays: Tray[] };

const KEPT_FOR = 20 * 60 * 60 * 1000; // The server deletes a shop after a day.

function rememberedShop(): string | null {
  try {
    const { id, at } = JSON.parse(localStorage.getItem('two-trays:shop') ?? '{}') as { id?: string; at?: number };
    return id && at && Date.now() - at < KEPT_FOR ? id : null;
  } catch {
    return null;
  }
}

/** Opens the shop in the address, or the last one, or a new one. `?tray=C` opens a single tray. */
export async function openShop(fresh = false): Promise<Shop> {
  const address = new URL(location.href);
  const single = address.searchParams.get('tray')?.match(/^[C-Z]$/)?.[0];
  const known = address.searchParams.get('shop')?.match(/^[0-9a-f-]{36}$/)?.[0] ?? rememberedShop();
  const id = !fresh && known ? known : crypto.randomUUID();

  if (id !== known) {
    try {
      localStorage.setItem('two-trays:shop', JSON.stringify({ id, at: Date.now() }));
    } catch {
      // Storage can be switched off. The address below is enough.
    }
  }
  address.searchParams.set('shop', id);
  history.replaceState(null, '', address);
  return { id, trays: await Promise.all((single ? [single] : ['A', 'B']).map((name) => Tray.open(id, name))) };
}

/** The situation that all three rules are about, left just before the trays reconnect. */
export async function playExample({ trays: [a, b] }: Shop): Promise<void> {
  if (!a || !b) return;
  await a.record({ kind: 'add', table: '1', item: 'burger' });
  await a.record({ kind: 'add', table: '1', item: 'lemonade' });
  await a.sync();
  await b.sync();
  await Promise.all([a.setConnected(false), b.setConnected(false)]);

  await a.record({ kind: 'note', table: '1', text: 'Nut allergy', replaces: [] });
  await a.record({ kind: 'pay', table: '1', cents: 1850 });
  await b.record({ kind: 'add', table: '1', item: 'lemonade' });
  await b.record({ kind: 'add', table: '1', item: 'cake' });
  await b.record({ kind: 'note', table: '1', text: 'In a hurry', replaces: [] });
}
