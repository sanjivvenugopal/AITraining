"use client";

import { useActionState } from "react";
import { placeOrder } from "@/lib/actions";
import { SubmitButton } from "@/components/SubmitButton";
import { formatMoney } from "@/lib/money";

/**
 * The confirm-order button plus whatever the server says if it refuses —
 * most often "this is over your remaining balance".
 */
export function PlaceOrderForm({
  totalCents,
  wouldExceedBudget,
}: {
  totalCents: number;
  /** Pre-checked here for a clear warning; the server checks again regardless. */
  wouldExceedBudget: boolean;
}) {
  const [state, formAction] = useActionState(placeOrder, null);

  return (
    <form action={formAction} className="space-y-3">
      {state?.error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
        >
          {state.error}
        </p>
      )}

      {wouldExceedBudget && !state?.error && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800">
          This order is over your remaining balance. Remove an item or two to
          continue.
        </p>
      )}

      <SubmitButton
        pendingLabel="Placing order…"
        disabled={wouldExceedBudget}
        className="w-full rounded-lg bg-brand-600 px-4 py-3 font-semibold text-white transition-colors hover:bg-brand-700"
      >
        Place order · {formatMoney(totalCents)}
      </SubmitButton>

      <p className="text-center text-xs text-brand-600">
        This commits {formatMoney(totalCents)} of your balance.
      </p>
    </form>
  );
}
