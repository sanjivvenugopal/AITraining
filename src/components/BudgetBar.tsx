import type { Budget } from "@/lib/dal";
import { formatMoney } from "@/lib/money";

// There's no longer a fixed "total budget" to measure against — the shop's
// ledger only ever reports a running balance, not an original allowance —
// so there's no meaningful percentage to draw a progress bar with. This is
// just an absolute low-balance cutoff for the amber warning.
const LOW_BALANCE_CENTS = 20000; // $200

/**
 * The buyer's real balance, fetched live from the furniture shop's own
 * account API. Turns amber under LOW_BALANCE_CENTS and red at zero or below;
 * shows a plain "unavailable" state if the live fetch failed rather than
 * guessing at a number.
 */
export function BudgetBar({ budget }: { budget: Budget }) {
  const { remainingCents } = budget;
  const unavailable = remainingCents === null;
  const exhausted = remainingCents !== null && remainingCents <= 0;
  const low = remainingCents !== null && remainingCents > 0 && remainingCents < LOW_BALANCE_CENTS;

  return (
    <section
      aria-labelledby="budget-heading"
      className="rounded-xl border border-brand-200 bg-white p-5 shadow-sm"
    >
      <h2 id="budget-heading" className="text-sm font-medium text-brand-700">
        Your balance
      </h2>

      {unavailable ? (
        <p className="mt-1 text-sm font-medium text-brand-600">
          Balance unavailable right now — showing your last known status.
          Try refreshing the page in a moment.
        </p>
      ) : (
        <>
          <p
            className={`mt-1 text-3xl font-semibold tabular-nums ${
              exhausted ? "text-red-600" : "text-brand-900"
            }`}
          >
            {formatMoney(Math.max(0, remainingCents))}
          </p>

          {exhausted && (
            <p className="mt-2 text-sm font-medium text-red-600">
              Your balance is fully committed. Remove items or speak to your
              manager.
            </p>
          )}
          {low && !exhausted && (
            <p className="mt-2 text-sm font-medium text-amber-700">
              Your balance is running low.
            </p>
          )}
        </>
      )}
    </section>
  );
}
