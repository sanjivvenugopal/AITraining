# Architecture — Hearth & Grain Buyer's App

How the app is built. Companion to `requirements.md` (what it does) and
`CLAUDE.md` (conventions and version gotchas for future changes).

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Framework | Next.js 16 (App Router) + TypeScript | Server components by default; `"use client"` only where interactivity requires it |
| Styling | Tailwind CSS v4 | |
| Database | SQLite, single file `./dev.db` | Resolves relative to project root, not `prisma/` |
| ORM | Prisma 7, `PrismaClient` + `@prisma/adapter-better-sqlite3` | Client generated to `src/generated/prisma/` (git-ignored) |
| Auth | Signed JWT session cookie (`jose`) + `bcryptjs` password hashing | No third-party auth provider |
| Shopping assistant | Azure OpenAI (`gpt-5-mini`) via plain `fetch` | Same "no SDK" approach as every other external call in this app |
| Runtime | Node.js 25, npm 11 | |

No separate API server: everything is either a Next.js page (server
component) or a server action. No client-side state library — nearly all
state lives in the database and is read fresh on each server render.

## Request flow

Almost every page follows the same shape:

1. Page is an **async server component**.
2. It calls `requireUser()` first — reads the session cookie, loads the user
   from the database, and redirects to `/login` if there's no valid session.
   Every page and action does this rather than checking the cookie directly,
   so the check happens in one place ([dal.ts](src/lib/dal.ts)).
3. It fetches whatever data the page needs directly via the shared Prisma
   client ([db.ts](src/lib/db.ts)) — no separate API/fetch layer.
4. Mutations (add to cart, change quantity, place order, login/logout) are
   **server actions** in [actions.ts](src/lib/actions.ts), wired to `<form
   action={...}>` elements. They work without client JavaScript.

```
Browser (form submit)
   -> Server Action (src/lib/actions.ts)
        -> requireUser()            (src/lib/dal.ts)
        -> Prisma Client            (src/lib/db.ts)
        -> SQLite (./dev.db)
   <- revalidatePath() + redirect()
```

## Data model ([schema.prisma](prisma/schema.prisma))

```mermaid
classDiagram
    class User {
        id
        email
        name
        passwordHash
        budgetCents
    }
    class Product {
        id
        name
        description
        category
        priceCents
        emoji
        accent
        inStock
    }
    class CartItem {
        id
        quantity
    }
    class Order {
        id
        totalCents
        createdAt
    }
    class OrderItem {
        id
        productName
        quantity
        unitPriceCents
    }

    User "1" --> "0..*" CartItem : has sitting in cart
    Product "1" --> "0..*" CartItem : appears in
    User "1" --> "0..*" Order : places
    Order "1" --> "1..*" OrderItem : made up of
    Product "1" --> "0..*" OrderItem : was ordered as
```

**In plain English:**

- **User** is the buyer's account — their login details. `budgetCents` is
  shown in the diagram because the column still exists, but it's vestigial:
  the buyer's real, spendable balance is fetched live from the furniture
  shop's own API instead (see "Balance and order placement" below), and
  nothing reads this column anymore.
- **Product** is one item in the catalogue — a sofa, a chair, a lamp — with
  its name, description, category, and price. `emoji` + `accent` are just the
  stand-in picture (see below).
- **CartItem** is the "sticky note" connecting a **User** to a **Product**
  they want to buy, plus how many. It only exists between browsing and
  ordering — placing an order clears it out.
- **Order** is a receipt: one per checkout, remembering the total and when it
  happened. A user can have many.
- **OrderItem** is one line on that receipt — which product, how many, and at
  what price *at the time*. It exists so that the receipt never changes even
  if the catalogue price changes later.

So the shape is: a **User** fills a **cart** (User ↔ Product, via CartItem)
and then, on checkout, that cart is turned into an **Order** made of
**OrderItems** — a permanent, frozen copy of what was bought and for how
much. `Order` and `CartItem` both connect `User` to `Product`, but for two
different purposes: `CartItem` is temporary and editable, `OrderItem` is
permanent and never changes.

- **User** — buyer account. `budgetCents` is vestigial (see above).
- **Product** — catalogue item. `emoji` + `accent` (a Tailwind gradient
  class) stand in for a product photo.
- **CartItem** — one row per `(userId, productId)` pair (unique constraint),
  quantity tracks count. Deleted wholesale when an order is placed.
- **Order** — `Int` autoincrement id (shown to buyers as "Order #1").
  `totalCents` is stored on the order itself.
- **OrderItem** — line items. `productName` and `unitPriceCents` are **copied
  in at order time**, deliberately denormalized so catalogue edits later
  never rewrite past order history.

All money is **integer cents** end to end; conversion to a display string
(`formatMoney` / `formatMoneyShort`) happens only in [money.ts](src/lib/money.ts),
nowhere else.

## Balance and order placement (external)

The buyer's balance is **not** tracked in this app's database — it lives on
the furniture shop's own API, and placing an order there is the actual
payment. `src/lib/balance.ts` is the only thing that talks to it:

- `getLiveBalanceCents()` — `GET /users/{API_USER_ID}` with the `x-api-key`
  header. Returns cents, or `null` if the call fails (network error, API
  down) — callers show an "unavailable" state rather than guessing at a
  number. Used by `getBudget()` ([dal.ts](src/lib/dal.ts)), which every page
  and `Nav` call to render the balance.
- `placeExternalOrder(items)` — `POST /orders` with `user_id` + line items,
  plus an `Idempotency-Key` (a fresh `randomUUID()` per attempt) so a retry
  of the same request can't double-charge. Per the shop API's own docs,
  this call *is* the payment — it checks the live balance and debits it
  atomically on their end, so there's no local race window left to guard
  against (the old version of this app had its own transaction-based check
  for exactly that race; it's gone because the check itself moved).

Two entry points share the real work, both in [actions.ts](src/lib/actions.ts):

- `placeOrder()` — the cart, possibly several lines, triggered from
  `/cart`'s "Place order".
- `buyNow()` — a single product, quantity always 1, triggered from the
  **Buy** button on every `ProductCard` (via the client-side
  [BuyButtonForm.tsx](src/components/BuyButtonForm.tsx), which renders
  whatever error the server returns — insufficient balance, out of stock,
  API unreachable — right under that product's Buy button using
  `useActionState`, the same pattern `PlaceOrderForm` already used).

Both call a shared internal helper, `chargeAndRecordOrder(userId, lines)`:

1. Call `placeExternalOrder()`. Three outcomes:
   - **402 (insufficient balance):** fetch the live balance again and return
     "$X over your remaining balance of $Y".
   - **Other failure (network, 5xx):** return a generic "couldn't reach the
     payment system" error. This does **not** fall back to any local
     check — approving an order the live system was never asked about would
     defeat the point of moving enforcement there.
   - **Success:** the API's response carries the prices it actually
     charged (`unit_price`/`total_price`), which is what gets written to
     this app's own `Order`/`OrderItem` rows next — not a local
     recomputation — so local order history can't drift from the real
     charge.

`placeOrder()` and `buyNow()` each do their own checks *before* calling this
(cart-empty / out-of-stock for the former, product-exists / out-of-stock for
the latter — still purely local, since the shop's API doesn't know about
this app's `inStock` flag), and their own cleanup *after* it succeeds
(`placeOrder()` clears the cart; `buyNow()` has no cart involvement), then
both redirect to `/orders?placed=<id>`.

`User.budgetCents` is no longer read anywhere (see the note in
`schema.prisma`) — it's a leftover from before this integration, kept rather
than migrated away since removing a column wasn't asked for. The UI-level
"can't afford this" hints (the amber note on `ProductCard`, the disabled
state on the place-order button) are still early warnings only, computed
from whatever `getBudget()` last returned; the external call in step 3 above
is the actual guard and runs regardless of what the UI allowed.

**Known edge case:** if step 3 succeeds (the buyer is genuinely charged) but
the local `Order`/`OrderItem` write in step 4 then fails, there's no
reconciliation — it's logged loudly and the error surfaces, but the local
history and the real balance could momentarily disagree. Acceptable for a
demo; would need real handling (e.g. a reconciliation job, or writing the
local row first in a compensatable way) before any production use.

## Live catalogue sync

`/catalogue` doesn't only read from the local database — it first calls
`refreshCatalogueFromApi()` ([catalogue.ts](src/lib/catalogue.ts)), which
keeps the local `Product` table in step with the shop's own catalogue API
(`https://day1.training.cognitivo.com.au/catalogue/search-index`, sent with
the `x-api-key` header from `API_KEY`).

```
GET /catalogue
   -> refreshCatalogueFromApi()   (src/lib/catalogue.ts)
        -> fetch(search-index)   [skipped if synced <60s ago]
        -> bulk upsert into Product (raw SQL, matched by id)
   -> db.product.findMany() + cartItem/budget queries, as before
```

Why it's built this way, not as a straight swap of the data source:

- **Upsert, never replace.** `CartItem` and `OrderItem` hold foreign keys to
  `Product.id`. A wholesale delete-and-recreate (like the one-off importer
  uses) would violate `OrderItem`'s `ON DELETE RESTRICT` the moment a real
  order exists, and would silently orphan any cart. Matching on `id` (the
  API's `item_id`, which is stable) means Add to Cart, budget checks, and
  order history keep working against the same local rows — the sync only
  ever refreshes their `name`/`description`/`category`/`priceCents`/`emoji`/
  `accent` fields.
- **Throttled, not on every request.** The upstream API measured 3+ seconds
  per call. Blocking every single `/catalogue` view on that would make the
  page feel broken. A module-level `lastSyncedAt` timestamp
  (`SYNC_INTERVAL_MS = 60_000`) limits an actual fetch+sync to once a
  minute; visits inside that window just read the already-synced local
  table, which takes under 100ms.
- **One bulk statement, not one query per product.** The first version
  looped `db.product.upsert()` per item inside a `$transaction` — correct,
  but ~762 individual statements took several seconds even with SQLite's
  local, no-network I/O. It's now a single `INSERT ... ON CONFLICT("id") DO
  UPDATE` built with `Prisma.sql`/`Prisma.join`, which is fast regardless of
  catalogue size.
- **Fails soft.** If the fetch throws or the API returns a non-2xx, the
  error is logged and swallowed — the page falls back to whatever was last
  synced rather than crashing. Matters most mid-demo, on a flaky connection.
- **inStock is sync-proof.** Like `seed.ts`, the upsert's column list and
  `UPDATE SET` clause both omit `inStock`, so it's set only by SQLite's own
  column default on first insert. A manual "mark out of stock" edit made via
  `db:studio` is never undone by the next sync.

The mapping from the API's shape (`item_id`, `product_name`, `price`,
`category`, `colours`, `width`/`height`/`depth`) into this app's `Product`
shape lives in [catalogue-mapping.ts](src/lib/catalogue-mapping.ts) —
shared with `prisma/import-catalog.ts` (see below) so both code paths treat
the same source category the same way (same emoji, same gradient).

**Known cost:** rendering all 762 products server-side takes roughly 3
seconds in `next dev` — confirmed via direct timing that the database
queries themselves are under 100ms, so the cost is React server-rendering
that many cards, not the live sync. There's no pagination or
category-narrowing yet; worth a follow-up if this catalogue size sticks.

## Shopping assistant

`/assistant` ([page.tsx](src/app/assistant/page.tsx) +
[AskForm.tsx](src/app/assistant/AskForm.tsx)) is one text box and one reply,
wired through `askAgent()` ([agentActions.ts](src/lib/agentActions.ts)) with
the same `useActionState` pattern as `PlaceOrderForm` — no conversation
history is kept, so each submission is a fresh, independent run.

```
User types a request
   -> askAgent()                (src/lib/agentActions.ts)
        -> requireUser()
        -> runAgent(userId, message)   (src/lib/agent.ts)
             loop:
               -> Azure OpenAI chat completion, given agentToolSchemas
               <- assistant message: either final text, or tool_calls
               -> runAgentTool(userId, name, args)   (src/lib/agentTools.ts)
                    -> the shop's catalogue/balance/orders API
               <- tool result appended to the message history, loop again
   <- final reply text
```

### The four tools ([agentTools.ts](src/lib/agentTools.ts))

| Tool | Calls | What it can't do |
| --- | --- | --- |
| `search_catalogue` | `GET /catalogue/search-index` | Exact category match only — no price range, colour, or fuzzy/style matching |
| `get_product` | `GET /catalogue/{item_id}` | Needs an exact `item_id` already; not a name search |
| `check_balance` | `GET /users/{user_id}` | A snapshot only — nothing reserves funds between this call and a later order |
| `place_order` | `POST /orders` | Real and irreversible; an invalid line item rejects the whole order, not just that line |

Each tool's `description` field folds these limits in directly — that's the
only thing the model actually sees, so the honesty has to live there, not
just in a comment. `search_catalogue`'s description explicitly tells the
model to fetch the plain list and judge fuzzy criteria itself, rather than
expecting the tool to filter — this is the load-bearing instruction that
makes "find me a cheap chair" work at all, since there's no `price`
parameter to call.

`place_order` calls `chargeAndRecordOrder()` ([orders.ts](src/lib/orders.ts)) —
the exact same real-payment function the cart and Buy button use — so an
order the assistant places is indistinguishable in `/orders` history from
one placed by clicking. See "Balance and order placement" above for what
that function actually does (a genuine API charge, then a local
`Order`/`OrderItem` write using the price the shop's API actually charged).

### Why `userId` is never a tool parameter

None of the four tool schemas expose `user_id` — `runAgentTool()` always
uses the `userId` bound from `requireUser()` at the top of `askAgent()`, not
anything the model supplies. This matters because the shop API itself
doesn't authenticate that a caller *is* the `user_id` it's given — the API
key alone grants access to `GET /users/{user_id}` and `POST /orders` for
*any* id. If `user_id` were model-fillable, a manipulated or confused
prompt could read or spend against a different buyer's account just by
naming it. Binding it server-side, once, outside the model's control is
what actually prevents that — not anything stated in the system prompt.

### System prompt ([agent.ts](src/lib/agent.ts))

Beyond the per-tool descriptions, the system prompt sets three behavioral
rules: (1) do the fuzzy reasoning yourself when the API can't, rather than
declaring something unavailable; (2) only call `place_order` on a clear buy
instruction, asking a clarifying question instead of guessing when it's
ambiguous; (3) always state the price paid and new balance after a
purchase. There is deliberately no code-level confirmation step before
`place_order` fires — no disabled button to bypass, no second click. The
model is instructed to be careful; nothing in the app enforces it. Verified
this works as intended (see `CLAUDE.md` "Status" for the actual test
transcripts), but it's a real gap if stronger guarantees are ever needed —
a confirm-then-execute UI flow would close it.

### Azure OpenAI wiring

Plain `fetch` to
`{AZURE_OPENAI_ENDPOINT}/openai/deployments/{AZURE_OPENAI_DEPLOYMENT}/chat/completions?api-version={AZURE_OPENAI_API_VERSION}`,
with `api-key: {AZURE_OPENAI_API_KEY}` — no `openai` SDK dependency, same
minimal-moving-parts approach as `balance.ts`/`catalogue.ts`. The loop caps
at `MAX_TOOL_TURNS = 6` round-trips before giving up with a "needed more
steps" reply, so a model stuck calling tools in circles can't hang a
request indefinitely. Every failure mode (missing env config, network
error, non-2xx response, an unparseable reply) returns a plain-English
`reply` string rather than throwing — the assistant page can't crash from
this, it can only reply badly.

## Auth

- [session.ts](src/lib/session.ts): signs a JWT (HS256, via `jose`) holding
  only `{ userId }`, stored in an `HttpOnly`, `SameSite=Lax` cookie, 7-day
  expiry. `secure` is on only in production, since `localhost` is plain HTTP.
  A missing/expired/tampered token is treated identically to being logged
  out — no separate error state to leak information.
- [dal.ts](src/lib/dal.ts): `getCurrentUser()` (nullable) and `requireUser()`
  (redirects if absent) are the only two entry points anything else should
  use. Both are wrapped in React's `cache()` so a single page render that
  asks "who's logged in" multiple times only hits the database once.
- Login ([actions.ts](src/lib/actions.ts)) compares against a **dummy bcrypt
  hash** when the email doesn't exist, so an unknown email takes roughly the
  same time to reject as a wrong password — timing can't be used to enumerate
  which emails have accounts. The error message is identical either way.
- Passwords are hashed with `bcryptjs`; the hash is the only thing ever
  persisted or read back — `passwordHash` is excluded from every `select` in
  `dal.ts` so it can't accidentally leak into a page.

## Folder structure

```
prisma/
  schema.prisma     Data model
  seed.ts           Demo buyer + catalogue, loaded from catalog-data.json, idempotent (upserts)
  catalog-data.json Catalogue snapshot (762 products), generated by import-catalog.ts
  import-catalog.ts One-off import from the source MongoDB catalogue into catalog-data.json + the DB
src/
  app/
    login/          LoginForm (client component) + page
    catalogue/       Product grid grouped by category
    cart/           Line items, quantity controls, PlaceOrderForm
    orders/         Order history + budget summary
    assistant/      AskForm (client component) + page — the shopping assistant
    page.tsx        Root: redirects to /catalogue or /login
  components/       ProductCard, BudgetBar, Nav, SubmitButton, BuyButtonForm (shared UI)
  lib/
    db.ts               Single shared PrismaClient (globalThis-cached in dev)
    session.ts          Cookie read/write
    dal.ts              getCurrentUser / requireUser / getBudget
    actions.ts          Server actions: auth + cart (place order calls orders.ts)
    orders.ts           chargeAndRecordOrder — shared by cart, Buy, and the agent
    money.ts            Cents -> display string
    catalogue.ts        Live sync from the shop's catalogue API into Product
    catalogue-mapping.ts Source-shape -> Product-shape, shared with import-catalog.ts
    balance.ts          Live balance + real order placement via the shop's API
    agentTools.ts       The four agent tools, wrapping the shop's catalogue/balance/orders API
    agent.ts            Azure OpenAI tool-calling loop
    agentActions.ts     Server action wiring AskForm to the agent
  generated/prisma/ Prisma client output (git-ignored)
```

Rule of thumb for where a change goes: page look-and-feel →
`src/app/`; a reused visual piece → `src/components/`; a business rule →
`src/lib/`; what data exists → `prisma/schema.prisma` + a migration.

## Notable implementation choices

- **No client-side cart state.** Every cart mutation is a full server action
  round-trip (`revalidatePath` on the affected routes); there is no optimistic
  client store to keep in sync.
- **Forms work without JavaScript.** Quantity +/− and remove are separate
  `<form action={...}>` submissions rather than a single live-updating input,
  by design.
- **`react cache()`**, not a request-scoped context object, is what prevents
  duplicate `getCurrentUser`/`getBudget` queries within one render.
- **Product "photos"** are `emoji` + `accent` (Tailwind gradient) columns —
  swap for an `imageUrl` column when real photography exists (noted directly
  in `schema.prisma`).

## Known architectural gaps (accepted for a one-day hackathon build)

- SQLite + local file means no concurrent multi-instance deployment; fine
  since the only deployment target is the owner's own laptop.
- No rate limiting on `login()` — a script could brute-force the demo
  password.
- No admin surface — budgets and catalogue rows are edited directly via
  `npm run db:studio`, not through app UI.
- No automated test suite — correctness has been verified by manually driving
  the HTTP endpoints (see `CLAUDE.md` "Status" section for what was checked).
