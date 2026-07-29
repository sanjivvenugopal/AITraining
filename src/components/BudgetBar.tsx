import type { Budget } from "@/lib/dal";
import { formatMoney } from "@/lib/money";

/**
 * The buyer's remaining allowance, as a labelled progress bar.
 * Turns amber past 75% spent and red once nothing is left.
 */
export function BudgetBar({ budget }: { budget: Budget }) {
  const exhausted = budget.remainingCents <= 0;
  const nearlyGone = budget.usedPercent >= 75;

  const barColour = exhausted
    ? "bg-red-500"
    : nearlyGone
      ? "bg-amber-500"
      : "bg-emerald-600";

  return (
    <section
      aria-labelledby="budget-heading"
      className="rounded-xl border border-brand-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="budget-heading" className="text-sm font-medium text-brand-700">
          Budget remaining
        </h2>
        <p className="text-sm text-brand-600">
          {formatMoney(budget.spentCents)} spent of{" "}
          {formatMoney(budget.totalCents)}
        </p>
      </div>

      <p
        className={`mt-1 text-3xl font-semibold tabular-nums ${
          exhausted ? "text-red-600" : "text-brand-900"
        }`}
      >
        {formatMoney(Math.max(0, budget.remainingCents))}
      </p>

      <div
        className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-brand-100"
        role="progressbar"
        aria-valuenow={budget.usedPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Budget used"
      >
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColour}`}
          style={{ width: `${budget.usedPercent}%` }}
        />
      </div>

      {exhausted && (
        <p className="mt-2 text-sm font-medium text-red-600">
          Your budget is fully committed. Remove items or speak to your manager.
        </p>
      )}
    </section>
  );
}
