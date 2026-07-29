# Requirements — Hearth & Grain Buyer's App

What the app needs to do, in plain English. This describes the product as
built, not a wishlist — see "Known gaps" at the end for what's intentionally
left out.

## Who it's for

One kind of user: a **buyer** at a company who has a real, spendable balance
with a single furniture shop. There's no shopper self-signup and no
seller/admin view — this is a demo of the ordering flow, run from one
laptop, but placing an order here is a genuine transaction against that
buyer's real balance on the shop's own system, not a local simulation.

## The core journey

1. **Log in.** The buyer enters their email and password.
2. **Browse the catalogue.** All furniture products are listed, grouped by
   category (Seating, Dining, Bedroom, etc.), each showing a picture, name,
   description, and price.
3. **Add to cart, or Buy right away.** Every product has two options:
   "Add to cart" for building up a multi-item order, or a **Buy** button that
   skips the cart entirely — one click purchases just that item immediately,
   still as a real, live-balance-checked payment.
4. **Review the cart.** For anything added to the cart, the buyer can see
   everything they've added, adjust quantities (or remove items), and see a
   running total.
5. **Place the order.** Confirming the cart (or clicking Buy on a single
   item) is the real payment step — it checks the buyer's actual, live
   balance and, if it fits, genuinely debits it. The cart is then cleared
   and the order recorded. If it doesn't fit, the buyer is told by how much
   and asked to adjust, and nothing is charged.
6. **See order history.** Past orders are listed with what was bought and
   when, alongside the buyer's current real balance.
7. **Or just ask.** Instead of browsing, the buyer can type a plain-English
   request to a shopping assistant — "find me a cheap black bar stool" or
   "buy the cheapest chair you have" — and it searches, reasons about which
   results actually match, and can place a real order on their behalf.

## Shopping assistant rules

- The buyer types one request at a time into a text box and gets one reply
  back — there's no back-and-forth conversation memory, so each request
  needs to stand on its own (referring back to "the second one" from an
  earlier answer won't work).
- The shop's own systems can only search by an exact category — nothing
  fuzzy, no price range, no colour filter. When a request needs that kind
  of judgement ("cheap", a colour, a vibe), the assistant fetches the plain,
  unfiltered list of matching products and works out which ones actually
  fit itself, rather than pretending the shop can filter for it or telling
  the buyer something isn't available just because it can't be searched for
  directly.
- When the buyer clearly asks it to buy something, the assistant places a
  real order — the same genuine, irreversible charge as the Buy button —
  and reports back exactly what it bought, for how much, and the new
  balance. If it's not clear which item is meant, it asks instead of
  guessing, and it will not buy anything speculatively.

## Balance rules

- The buyer's balance is **real** — it lives on the furniture shop's own
  system, not in this app. This app always shows the true, current figure
  rather than a number it's keeping track of itself.
- The buyer can see their balance at all times: in the top bar, and on the
  catalogue, cart, and order history pages, turning amber when it's running
  low and red when it's used up. If that live check can't be reached for a
  moment, the app says so plainly rather than showing a guessed number.
- **Placing an order is the actual payment**, whether it's the cart's
  "Place order" (possibly several items) or a product's **Buy** button
  (always exactly one of that item). Both genuinely debit the buyer's real
  balance on the shop's system — neither is recorded locally and then
  separately tallied.
- **An order that would go over balance is refused**, and the buyer sees
  exactly how far over it is and what their remaining balance is. Nothing is
  charged when this happens. This check cannot be bypassed from the browser
  — it's the shop's own system checking, not just a hidden button here.
- If the shop's payment system can't be reached when an order is submitted,
  the order is refused with a plain "try again" message, rather than being
  approved on a guess.

## Catalogue rules

- Each product has a name, description, category, price, and a picture
  (a stand-in emoji + colour, since there's no product photography yet).
- The catalogue is **live** — every time the browse screen is opened, the app
  checks in with the furniture shop's own product system for current names,
  categories, and prices (at most once a minute, since that check takes a
  few seconds; more frequent visits just reuse the last check). If that
  check can't reach the shop for some reason, the app quietly keeps showing
  whatever it last knew, rather than breaking the page.
- A product can be marked **out of stock**; buyers can't add it to their cart,
  and the "Add to cart" button reads "Unavailable" instead.
- If an item already in someone's cart goes out of stock before they order,
  they're told which item and asked to remove it before they can proceed.
- Prices shown in the cart are always the shop's **current** price. Once an
  order is placed, that order permanently remembers the price paid — so a
  later price change never rewrites history.

## Cart rules

- One row per product per buyer — adding a product already in the cart just
  bumps the quantity, it doesn't create a duplicate line.
- Quantity can be adjusted up or down; dropping it to zero removes the item.
- An empty cart can't be ordered — the buyer is told to add something first.

## Accounts & access

- Buyers log in with an email and password; passwords are never stored in
  plain text.
- Every page except the login screen requires being logged in — visiting any
  other page while signed out sends the buyer to the login screen.
- Wrong password and unknown email show the **same** generic message, so a
  stranger can't use the login form to find out which email addresses have
  accounts.
- Staying logged in lasts 7 days, after which the buyer needs to log in
  again.
- There's a demo account seeded for trying the app out: email
  `buyer@example.com`, password `password123`. Its balance is real and comes
  from the shop's own system, not a number this app assigned. The catalogue
  itself is a real furniture dataset (762 items across 17 categories),
  imported once from an external source and now stored locally, refreshed
  live on every visit.

## What the app deliberately does NOT do

- No sign-up screen — buyer accounts are set up ahead of time, not created by
  the buyer themselves.
- No admin screen — the catalogue is edited directly in the database, not
  through the app's UI (and there's no local budget left to edit — balance
  is entirely the shop's own system now).
- No shipping — placing an order records it and genuinely charges the
  buyer's real balance, but there's nothing beyond that (no delivery
  tracking, no fulfillment).
- No more than one buyer role — there's no manager view, no approvals
  workflow.
- No password reset or rate-limiting on login — acceptable for a local demo,
  not for a public one.
- No real product photography — pictures are an emoji plus a colour swatch.
- No separate "are you sure?" step before the shopping assistant completes a
  purchase it decides you clearly asked for — unlike the cart's disabled
  button, there's no extra click to override. It's told to ask first when
  a request is ambiguous, but that's a judgement call it's making, not a
  hard rule the app enforces.

## How to verify it works

Run through the core journey above using the demo account. In particular
check that:

- Signed-out visits to any page redirect to the login screen.
- Logging in with the wrong password or an unregistered email shows the same
  message either way.
- Adding items, changing quantities, and removing items in the cart update
  the total and balance-remaining figure immediately.
- Placing an order that fits the balance succeeds, clears the cart, shows up
  in order history, and — checked independently against the shop's own
  system — really did reduce the real balance by the order total.
- Attempting to place an order that exceeds the remaining balance is
  refused, with a message stating how much over it is, and the real balance
  is confirmed unchanged afterward.
- Asking the assistant something the shop can't search for directly (e.g.
  "the cheapest chair") gets a real answer worked out from the actual
  catalogue, not a "sorry, I can't search by price" refusal — and asking it
  to buy something specific results in a genuine order, reflected in order
  history and the real balance afterward.
