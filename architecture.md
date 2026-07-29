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

- **User** is the buyer's account — their login details and the one number
  that drives the whole app, `budgetCents` (their spending allowance).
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

- **User** — buyer account. `budgetCents` is the fixed allowance.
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

## Budget enforcement

This is the one business rule with real logic behind it, and it lives
entirely server-side in `placeOrder()` ([actions.ts](src/lib/actions.ts)):

1. Load the buyer's cart with current product prices (never trust a price
   submitted from the browser).
2. Reject if the cart is empty, or if anything in it has gone out of stock.
3. Inside a **Prisma transaction**: sum the buyer's past orders
   (`order.aggregate`) to get committed spend, subtract from `budgetCents` to
   get what's actually left, and compare against the new order's total.
   Doing the sum *inside* the transaction (rather than before it starts)
   closes the race window where two simultaneous orders could each check
   against the same stale "remaining" figure and both pass.
4. On success: create the `Order` + `OrderItem` rows, delete the cart, and
   redirect to `/orders?placed=<id>`.
5. On failure: throw a typed `BudgetExceeded` error carrying both numbers, so
   the caller can render "$X over your remaining budget of $Y" without a
   second query.

Spend is **never** stored as a running counter — `getBudget()`
([dal.ts](src/lib/dal.ts)) derives it by summing `Order.totalCents` every
time, so it can't drift out of sync with the order history. The UI-level
"can't afford this" hints (e.g. the amber note on `ProductCard`, the disabled
state on the place-order button) are early warnings only; the transaction
above is the actual guard and runs regardless of what the UI allowed.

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
  seed.ts           Demo catalogue (12 products) + demo buyer, idempotent (upserts)
src/
  app/
    login/          LoginForm (client component) + page
    catalogue/       Product grid grouped by category
    cart/           Line items, quantity controls, PlaceOrderForm
    orders/         Order history + budget summary
    page.tsx        Root: redirects to /catalogue or /login
  components/       ProductCard, BudgetBar, Nav, SubmitButton (shared UI)
  lib/
    db.ts           Single shared PrismaClient (globalThis-cached in dev)
    session.ts      Cookie read/write
    dal.ts          getCurrentUser / requireUser / getBudget
    actions.ts      All server actions (auth + cart + orders)
    money.ts        Cents -> display string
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
