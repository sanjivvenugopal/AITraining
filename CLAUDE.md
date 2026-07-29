# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

A buyer's app for a furniture shop, built for a one-day hackathon.

The core user journey:

1. A buyer logs in.
2. They browse a catalogue of furniture products.
3. They add products to a cart and place an order — or type a plain-English
   request to a shopping assistant instead, which can search, look things
   up, check the balance, and buy on their behalf.
4. Orders are checked against the buyer's **real balance**, and placing an
   order is the actual payment — both live on the furniture shop's own
   external API, not in this app's database. The buyer can always see their
   current balance.

Scope is deliberately small: one user role (buyer), one shop, no shipping,
no admin UI. Preference is always for the smallest thing that demos
convincingly. ("No payment processing" no longer quite holds — order
placement now really does debit a real balance via the shop's API — but it's
still not *this app's* payment processing to build or maintain.)

## Working with the project owner

The owner has **no coding background**. This shapes how to work here:

- Claude picks the technology and does the building. Don't ask the owner to
  choose between libraries or debug an error message.
- Explain in plain English, not jargon. When naming a tradeoff, say what it
  costs them in practical terms ("this adds an hour of setup" beats "this has
  more configuration surface").
- Prefer boring, well-documented tools over clever ones. Fewer moving parts
  matters more than elegance.
- Keep the app runnable at all times. Never leave the repo in a state where
  `npm run dev` fails — a broken app is unrecoverable for someone who can't
  read a stack trace.
- When a step needs the owner to do something (paste a key, click a link),
  give exact click-by-click instructions.

## Tech stack

| Concern  | Choice | Why |
| --- | --- | --- |
| Framework | Next.js (App Router) + TypeScript | Frontend and backend in one project — one command to run, one place to debug |
| Styling | Tailwind CSS | Styles live next to the markup; no separate stylesheet to hunt through |
| Database | SQLite | A real database in a single project file. Nothing to install or start |
| DB access | Prisma | Data shape defined once in `schema.prisma`; generates typed, injection-safe queries |
| Auth | Signed session cookie + bcrypt password hashing | Standard libraries, ~60 lines, no framework configuration to fight |
| Shopping assistant | Azure OpenAI (`gpt-5-mini`), called via plain `fetch` | Same "no SDK, no extra moving part" approach already used for the furniture shop's own API |
| Runtime | Node.js 25, npm 11 | Already installed |

Deliberately **not** used, and why — revisit only if the owner asks:

- Auth.js / Clerk / Auth0 — configuration cost outweighs the benefit when
  there's no OAuth or social login requirement.
- A separate API server (Express, FastAPI) — Next.js server actions and route
  handlers already cover it.
- Postgres — not needed: the owner demos from their own laptop, so there is no
  public deployment. If that changes, Prisma makes it a ~2 line swap
  (`provider` in `schema.prisma` + `DATABASE_URL`).
- Redux / state management libraries — server-rendered pages plus server
  actions mean there is very little client state to manage.

## Folder structure

```
prisma/
  schema.prisma     Data model: User, Product, Order, OrderItem
  seed.ts           Demo furniture catalogue + a test buyer login
src/
  app/              Pages. One folder per screen.
    login/
    catalogue/      Browse products
    cart/
    orders/         Order history + remaining balance
    assistant/      Plain-English shopping assistant (text box + reply)
  components/       Reused UI pieces (ProductCard, BudgetBar, Nav, BuyButtonForm)
  lib/
    db.ts           Shared Prisma client (single instance)
    session.ts      Read/write the login cookie; get the current user
    actions.ts      Server actions: add to cart, place order (= real payment)
    orders.ts       Shared "charge + record" logic behind every order path
    balance.ts      Live balance + order placement via the shop's own API
    catalogue.ts    Live catalogue sync from the shop's own API
    agentTools.ts   The four tools (search/get/balance/order) the assistant can call
    agent.ts        Azure OpenAI tool-calling loop behind the assistant
    agentActions.ts Server action wiring the text box to the agent
.env                Secrets. Never committed.
.env.example        Committed template showing which keys are needed.
```

Where to make a change:

- What a screen looks like → `src/app/`
- A repeated visual element → `src/components/`
- A business rule (e.g. "reject orders over budget") → `src/lib/`
- What data exists → `prisma/schema.prisma`, then run a migration

## Conventions

- Balance enforcement happens **server-side**, in `placeOrder()`
  (`src/lib/actions.ts`), which calls the furniture shop's own external API
  (`src/lib/balance.ts`) to check and debit the real balance. Hiding the
  button in the UI is a convenience, never the actual guard.
- Store money as **integer cents**, not floats. Format for display only.
- Password hashes only — never store or log a plaintext password.
- All database access goes through the shared client in `src/lib/db.ts`.
  Don't instantiate `new PrismaClient()` anywhere else.
- Prefer server components and server actions; add `"use client"` only where
  interactivity genuinely requires it.

## Commands

```
npm run dev         Start the app at http://localhost:3000
npm run build       Production build — the real check that nothing is broken
npm run typecheck   TypeScript only, faster than a full build
npm run db:seed     Reload the demo catalogue and buyer
npm run db:studio   Browse/edit the database in a web UI
npm run db:reset    Wipe and re-seed (destructive — see the note below)
```

`npm run build` is the gate before saying anything works. It type-checks and
renders every route.

## Version gotchas

This project is on **Next.js 16** and **Prisma 7**, both of which differ from
older, more widely documented versions. Verified against the docs bundled in
`node_modules/next/dist/docs/` and the Prisma skills in `.agents/skills/` —
read those rather than relying on memory.

Next.js 16:

- `cookies()` is async — `await cookies()` before `.get()`/`.set()`.
- A page's `searchParams` is a **Promise** and must be awaited.
- `middleware.ts` is now `proxy.ts`. This app has neither; route protection is
  done per-page via `requireUser()`, which the docs recommend as the real guard.

Prisma 7:

- **A driver adapter is required.** SQLite needs
  `@prisma/adapter-better-sqlite3` passed as `new PrismaClient({ adapter })`.
  The v6 style of letting Prisma connect on its own no longer works.
- The client is generated to `src/generated/prisma/` (git-ignored), imported as
  `@/generated/prisma/client` — *not* from `@prisma/client`.
- `DATABASE_URL` is read from `prisma.config.ts`, not from `schema.prisma`.
- `file:./dev.db` resolves relative to the **project root**, so the database
  lives at `./dev.db`, not `prisma/dev.db`.
- `prisma migrate reset` refuses to run unless
  `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` is set to the user's own words
  of consent. **Ask the owner before wiping the database** — don't work around
  this guard. To clear just orders and carts, delete those rows directly.

Other:

- `npm audit` reports 3 high-severity issues inside Next.js's own dependencies
  (`postcss`, `sharp`). `npm audit fix --force` "fixes" them by downgrading
  Next.js 16 → 9, which is far worse. Leave them.
- `bcryptjs` v3 ships its own types; don't install `@types/bcryptjs` (it
  shadows them and breaks the build).

## Shopping assistant

`/assistant` is a single text box: the buyer types a plain-English request,
the reply appears below it. No conversation memory between asks — each
request is independent.

Behind it, `runAgent()` (`src/lib/agent.ts`) runs a standard tool-calling
loop against an Azure OpenAI deployment (config in `.env`:
`AZURE_OPENAI_ENDPOINT` / `_API_VERSION` / `_DEPLOYMENT` / `_API_KEY`), giving
the model four tools defined in `src/lib/agentTools.ts`:

- `search_catalogue` — exact category match only, no price/colour/style
  filtering.
- `get_product` — one exact `item_id`, not a name search.
- `check_balance` — the buyer's real, current balance.
- `place_order` — a real, irreversible charge (shares `chargeAndRecordOrder`
  in `src/lib/orders.ts` with the cart and Buy-button flows, so an
  agent-placed order writes the same local receipt they do).

**The system prompt tells the model to do the reasoning the API can't.**
The shop's search API only supports an exact category filter — nothing
fuzzy, no price range, no colour. So rather than the tool silently failing
or the model assuming the store "doesn't have" something, the prompt
explicitly instructs it to call `search_catalogue` for the plain list (by
category if one clearly applies) and then judge "cheap", a colour, or a
vibe *itself*, over the results — the same principle behind how these four
tools were designed in the first place. Verified live: asked for "the
cheapest chair" and it fetched the whole Chairs category and picked the
actual lowest price out of the plain list, rather than trying to pass
`price` as a search parameter.

**`userId` is bound server-side, never model-fillable.** The shop API
itself doesn't verify that whoever calls `GET /users/{user_id}` or
`POST /orders` actually *is* that user — the API key alone grants access.
None of the four tool schemas expose a `user_id` parameter to the model;
`runAgentTool()` always uses the `userId` the server action already
established via `requireUser()`. Otherwise a confused or manipulated prompt
could read or spend against a different buyer's account just by naming
their id.

**The assistant can really spend money — there is no confirmation step.**
Given a clear instruction like "buy the cheapest bar stool," it calls
`place_order` directly; the system prompt asks it to only do this when the
request is unambiguous, and to ask a clarifying question rather than guess
when it isn't, but there's no separate "are you sure?" click in the UI the
way the cart flow has (a disabled button that still requires a real
submit). Worth adding if this needs to be safer than "trust the prompt."

## Status

Day 1 build complete and verified end to end. The full journey works: log in →
browse catalogue → add to cart → adjust quantities → place order → see order
history with the balance updated.

Decisions locked in with the owner:

- **Local only.** Demoed from the owner's laptop at `localhost:3000`. No
  hosting, no public URL, so SQLite stays.
- **Real catalogue, no real photos.** The 12 invented placeholder products
  are gone. There are now two sources feeding the same real furniture
  dataset (762 products across 17 categories):
  - **Live, at runtime:** every visit to `/catalogue` calls
    `refreshCatalogueFromApi()` (`src/lib/catalogue.ts`), which pulls current
    prices/names/categories from the shop's own catalogue API
    (`https://day1.training.cognitivo.com.au/catalogue/search-index`, sent
    with the `x-api-key` header from `API_KEY` in `.env`) and upserts them
    into the local `Product` table by id. Nothing is ever deleted there, so
    `CartItem`/`OrderItem` rows keep pointing at valid products even if an
    item later drops out of the live feed. The upstream API is slow
    (multi-second responses), so a sync only actually runs once per 60
    seconds (`SYNC_INTERVAL_MS`) — more frequent visits reuse what's already
    local. A failed fetch is logged and swallowed, falling back to
    whatever was last synced, so a network hiccup never breaks the page.
  - **Offline fallback, at seed time:** `prisma/import-catalog.ts` is the
    original one-off puller from a training MongoDB instance
    (`MONGODB_URI` in `.env` — only that script needs it). Its output is
    snapshotted to `prisma/catalog-data.json`, which `prisma/seed.ts` loads,
    so `npm run db:seed` / `db:reset` still produce a real-looking catalogue
    with no network access at all. Re-run the script only if that snapshot
    should be refreshed.

  Both paths map source rows into this app's `Product` shape the same way,
  via the shared `src/lib/catalogue-mapping.ts`. Product "photos" are still
  an emoji plus a gradient (`emoji` + `accent` columns, assigned per
  category) — chosen so the app needs no image files.
- **Balance and order placement are real, and live on the shop's API, not
  this app's database.** `src/lib/balance.ts` calls:
  - `GET /users/{API_USER_ID}` for the buyer's current balance — shown in
    `BudgetBar` and the nav pill (`getBudget()` in `dal.ts`, no arguments
    anymore — it used to read `User.budgetCents`, which is now unused).
  - `POST /orders` to actually place the order. Per the shop API's own docs,
    "this is also the payment — it debits the balance," checked and applied
    atomically on their end, with an `Idempotency-Key` sent on every attempt
    so a retry can't double-charge. A 402 response means insufficient
    balance; `placeOrder()` (`actions.ts`) turns that into the same
    friendly "$X over your remaining balance" message the old local check
    used to produce. Any other failure (network, 5xx) blocks the order with
    a generic "couldn't reach the payment system" error — it does not fall
    back to any local check, since that would mean approving spend the
    live system was never asked about.

  This app's `Order`/`OrderItem` rows are still created locally right after
  a successful external call, using the prices the API actually charged
  (never recomputed locally) — so `/orders` history keeps working exactly
  as before. `User.budgetCents` is no longer read by any code path; the
  column is still in the schema but is vestigial (see the note in
  `schema.prisma`).

Verified by driving the real HTTP endpoints, not just by reading the code:

- Signed-out visits to `/`, `/catalogue`, `/cart`, `/orders` all redirect to
  `/login`; a tampered session cookie is treated as signed out.
- Correct password → 303 + `HttpOnly` session cookie; wrong password and
  unknown email both → no cookie and the same generic message.
- `/catalogue` renders real live data (spot-checked "Bar table", $398.00,
  Bar furniture — matches the live API exactly).
- Placed a real order end-to-end: added a $90 item, submitted, got a 303 to
  `/orders?placed=<id>`, confirmed a matching local `Order`/`OrderItem` row,
  an emptied cart, and — checked directly against the shop's API — the real
  balance actually went from $5,000.00 to $4,910.00.
- Over-balance orders are refused **server-side** with no order row written
  and the real balance left untouched, proven by POSTing the action directly
  and bypassing the disabled button (added a $2,722 item ×2 against a
  $4,910 balance; got the friendly over-balance message, confirmed via the
  API that the balance hadn't moved).
- The **Buy** button (one-click purchase, no cart) was clicked end-to-end on
  a real product ("Knob", $1.20): got a 303 to `/orders?placed=<id>`,
  confirmed the matching local `Order`/`OrderItem` row, and — checked
  directly against the shop's API — the real balance dropped from
  $4,910.00 to $4,908.80. Confirmed the cart-based "Place order" still
  works unchanged after the two actions were refactored to share their
  payment logic (`chargeAndRecordOrder()` in `actions.ts`).
- Two failure paths were checked without crashing the page, both by posting
  a server action directly:
  - **Insufficient balance:** cart total $5,444 against a $4,828.80 balance
    → "Insufficient balance: this order is $615.20 over your remaining
    balance of $4,828.80." Balance confirmed unchanged afterward.
  - **Product gone from the shop's own catalogue:** inserted a fake local
    `Product` row (an id the shop's API has never heard of — simulating
    this app's Product table having a stale row, since it's only ever
    upserted, never pruned, by `catalogue.ts`) and clicked Buy on it → "This
    item is no longer available. Remove it and try again." No order
    created, balance confirmed unchanged. This required adding 404 handling
    to `placeExternalOrder()` (`balance.ts`) — previously a 404 fell into
    the same generic "couldn't reach the payment system" bucket as an
    actual network failure, which was misleading.
- The shopping assistant (`/assistant`) was driven end-to-end with real
  requests, not mocked ones:
  - "What is my current balance?" → correct real figure, via `check_balance`.
  - "Find me the cheapest chair, don't buy anything" → called
    `search_catalogue` (category: Chairs), then picked the actual lowest
    price out of the plain results itself (there is no price parameter to
    call), listed a few cheap options, and asked a clarifying follow-up
    instead of assuming — balance confirmed unchanged.
  - "Buy me the single cheapest item in Trolleys" → correctly identified
    and bought a $19.60 "Chopping board," reporting the new balance in its
    reply. Confirmed independently against the shop's API that the real
    balance dropped by exactly $19.60, and that a matching local
    `Order`/`OrderItem` row was written and shown on `/orders`.

Known gaps, deliberately left:

- Rendering all 762 products on one `/catalogue` page takes ~3s in dev mode
  (confirmed the DB queries themselves are <100ms — the cost is React
  server-rendering that many cards). No pagination or category filtering
  exists yet; worth revisiting if this catalogue size is kept long-term.
- If the external order call succeeds (buyer is charged for real) but the
  subsequent local `Order`/`OrderItem` write then fails, there's no
  reconciliation — it's logged loudly and the error surfaces to the buyer,
  but the local order history and the real balance could momentarily
  disagree. Rare (would need a mid-request crash/DB failure), and
  acceptable for a hackathon demo; would need real handling before any
  production use.
- The shopping assistant has no conversation memory — each request to
  `/assistant` is independent, so "buy the second one" referring to a
  previous reply won't work. Deliberate, to keep the first version simple;
  would need message history (client- or server-held) to fix.
- No sign-up screen. Buyers are created by the seed script; a real deployment
  needs either an admin screen or an invite flow.
- No login rate limiting. Fine locally; needed before any public deployment.
- One buyer role only. No admin, no per-buyer budget editing in the UI —
  moot for budget now anyway, since balance lives on the shop's API.
- Cart prices are read live from the catalogue, so a price change is reflected
  in an unplaced cart. Prices are frozen only at the moment the order is placed.
