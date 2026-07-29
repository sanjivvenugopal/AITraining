import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { readSession } from "@/lib/session";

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
  budgetCents: number;
};

/** The logged-in buyer, or null. Use on pages that work either way. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const userId = await readSession();
  if (!userId) return null;

  // Selecting explicit fields keeps passwordHash from ever leaving the database.
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, budgetCents: true },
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
  totalCents: number;
  spentCents: number;
  remainingCents: number;
  /** 0–100, clamped, for drawing the progress bar. */
  usedPercent: number;
};

/**
 * How much of the buyer's allowance is left.
 * Spend is derived by summing placed orders rather than kept as a running
 * total, so it can never drift out of step with the order history.
 */
export const getBudget = cache(async (user: CurrentUser): Promise<Budget> => {
  const { _sum } = await db.order.aggregate({
    where: { userId: user.id },
    _sum: { totalCents: true },
  });

  const spentCents = _sum.totalCents ?? 0;
  const totalCents = user.budgetCents;

  return {
    totalCents,
    spentCents,
    remainingCents: totalCents - spentCents,
    usedPercent:
      totalCents === 0
        ? 100
        : Math.min(100, Math.round((spentCents / totalCents) * 100)),
  };
});
