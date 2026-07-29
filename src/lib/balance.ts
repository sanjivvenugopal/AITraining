import "server-only";
import { randomUUID } from "node:crypto";

// Talks to the furniture shop's own account/order API. This is the real
// source of truth for how much the buyer can still spend — the local
// database no longer decides that (see the note on budgetCents in
// schema.prisma). Both endpoints identify the buyer via API_USER_ID; this
// app only ever has the one demo buyer, so there's no per-user mapping to
// maintain.

const API_BASE = "https://day1.training.cognitivo.com.au";

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    ...(process.env.API_KEY ? { "x-api-key": process.env.API_KEY } : {}),
    ...extra,
  };
}

function requireUserId(): string {
  const userId = process.env.API_USER_ID;
  if (!userId) {
    throw new Error("API_USER_ID is missing from .env — see .env.example.");
  }
  return userId;
}

/**
 * The buyer's real, current balance in cents, or null if it couldn't be
 * fetched (network error, API down). Callers should show a "balance
 * unavailable" state rather than guessing at a number when this is null.
 */
export async function getLiveBalanceCents(): Promise<number | null> {
  try {
    const res = await fetch(`${API_BASE}/users/${requireUserId()}`, {
      headers: authHeaders(),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Balance API returned ${res.status}`);

    const data: { balance: number } = await res.json();
    return Math.round(data.balance * 100);
  } catch (error) {
    console.error("Failed to fetch live balance.", error);
    return null;
  }
}

export type ExternalOrderResult =
  | { ok: true; orderId: string; items: { itemId: string; unitPriceCents: number }[]; totalCents: number }
  | { ok: false; reason: "insufficient_funds"; message: string }
  | { ok: false; reason: "not_found"; message: string }
  | { ok: false; reason: "error"; message: string };

/**
 * Places the order against the shop's real ledger — this is the actual
 * payment. A 402 response means the live balance can't cover it (the API
 * checks this itself, atomically, so there's no local race window to guard
 * against). A 404 means an item_id this app still has locally has since
 * disappeared from the shop's own catalogue (this app's Product table is
 * only ever upserted, never pruned — see catalogue.ts). Any other failure
 * (network, 5xx) is reported generically rather than assumed to be one or
 * the other.
 */
export async function placeExternalOrder(
  items: { itemId: string; quantity: number }[],
): Promise<ExternalOrderResult> {
  try {
    const res = await fetch(`${API_BASE}/orders`, {
      method: "POST",
      headers: authHeaders({
        "Content-Type": "application/json",
        // Lets a retry of this exact request be safe instead of double-charging.
        "Idempotency-Key": randomUUID(),
      }),
      body: JSON.stringify({
        user_id: requireUserId(),
        items: items.map((item) => ({ item_id: item.itemId, quantity: item.quantity })),
      }),
    });

    if (res.status === 402) {
      const body: { detail: string } = await res.json();
      return { ok: false, reason: "insufficient_funds", message: body.detail };
    }
    if (res.status === 404) {
      const body: { detail?: string } = await res.json().catch(() => ({}));
      return {
        ok: false,
        reason: "not_found",
        message: body.detail ?? "One of the items in this order no longer exists.",
      };
    }
    if (!res.ok) {
      throw new Error(`Order API returned ${res.status}`);
    }

    const result: {
      order_id: string;
      items: { item_id: string; unit_price: number }[];
      total_price: number;
    } = await res.json();

    return {
      ok: true,
      orderId: result.order_id,
      items: result.items.map((item) => ({
        itemId: item.item_id,
        unitPriceCents: Math.round(item.unit_price * 100),
      })),
      totalCents: Math.round(result.total_price * 100),
    };
  } catch (error) {
    console.error("Failed to place order against the shop's API.", error);
    return {
      ok: false,
      reason: "error",
      message: "Couldn't reach the shop's payment system just now. Please try again.",
    };
  }
}
