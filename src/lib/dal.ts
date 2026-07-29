import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readSession } from "@/lib/session";
import { getLiveBalanceCents } from "@/lib/balance";

// The single doorway to "who is logged in". Every page and every action asks
// this module rather than reading the cookie itself, so the check can't be
// forgotten in one place and enforced in another.
//
// `cache()` means that if one page render asks three times, the database is
// queried once.

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
};

/** The logged-in buyer, or null. Use on pages that work either way. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const userId = await readSession();
  if (!userId) return null;

  // Selecting explicit fields keeps passwordHash from ever leaving the database.
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });

  // Cookie is valid but the user is gone (e.g. the database was reset).
  return user ?? null;
});

/**
 * The logged-in buyer, or a redirect to the login page.
 * Use at the top of every page and action that requires an account.
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export type Budget = {
  /**
   * The buyer's real balance in cents, fetched live from the furniture
   * shop's own account API — null if that fetch failed (network hiccup,
   * API down), in which case the figure is unknown rather than zero.
   */
  remainingCents: number | null;
};

/**
 * How much the buyer can still spend, according to the shop's own ledger.
 * This app's database no longer tracks or enforces this — see the note on
 * budgetCents in schema.prisma.
 */
export const getBudget = cache(async (): Promise<Budget> => {
  return { remainingCents: await getLiveBalanceCents() };
});
