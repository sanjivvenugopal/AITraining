import "server-only";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { placeExternalOrder, getLiveBalanceCents } from "@/lib/balance";

// The real-payment step, shared by every place an order can originate from:
// the cart ("Place order"), a single product ("Buy"), and the shopping
// assistant's place_order tool (src/lib/agentTools.ts). One implementation
// means the charge, the error wording, and the local receipt-writing can't
// drift apart between those entry points.

export type OrderLine = {
  productId: string;
  quantity: number;
  productName: string;
  /** Used only if the shop's API response somehow omits this line's price. */
  fallbackUnitPriceCents: number;
};

export type ChargeResult = { ok: true; orderId: number } | { ok: false; error: string };

export async function chargeAndRecordOrder(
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
