"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/dal";
import { createSession, destroySession } from "@/lib/session";
import { formatMoney } from "@/lib/money";
import { placeExternalOrder, getLiveBalanceCents } from "@/lib/balance";

// Everything that changes data lives here.
//
// These functions are reachable over the network, exactly like a public API —
// hiding a button in the UI does not stop someone calling the action directly.
// So every one of them starts by establishing who the caller is, and the budget
// rule is enforced here rather than in any page.

export type FormState = { error: string } | null;

const MAX_QUANTITY = 99;

// -- Authentication ---------------------------------------------------------

export async function login(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Enter both your email and password." };
  }

  const user = await db.user.findUnique({ where: { email } });

  // One message for "no such email" and "wrong password" alike. Distinguishing
  // them would let a stranger discover which email addresses have accounts.
  //
  // When the email is unknown there is no stored hash to check, so compare
  // against a dummy hash anyway. That keeps the response time roughly equal
  // either way, instead of leaking the answer through how fast we reply.
  const hash = user?.passwordHash ?? "$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";
  const passwordMatches = await bcrypt.compare(password, hash);

  if (!user || !passwordMatches) {
    return { error: "That email and password don't match an account." };
  }

  await createSession(user.id);
  redirect("/catalogue");
}

export async function logout(): Promise<void> {
  await destroySession();
  redirect("/login");
}

// -- Cart -------------------------------------------------------------------

export async function addToCart(formData: FormData): Promise<void> {
  const user = await requireUser();
  const productId = String(formData.get("productId") ?? "");
  if (!productId) return;

  // Confirm the product actually exists rather than trusting the submitted id.
  const product = await db.product.findUnique({
    where: { id: productId },
    select: { id: true, inStock: true },
  });
  if (!product || !product.inStock) return;

  const existing = await db.cartItem.findUnique({
    where: { userId_productId: { userId: user.id, productId } },
    select: { quantity: true },
  });

  await db.cartItem.upsert({
    where: { userId_productId: { userId: user.id, productId } },
    update: { quantity: Math.min(MAX_QUANTITY, (existing?.quantity ?? 0) + 1) },
    create: { userId: user.id, productId, quantity: 1 },
  });

  revalidatePath("/catalogue");
  revalidatePath("/cart");
}

export async function setCartQuantity(formData: FormData): Promise<void> {
  const user = await requireUser();
  const productId = String(formData.get("productId") ?? "");
  const quantity = Number(formData.get("quantity"));

  if (!productId || !Number.isInteger(quantity)) return;

  // Dropping to zero (or below) means "remove it".
  if (quantity <= 0) {
    await db.cartItem.deleteMany({ where: { userId: user.id, productId } });
  } else {
    await db.cartItem.updateMany({
      where: { userId: user.id, productId },
      data: { quantity: Math.min(MAX_QUANTITY, quantity) },
    });
  }

  revalidatePath("/catalogue");
  revalidatePath("/cart");
}

export async function removeFromCart(formData: FormData): Promise<void> {
  const user = await requireUser();
  const productId = String(formData.get("productId") ?? "");
  if (!productId) return;

  // Scoped to this user's own rows, so a guessed id can't delete anyone else's.
  await db.cartItem.deleteMany({ where: { userId: user.id, productId } });

  revalidatePath("/catalogue");
  revalidatePath("/cart");
}

// -- Orders -----------------------------------------------------------------

type OrderLine = {
  productId: string;
  quantity: number;
  productName: string;
  /** Used only if the shop's API response somehow omits this line's price. */
  fallbackUnitPriceCents: number;
};

type ChargeResult = { ok: true; orderId: number } | { ok: false; error: string };

/**
 * The shared real-payment step behind both "Place order" (cart, many lines)
 * and "Buy" (a single product, one line): charges the shop's own API, then
 * writes a matching local Order/OrderItem record. Does not touch the cart —
 * callers that need it cleared do that themselves afterwards.
 */
async function chargeAndRecordOrder(
  userId: string,
  lines: OrderLine[],
): Promise<ChargeResult> {
  // This is the real payment step: the shop's own API checks the buyer's
  // live balance and debits it atomically. There's no local budget left to
  // re-check here — see the note on budgetCents in schema.prisma.
  const result = await placeExternalOrder(
    lines.map((line) => ({ itemId: line.productId, quantity: line.quantity })),
  );

  if (!result.ok) {
    if (result.reason === "insufficient_funds") {
      const remainingCents = await getLiveBalanceCents();
      const orderTotalCents = lines.reduce(
        (sum, line) => sum + line.fallbackUnitPriceCents * line.quantity,
        0,
      );
      return {
        ok: false,
        error:
          remainingCents === null
            ? "Insufficient balance: this order is more than your remaining balance."
            : `Insufficient balance: this order is ${formatMoney(
                orderTotalCents - remainingCents,
              )} over your remaining balance of ${formatMoney(remainingCents)}.`,
      };
    }
    if (result.reason === "not_found") {
      // A product this app still has locally (never pruned on sync — see
      // catalogue.ts) has since disappeared from the shop's own catalogue.
      return {
        ok: false,
        error: "This item is no longer available. Remove it and try again.",
      };
    }
    // Network error, 5xx, or anything else unexpected — refuse rather than
    // guess, but never let it bubble up as an unhandled crash.
    return { ok: false, error: result.message };
  }

  // Prices come from what the shop's API actually charged, never recomputed
  // locally, so this app's own order history can't drift from the real charge.
  const unitPriceByProductId = new Map(
    result.items.map((item) => [item.itemId, item.unitPriceCents]),
  );

  try {
    const order = await db.order.create({
      data: {
        userId,
        totalCents: result.totalCents,
        items: {
          create: lines.map((line) => ({
            productId: line.productId,
            // Copied in, so editing the catalogue later can't rewrite history.
            productName: line.productName,
            quantity: line.quantity,
            unitPriceCents:
              unitPriceByProductId.get(line.productId) ?? line.fallbackUnitPriceCents,
          })),
        },
      },
      select: { id: true },
    });
    return { ok: true, orderId: order.id };
  } catch (error) {
    // The shop's API has already charged the buyer at this point — this
    // only fails to record the local receipt/history, so it's logged loudly
    // rather than silently swallowed.
    console.error(
      `Order ${result.orderId} was placed and paid via the shop's API, but saving local order history failed.`,
      error,
    );
    throw error;
  }
}

export async function placeOrder(
  _prevState: FormState,
  _formData: FormData,
): Promise<FormState> {
  const user = await requireUser();

  const cart = await db.cartItem.findMany({
    where: { userId: user.id },
    include: { product: true },
  });

  if (cart.length === 0) {
    return { error: "Your cart is empty." };
  }

  const outOfStock = cart.filter((item) => !item.product.inStock);
  if (outOfStock.length > 0) {
    return {
      error: `${outOfStock[0].product.name} is no longer available. Remove it to continue.`,
    };
  }

  const result = await chargeAndRecordOrder(
    user.id,
    cart.map((item) => ({
      productId: item.productId,
      quantity: item.quantity,
      productName: item.product.name,
      fallbackUnitPriceCents: item.product.priceCents,
    })),
  );

  if (!result.ok) {
    return { error: result.error };
  }

  await db.cartItem.deleteMany({ where: { userId: user.id } });

  revalidatePath("/catalogue");
  revalidatePath("/cart");
  revalidatePath("/orders");
  redirect(`/orders?placed=${result.orderId}`);
}

/**
 * One-click purchase of a single product, bypassing the cart entirely.
 * Same real payment step as "Place order" — see chargeAndRecordOrder.
 */
export async function buyNow(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const productId = String(formData.get("productId") ?? "");
  if (!productId) {
    return { error: "Something went wrong — please try again." };
  }

  // Confirm the product actually exists rather than trusting the submitted id.
  const product = await db.product.findUnique({ where: { id: productId } });
  if (!product) {
    return { error: "This item is no longer available." };
  }
  if (!product.inStock) {
    return { error: `${product.name} is no longer available.` };
  }

  const result = await chargeAndRecordOrder(user.id, [
    {
      productId: product.id,
      quantity: 1,
      productName: product.name,
      fallbackUnitPriceCents: product.priceCents,
    },
  ]);

  if (!result.ok) {
    return { error: result.error };
  }

  revalidatePath("/catalogue");
  revalidatePath("/orders");
  redirect(`/orders?placed=${result.orderId}`);
}
