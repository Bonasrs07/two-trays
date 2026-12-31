import { MENU, NOTES, TABLES, money } from '../shared/menu';
import type { NoteText, TableId } from '../shared/menu';
import type { Order } from '../shared/order';
import { orderOf } from '../shared/order';
import type { Tray } from './tray';
import { useSync, useTray } from './useTray';

type Props = { tray: Tray; table: TableId; onTable: (table: TableId) => void };

export function TrayView({ tray, table, onTable }: Props) {
  useTray(tray);
  useSync(tray);
  const order = orderOf(tray.changes, table);
  const heading = `tray-${tray.name}`;

  return (
    <section className={`tray tray-${tray.name}`} aria-labelledby={heading}>
      <header>
        <h2 id={heading}>Tray {tray.name}</h2>
        <button
          role="switch"
          className="wifi"
          aria-checked={tray.connected}
          aria-label={`Wi-Fi of tray ${tray.name}`}
          onClick={() => void tray.setConnected(!tray.connected)}
        >
          <WifiIcon on={tray.connected} />
          <span aria-hidden="true">{tray.connected ? 'Wi-Fi on' : 'Wi-Fi off'}</span>
          <span className="knob" aria-hidden="true" />
        </button>
        <p className="state">{describe(tray)}</p>
      </header>

      <div className="check">
        <div className="tables" role="group" aria-label="Table">
          {TABLES.map((name) => (
            <button key={name} aria-pressed={name === table} onClick={() => onTable(name)}>
              Table {name}
            </button>
          ))}
        </div>
        <Lines tray={tray} table={table} order={order} />
        <Notes tray={tray} table={table} order={order} />
        <Bill tray={tray} table={table} order={order} />
      </div>
    </section>
  );
}

function describe(tray: Tray): string {
  const count = tray.waiting;
  const kept = count === 0 ? 'Nothing to send' : count === 1 ? '1 change saved here, not sent' : `${count} changes saved here, not sent`;
  if (!tray.connected) return `Offline. ${kept}.`;
  if (tray.trouble === 'full') return 'This demo shop is full. Press Start over for a new one.';
  if (tray.trouble === 'refused') return 'The server refused a change. Press Start over for a new shop.';
  if (tray.trouble === 'no connection') return `The server cannot be reached. ${kept}. Trying again.`;
  return count === 0 ? 'Online. Everything is sent.' : 'Online. Sending.';
}

type PartProps = { tray: Tray; table: TableId; order: Order };

function Lines({ tray, table, order }: PartProps) {
  return (
    <ul className="lines">
      {MENU.map(({ id, name, cents }) => {
        const portions = order.lines.find((line) => line.item === id)?.portions ?? [];
        const last = portions.at(-1);
        return (
          <li key={id} className={last ? '' : 'none'}>
            <button
              aria-label={`Cancel one ${name}`}
              disabled={!last}
              onClick={() => last && void tray.record({ kind: 'cancel', table, portion: last.id })}
            >
              <Sign />
            </button>
            <output aria-label={`${name}, portions`}>{portions.length}</output>
            <button aria-label={`Add one ${name}`} onClick={() => void tray.record({ kind: 'add', table, item: id })}>
              <Sign plus />
            </button>
            <span className="dish">
              {name}
              <span className="portions">
                {portions.map((portion) => (
                  <Origin key={portion.id} tray={portion.tray} sent={tray.isSent(portion.id)} />
                ))}
              </span>
            </span>
            <span className="amount">{money(cents * Math.max(portions.length, 1))}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Pencil until the server has it, ink afterwards. */
export function Origin({ tray, sent }: { tray: string; sent: boolean }) {
  const label = `Added on tray ${tray}${sent ? '' : ', not sent yet'}`;
  return (
    <span className={`origin from-${tray} ${sent ? 'ink' : 'pencil'}`} title={label}>
      <span aria-hidden="true">{tray}</span>
      <span className="hidden">{label}</span>
    </span>
  );
}

function Notes({ tray, table, order: { notes } }: PartProps) {
  const seen = notes.flatMap((note) => note.ids);
  const write = (text: NoteText): void => void tray.record({ kind: 'note', table, text, replaces: seen });
  const id = `note-${tray.name}`;

  if (notes.length > 1) {
    return (
      <div className="notes clash" role="group" aria-label="Two notes">
        <p>These notes were written on trays that could not see each other. Which one stays?</p>
        {notes.map((note) => (
          <button key={note.text} onClick={() => write(note.text)}>
            {note.text}
            {note.trays.map((name) => (
              <Origin key={name} tray={name} sent={note.ids.every((change) => tray.isSent(change))} />
            ))}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="notes">
      <label htmlFor={id}>Note</label>
      <select id={id} value={notes[0]?.text ?? ''} onChange={(event) => write(event.target.value as NoteText)}>
        <option value="" disabled>
          None
        </option>
        {NOTES.map((text) => (
          <option key={text}>{text}</option>
        ))}
      </select>
    </div>
  );
}

function Bill({ tray, table, order: { total, paid, due } }: PartProps) {
  const settle = (): void => void tray.record({ kind: 'pay', table, cents: due });
  return (
    <div className="bill">
      <dl>
        <div>
          <dt>Total</dt>
          <dd>{money(total)}</dd>
        </div>
        {paid !== 0 && (
          <div>
            <dt>Taken</dt>
            <dd>{money(paid)}</dd>
          </div>
        )}
      </dl>
      {due > 0 && paid > 0 && <p>The order grew after the money was taken. {money(due)} is left to pay.</p>}
      {due < 0 && <p>More was taken than the order costs. {money(-due)} has to go back.</p>}
      {due === 0 && paid > 0 ? (
        <p className="paid">Paid in full</p>
      ) : (
        <button className="main" disabled={due === 0} onClick={settle}>
          {due < 0 ? `Give back ${money(-due)}` : due === 0 ? 'Nothing to pay' : `Take ${money(due)}`}
        </button>
      )}
    </div>
  );
}

function Sign({ plus = false }: { plus?: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d={plus ? 'M3 8h10M8 3v10' : 'M3 8h10'} />
    </svg>
  );
}

function WifiIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2.5 9a14 14 0 0 1 19 0M6 13a9 9 0 0 1 12 0M9.5 17a4 4 0 0 1 5 0" />
      {!on && <path d="M4 3l16 18" />}
    </svg>
  );
}
