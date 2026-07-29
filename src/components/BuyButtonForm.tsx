"use client";

import { useActionState } from "react";
import { buyNow } from "@/lib/actions";
import { SubmitButton } from "@/components/SubmitButton";

/**
 * One-click purchase for a single product — a real charge against the
 * shop's API, bypassing the cart. Whatever the server says if it refuses
 * (insufficient balance, out of stock, API unreachable) renders right here;
 * success redirects to the order confirmation instead.
 */
export function BuyButtonForm({
  productId,
  disabled,
}: {
  productId: string;
  disabled: boolean;
}) {
  const [state, formAction] = useActionState(buyNow, null);

  return (
    <form action={formAction} className="mt-2">
      <input type="hidden" name="productId" value={productId} />

      {state?.error && (
        <p
          role="alert"
          className="mb-2 rounded-lg bg-red-50 px-2 py-1.5 text-xs font-medium text-red-700"
        >
          {state.error}
        </p>
      )}

      <SubmitButton
        pendingLabel="Buying…"
        disabled={disabled}
        className="w-full rounded-lg border border-brand-600 px-4 py-2 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50"
      >
        Buy
      </SubmitButton>
    </form>
  );
}
