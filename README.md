# Hearth & Grain — Buyer Portal

A web app where a buyer logs in, browses a furniture catalogue, and places
orders against a fixed budget.

## Starting the app

Open a terminal in this folder and run:

```bash
npm run dev
```

Then open **http://localhost:3000** in your browser.

Sign in with the demo account (it's pre-filled on the login screen):

- **Email:** `buyer@example.com`
- **Password:** `password123`
- **Budget:** $7,500.00

To stop the app, click the terminal and press `Ctrl + C`.

## What you can do

| Screen | What it does |
| --- | --- |
| **Login** | Signs you in. Wrong details show an error rather than letting you through. |
| **Catalogue** | All 12 products, grouped by room. "Add to cart" on each. |
| **Cart** | Change quantities, remove items, see what your budget will be *after* ordering, then place the order. |
| **Orders** | Every order you've placed, and how much budget is left. |

The budget is the interesting part. It appears on every screen, and an order
that would take you over it is **refused by the server** — not merely hidden in
the page. That distinction matters: someone who knows how to bypass the button
still can't overspend.

## Handy commands

```bash
npm run dev         # start the app
npm run db:studio   # open a spreadsheet-like view of the database
npm run db:seed     # reload the demo products and reset the demo password
npm run build       # check the whole app still compiles
```

## Where things live

If you want to change something, this is where to look:

- **A screen's appearance** → `src/app/` (one folder per screen)
- **A repeated visual piece** → `src/components/` (product card, budget bar, nav)
- **A rule**, e.g. how the budget is enforced → `src/lib/actions.ts`
- **The products themselves** → `prisma/seed.ts`, then run `npm run db:seed`
- **What data exists at all** → `prisma/schema.prisma`

## Things worth knowing

- **Your data lives in one file**, `dev.db`, in this folder. Delete it and the
  orders are gone. It is deliberately not committed to git.
- **The app only runs while the terminal is open.** It isn't on the internet, so
  nobody else can open it. Making it public is roughly an hour's work.
- **Product images are emoji on a coloured gradient**, not photographs. This
  keeps the app working with no image files and no internet connection. Swapping
  in real photos is a contained change.
- `.env` holds the secret that signs the login cookie. It's git-ignored. If you
  lose it, copy `.env.example` to `.env` and generate a new secret with
  `openssl rand -base64 32` — everyone just has to log in again.

## Technical notes

Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · SQLite via Prisma 7 ·
sessions as a signed JWT in an `HttpOnly` cookie · passwords hashed with bcrypt.

See `CLAUDE.md` for architecture decisions, version-specific gotchas, and the
list of known gaps.
