# Requirements — Hearth & Grain Buyer's App

What the app needs to do, in plain English. This describes the product as
built, not a wishlist — see "Known gaps" at the end for what's intentionally
left out.

## Who it's for

One kind of user: a **buyer** at a company who has been given a fixed budget
to spend on furniture from a single shop. There's no shopper self-signup, no
seller/admin view, and no payment step — this is a demo of the ordering and
budget-tracking flow, run from one laptop.

## The core journey

1. **Log in.** The buyer enters their email and password.
2. **Browse the catalogue.** All furniture products are listed, grouped by
   category (Seating, Dining, Bedroom, etc.), each showing a picture, name,
   description, and price.
3. **Add to cart.** The buyer adds products they want. Adding the same product
   again increases its quantity.
4. **Review the cart.** The buyer can see everything they've added, adjust
   quantities (or remove items), and see a running total.
5. **Place the order.** Confirming the order checks it against the buyer's
   remaining budget. If it fits, the order is recorded and the cart is
   cleared. If it doesn't fit, the buyer is told by how much and asked to
   adjust the cart.
6. **See order history.** Past orders are listed with what was bought and
   when, alongside how much of the budget has been spent and how much is
   left.

## Budget rules

- Every buyer has a **fixed budget** (a dollar allowance) assigned when their
  account is created.
- **Spend is calculated from actual placed orders** — it's not a number that
  can drift out of sync, because it's added up fresh each time rather than
  stored separately.
- The buyer can see their remaining budget at all times: on the catalogue,
  the cart, and the order history page, as a bar that turns amber when
  budget is running low and red when it's used up.
- **An order that would go over budget is refused**, and the buyer sees
  exactly how far over it is and what their remaining budget is. This check
  cannot be bypassed from the browser — it's enforced by the app itself, not
  just hidden buttons.
- If two orders were somehow placed at the exact same moment, the budget
  check still holds — the app won't let both through if only one fits.

## Catalogue rules

- Each product has a name, description, category, price, and a picture
  (a stand-in emoji + colour, since there's no product photography yet).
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
  `buyer@example.com`, password `password123`, with a $7,500 budget and 12
  demo products.

## What the app deliberately does NOT do

- No sign-up screen — buyer accounts are set up ahead of time, not created by
  the buyer themselves.
- No admin screen — budgets and the catalogue are edited directly in the
  database, not through the app's UI.
- No payment processing or shipping — placing an order just records it; there
  is no checkout beyond the budget check.
- No more than one buyer role — there's no manager view, no approvals
  workflow, no per-buyer budget editing from within the app.
- No password reset or rate-limiting on login — acceptable for a local demo,
  not for a public one.
- No real product photography — pictures are an emoji plus a colour swatch.

## How to verify it works

Run through the core journey above using the demo account. In particular
check that:

- Signed-out visits to any page redirect to the login screen.
- Logging in with the wrong password or an unregistered email shows the same
  message either way.
- Adding items, changing quantities, and removing items in the cart update
  the total and budget-remaining figure immediately.
- Placing an order that fits the budget succeeds, clears the cart, and shows
  up in order history with the budget correctly reduced.
- Attempting to place an order that exceeds the remaining budget is refused,
  with a message stating how much over budget it is.
