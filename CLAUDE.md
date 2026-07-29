# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

A buyer's app for a furniture shop, built for a one-day hackathon.

The core user journey:

1. A buyer logs in.
2. They browse a catalogue of furniture products.
3. They add products to a cart and place an order.
4. Orders are checked against a **budget** assigned to that buyer. Spend is
   tracked so the buyer can always see how much budget remains.

Scope is deliberately small: one user role (buyer), one shop, no payment
processing, no shipping, no admin UI. Preference is always for the smallest
thing that demos convincingly.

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
    orders/         Order history + remaining budget
  components/       Reused UI pieces (ProductCard, BudgetBar, Nav)
  lib/
    db.ts           Shared Prisma client (single instance)
    session.ts      Read/write the login cookie; get the current user
    actions.ts      Server actions: add to cart, place order, budget checks
.env                Secrets. Never committed.
.env.example        Committed template showing which keys are needed.
```

Where to make a change:

- What a screen looks like → `src/app/`
- A repeated visual element → `src/components/`
- A business rule (e.g. "reject orders over budget") → `src/lib/`
- What data exists → `prisma/schema.prisma`, then run a migration

## Conventions

- Budget enforcement is a **server-side** check in `src/lib/actions.ts`.
  Hiding the button in the UI is a convenience, never the actual guard.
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

## Status

Day 1 build complete and verified end to end. The full journey works: log in →
browse catalogue → add to cart → adjust quantities → place order → see order
history with the budget updated.

Decisions locked in with the owner:

- **Local only.** Demoed from the owner's laptop at `localhost:3000`. No
  hosting, no public URL, so SQLite stays.
- **Invented catalogue.** 12 fictional furniture products in `prisma/seed.ts`.
  Product "photos" are an emoji plus a gradient (`emoji` + `accent` columns) —
  chosen so the app needs no image files and no network.

Verified by driving the real HTTP endpoints, not just by reading the code:

- Signed-out visits to `/`, `/catalogue`, `/cart`, `/orders` all redirect to
  `/login`; a tampered session cookie is treated as signed out.
- Correct password → 303 + `HttpOnly` session cookie; wrong password and
  unknown email both → no cookie and the same generic message.
- Over-budget orders are refused **server-side** with no order row written,
  proven by POSTing the action directly and bypassing the disabled button.

Known gaps, deliberately left:

- No sign-up screen. Buyers are created by the seed script; a real deployment
  needs either an admin screen or an invite flow.
- No login rate limiting. Fine locally; needed before any public deployment.
- One buyer role only. No admin, no per-buyer budget editing in the UI.
- Cart prices are read live from the catalogue, so a price change is reflected
  in an unplaced cart. Prices are frozen only at the moment the order is placed.
