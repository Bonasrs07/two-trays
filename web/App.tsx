import { useEffect, useState } from 'react';
import { orderOf } from '../shared/order';
import { TABLES } from '../shared/menu';
import type { TableId } from '../shared/menu';
import { openShop, playExample } from './shop';
import type { Shop } from './shop';
import type { Tray } from './tray';
import { Origin, TrayView } from './TrayView';
import { useTray } from './useTray';

export function App() {
  const [shop, setShop] = useState<Shop | null>(null);
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    openShop().then(setShop, () => setProblem(true));
  }, []);

  const start = async (example: boolean): Promise<void> => {
    const next = await openShop(true);
    if (example) await playExample(next);
    setShop(next);
  };

  return (
    <>
      <header className="top">
        <h1>Two Trays</h1>
        <p>
          A demo with an invented canteen. Two waiters take orders without a connection. When it comes back, both trays
          show the same order.
        </p>
      </header>
      <main>
        {problem && <p className="problem">This browser does not let the page store data, and the trays need that to work.</p>}
        {shop && <Canteen key={shop.id} shop={shop} onStart={start} />}
        <Rules />
      </main>
      <footer>
        <p>This demo runs on Cloudflare. For production apps I use Supabase and Vercel.</p>
        <p>
          The server deletes every order after a day. <a href="https://github.com/Bonasrs07/two-trays">Read the code</a>
        </p>
      </footer>
    </>
  );
}

function Canteen({ shop, onStart }: { shop: Shop; onStart: (example: boolean) => Promise<void> }) {
  const [table, setTable] = useState<TableId>('1');
  const [first, second] = shop.trays;
  return (
    <>
      {first && second && <Compare a={first} b={second} shop={shop.id} onStart={onStart} />}
      <div className={second ? 'trays' : 'trays one'}>
        {shop.trays.map((tray) => (
          <TrayView key={tray.name} tray={tray} table={table} onTable={setTable} />
        ))}
      </div>
      <p className="legend">
        The letter on a dish is the tray that added it: <Origin tray="A" sent={false} /> saved on that tray only,{' '}
        <Origin tray="A" sent /> stored on the server.
      </p>
    </>
  );
}

type CompareProps = { a: Tray; b: Tray; shop: string; onStart: (example: boolean) => Promise<void> };

function Compare({ a, b, shop, onStart }: CompareProps) {
  useTray(a);
  useTray(b);
  const same = TABLES.every(
    (table) => JSON.stringify(orderOf(a.changes, table)) === JSON.stringify(orderOf(b.changes, table)),
  );
  const offline = [a, b].filter((tray) => !tray.connected);

  const reconnect = async (): Promise<void> => {
    await Promise.all(offline.map((tray) => tray.setConnected(true)));
    for (const tray of [a, b, a]) await tray.sync();
  };

  return (
    <section className="compare" aria-label="Compare the trays">
      <p role="status">
        {same ? 'Both trays show the same orders.' : 'The trays show different orders.'}
      </p>
      <div className="actions">
        {offline.length > 0 ? (
          <button className="main" onClick={() => void reconnect()}>
            {offline.length === 2 ? 'Reconnect both trays' : `Reconnect tray ${offline[0]!.name}`}
          </button>
        ) : (
          <button className="main" onClick={() => void onStart(true)}>
            Play the example
          </button>
        )}
        <button onClick={() => void onStart(false)}>Start over</button>
        <a href={`/?shop=${shop}&tray=C`} target="_blank" rel="noreferrer">
          Open a third tray, here or on a phone
        </a>
      </div>
    </section>
  );
}

function Rules() {
  return (
    <section className="rules">
      <h2>When the trays disagree</h2>
      <dl>
        <div>
          <dt>Dishes are counted one by one</dt>
          <dd>What both waiters added stays. A cancel removes only the portion that waiter could see.</dd>
        </div>
        <div>
          <dt>Notes wait for a person</dt>
          <dd>Two notes written apart both stay on the order until a waiter picks one. No note disappears by itself.</dd>
        </div>
        <div>
          <dt>Money taken stays taken</dt>
          <dd>Payments are added up. If the order changed meanwhile, the tray shows what is left to pay or to give back.</dd>
        </div>
      </dl>
    </section>
  );
}
