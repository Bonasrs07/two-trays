import type { IDBPDatabase } from 'idb';
import { openDB } from 'idb';
import type { SyncAnswer } from '../server/sync';
import type { Change } from '../shared/change';

const BATCH = 100;

type Saved = { id: string; change: Change; sent: boolean };
/** A change without the parts that the tray fills in. */
type Fresh<C = Change> = C extends Change ? Omit<C, 'id' | 'tray'> : never;
type Trouble = 'no connection' | 'full' | 'refused';

/**
 * One tray: what it knows, what it still has to send, and the exchange with the server.
 *
 * Every change is saved in the browser's own database first and shown at once. Sending comes
 * later, whenever there is a connection, so nothing a waiter does ever waits for the network.
 */
export class Tray {
  trouble: Trouble | null = null;
  /** Counts up on every difference, so React knows when to draw again. */
  version = 0;
  private listeners = new Set<() => void>();
  private running: Promise<void> | null = null;

  private constructor(
    readonly shop: string,
    readonly name: string,
    private readonly db: IDBPDatabase,
    private readonly saved: Map<string, Saved>,
    private cursor: number,
    private isConnected: boolean,
    private readonly send: typeof fetch,
  ) {}

  static async open(shop: string, name: string, send: typeof fetch = (...args) => fetch(...args)): Promise<Tray> {
    const db = await openDB(`two-trays:${shop}:${name}`, 1, {
      upgrade(fresh) {
        fresh.createObjectStore('changes', { keyPath: 'id' });
        fresh.createObjectStore('about');
      },
    });
    const saved = new Map(((await db.getAll('changes')) as Saved[]).map((entry) => [entry.id, entry]));
    const cursor = ((await db.get('about', 'cursor')) as number | undefined) ?? 0;
    const connected = ((await db.get('about', 'connected')) as boolean | undefined) ?? true;
    return new Tray(shop, name, db, saved, cursor, connected, send);
  }

  get changes(): Change[] {
    return [...this.saved.values()].map((entry) => entry.change);
  }

  get waiting(): number {
    return this.unsent().length;
  }

  get connected(): boolean {
    return this.isConnected;
  }

  isSent(id: string): boolean {
    return this.saved.get(id)?.sent ?? false;
  }

  /** The demo's Wi-Fi switch. A real tray would only listen to the browser. */
  async setConnected(connected: boolean): Promise<void> {
    this.isConnected = connected;
    this.trouble = null;
    this.changed();
    await this.db.put('about', connected, 'connected');
  }

  async record(fresh: Fresh): Promise<void> {
    const change = { ...fresh, id: crypto.randomUUID(), tray: this.name } as Change;
    const entry: Saved = { id: change.id, change, sent: false };
    await this.db.put('changes', entry);
    this.saved.set(entry.id, entry);
    this.changed();
  }

  /** Sends what is waiting and collects what is new. Two calls at once share one exchange. */
  sync(): Promise<void> {
    if (!this.isConnected) return Promise.resolve();
    this.running ??= this.exchange().finally(() => (this.running = null));
    return this.running;
  }

  private async exchange(): Promise<void> {
    for (;;) {
      const batch = this.unsent().slice(0, BATCH);
      let response: Response;
      let answer: SyncAnswer;
      try {
        response = await this.send('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ shop: this.shop, cursor: this.cursor, changes: batch.map((entry) => entry.change) }),
        });
        if (!response.ok) return this.stop(response.status === 429 ? 'full' : response.status < 500 ? 'refused' : 'no connection');
        answer = (await response.json()) as SyncAnswer;
      } catch {
        // The answer may be lost after the server stored the batch. The batch stays unsent and goes
        // again next time, and the server skips what it already has.
        return this.stop('no connection');
      }
      await this.keep(batch, answer);
      if (!answer.more && batch.length < BATCH) return;
    }
  }

  /** Writes the answer in one transaction: a tray that closes halfway keeps all of it or none. */
  private async keep(batch: Saved[], answer: SyncAnswer): Promise<void> {
    const entries = [...batch.map((entry) => entry.change), ...answer.changes].map(
      (change): Saved => ({ id: change.id, change, sent: true }),
    );
    if (entries.length > 0) {
      const write = this.db.transaction(['changes', 'about'], 'readwrite');
      for (const entry of entries) void write.objectStore('changes').put(entry);
      void write.objectStore('about').put(answer.cursor, 'cursor');
      await write.done;
      for (const entry of entries) this.saved.set(entry.id, entry);
      this.cursor = answer.cursor;
    }
    if (entries.length > 0 || this.trouble) {
      this.trouble = null;
      this.changed();
    }
  }

  private unsent(): Saved[] {
    return [...this.saved.values()].filter((entry) => !entry.sent);
  }

  private stop(trouble: Trouble): void {
    if (this.trouble === trouble) return;
    this.trouble = trouble;
    this.changed();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private changed(): void {
    this.version++;
    for (const listener of this.listeners) listener();
  }
}
