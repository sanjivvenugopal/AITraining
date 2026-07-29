import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, getBudget } from "@/lib/dal";
import { setCartQuantity, removeFromCart } from "@/lib/actions";
import { formatMoney } from "@/lib/money";
import { Nav } from "@/components/Nav";
import { BudgetBar } from "@/components/BudgetBar";
import { SubmitButton } from "@/components/SubmitButton";
import { PlaceOrderForm } from "./PlaceOrderForm";

export const metadata = { title: "Cart — Hearth & Grain" };

export default async function CartPage() {
  const user = await requireUser();

  const [items, budget] = await Promise.all([
    db.cartItem.findMany({
      where: { userId: user.id },
      include: { product: true },
      orderBy: { createdAt: "asc" },
    }),
    getBudget(),
  ]);

  const totalCents = items.reduce(
    (sum, item) => sum + item.product.priceCents * item.quantity,
    0,
  );

  return (
    <>
      <Nav user={user} current="cart" />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Your cart</h1>

        {items.length === 0 ? (
          <div className="mt-6 rounded-xl border border-brand-200 bg-white p-10 text-center">
            <p className="text-brand-700">Your cart is empty.</p>
            <Link
              href="/catalogue"
              className="mt-4 inline-block rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Browse the catalogue
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
            <ul className="space-y-3">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center gap-4 rounded-xl border border-brand-200 bg-white p-4"
                >
                  <div
                    className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-2xl ${item.product.accent}`}
                    aria-hidden="true"
                  >
                    {item.product.emoji}
                  </div>

                  <div className="min-w-40 flex-1">
                    <p className="font-semibold text-brand-900">
                      {item.product.name}
                    </p>
                    <p className="text-sm text-brand-600">
                      {formatMoney(item.product.priceCents)} each
                    </p>
                  </div>

                  {/* Quantity: two single-purpose forms rather than a live-updating
                      input, so it keeps working without JavaScript. */}
                  <div className="flex items-center gap-1.5">
                    <QuantityButton
                      productId={item.productId}
                      quantity={item.quantity - 1}
                      label={`Decrease quantity of ${item.product.name}`}
                    >
                      −
                    </QuantityButton>
                    <span className="w-8 text-center font-medium tabular-nums">
                      {item.quantity}
                    </span>
                    <QuantityButton
                      productId={item.productId}
                      quantity={item.quantity + 1}
                      label={`Increase quantity of ${item.product.name}`}
                    >
                      +
                    </QuantityButton>
                  </div>

                  <p className="w-24 text-right font-semibold tabular-nums text-brand-900">
                    {formatMoney(item.product.priceCents * item.quantity)}
                  </p>

                  <form action={removeFromCart}>
                    <input
                      type="hidden"
                      name="productId"
                      value={item.productId}
                    />
                    <SubmitButton
                      pendingLabel="…"
                      className="rounded-md px-2 py-1 text-sm text-brand-600 underline-offset-4 hover:bg-brand-50 hover:underline"
                    >
                      Remove
                    </SubmitButton>
                  </form>
                </li>
              ))}
            </ul>

            <aside className="space-y-4">
              <BudgetBar budget={budget} />

              <div className="rounded-xl border border-brand-200 bg-white p-5">
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-brand-600">Items</dt>
                    <dd className="font-medium tabular-nums">
                      {items.reduce((n, item) => n + item.quantity, 0)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-brand-100 pt-2 text-base">
                    <dt className="font-semibold">Order total</dt>
                    <dd className="font-semibold tabular-nums">
                      {formatMoney(totalCents)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-brand-600">Balance after ordering</dt>
                    <dd
                      className={`font-medium tabular-nums ${
                        budget.remainingCents === null
                          ? "text-brand-600"
                          : budget.remainingCents - totalCents < 0
                            ? "text-red-600"
                            : "text-emerald-700"
                      }`}
                    >
                      {budget.remainingCents === null
                        ? "Unknown"
                        : formatMoney(budget.remainingCents - totalCents)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4">
                  <PlaceOrderForm
                    totalCents={totalCents}
                    // Unknown balance (live fetch failed) isn't treated as
                    // "over budget" here — the server checks for real at
                    // submit time regardless of this early hint.
                    wouldExceedBudget={
                      budget.remainingCents !== null && totalCents > budget.remainingCents
                    }
                  />
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}

/** One step up or down on a cart line's quantity. */
function QuantityButton({
  productId,
  quantity,
  label,
  children,
}: {
  productId: string;
  quantity: number;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <form action={setCartQuantity}>
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="quantity" value={quantity} />
      <SubmitButton
        pendingLabel="·"
        className="h-8 w-8 rounded-md border border-brand-200 text-lg leading-none text-brand-700 hover:bg-brand-50"
      >
        <span aria-hidden="true">{children}</span>
        <span className="sr-only">{label}</span>
      </SubmitButton>
    </form>
  );
}
