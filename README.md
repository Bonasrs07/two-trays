# Two Trays

**Demo with invented data:** two waiters take orders without a connection, reconnect, and both trays end up with the same order.

**[Open the live demo](https://two-trays.pages.dev)**

![Two trays offline: tray A took the payment while tray B added a lemonade and a cake](docs/screenshot.png)

Press **Play the example**. Both trays lose the connection. On tray A the guest pays, on tray B another waiter adds a cake, and each writes a different note. Then press **Reconnect both trays** and watch what happens to each conflict. You can also open the same shop on your phone as a third tray, or switch off your real connection and reload the page.

## Run it

You need [Node.js](https://nodejs.org) 22. No account and no keys.

```sh
npm run demo
```

Then open http://localhost:8787.

## How it works

```mermaid
flowchart LR
  subgraph Browser
    A[Tray A] <--> DA[(IndexedDB of A)]
    B[Tray B] <--> DB2[(IndexedDB of B)]
  end
  A <-->|what I did, what I missed| S[Cloudflare Pages function]
  B <-->|what I did, what I missed| S
  S <--> D[(D1: one list of changes)]
```

A tray saves each change in the browser first and shows it at once. When there is a connection, it sends what is waiting and receives what it missed. Both trays then work out the order from the same list, with the same function.

| Part | File |
| --- | --- |
| The conflict rules, all of them | `shared/order.ts` |
| Saving, sending and receiving on a tray | `web/tray.ts` |
| The server | `server/sync.ts` |
| The one table | `migrations/0001_two_trays.sql` |

**Stack:** TypeScript, React, IndexedDB, a service worker, Cloudflare Pages Functions and D1 (SQLite).

This demo runs on Cloudflare. For production apps I use Supabase and Vercel.

## Three decisions

**1. Trays send what happened, not what the order looks like.** If both trays sent the finished order, the last one would erase the other. Instead they send "added a cake" or "took $18.50". Changes are only ever added to the list, so nothing can be erased, and the order is worked out again each time. The function gives the same result in whatever sequence the changes arrive, so no tray needs a correct clock.

**2. Each kind of conflict has its own rule.**

- **Dishes** are counted one by one. A cancel names one portion, so a portion that the waiter could not see stays. If both waiters cancel the same portion, it is cancelled once.
- **Notes** cannot be added up. Two notes written apart both stay until a person picks one, because choosing the wrong one could hide an allergy.
- **Money** that was taken is a fact. It is never undone. If the order changed meanwhile, the tray shows what is left to pay or to give back.

**3. Sending again is always safe.** When an answer is lost, a tray cannot know whether the server got the change. So the tray gives each change an id before sending, the id is unique in the database, and `INSERT OR IGNORE` skips what is already there.

In Postgres one more thing needs care: two transactions can commit in a different sequence from their numbers, and a tray that asks for "everything after 57" could miss 56. D1 writes one at a time, so it cannot happen here. In Postgres I would take a lock per shop while writing.

## Tests

```sh
npm test               # rules and exchange
npm run test:browser   # needs: npx playwright install chromium
```

- **Rules** (`tests/unit/order.test.ts`): each rule, and 200 random histories that are shuffled and partly repeated and must still give the same order.
- **Exchange** (`tests/unit/sync.test.ts`): real trays against the real server code on a local D1. The answer gets lost, the tray is closed with unsent changes, a change is made while another is on its way.
- **Browser** (`tests/browser/`): the example from start to end, a page reload with the network off, a third tray, keyboard and accessibility, on a computer and a phone screen.

## Put it on Cloudflare

Everything used here exists on the free plan.

```sh
npx wrangler login
npx wrangler d1 create two-trays            # copy the id into wrangler.jsonc
npx wrangler pages project create two-trays --production-branch main
npm run deploy
```

## Left out

- **Sign-in.** Whoever has the address of a shop can use it. The address holds a random id.
- **Changing the menu.** Prices are fixed in the code. A real one would save the price with each portion.
- **Live push.** Trays ask every 2.5 seconds, which is enough for a restaurant and keeps the server simple.
- **Closing a table.** The list only grows. A real one would start a new list for each party of guests.

Built by me with AI coding agents.
