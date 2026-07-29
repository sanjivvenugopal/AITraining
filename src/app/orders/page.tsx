import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser, getBudget } from "@/lib/dal";
import { formatMoney } from "@/lib/money";
import { Nav } from "@/components/Nav";
import { BudgetBar } from "@/components/BudgetBar";

export const metadata = { title: "Orders — Hearth & Grain" };

const dateFormat = new Intl.DateTimeFormat("en-AU", {
  dateStyle: "medium",
  timeStyle: "short",
});

export default async function OrdersPage({
  searchParams,
}: {
  // In Next.js 16 searchParams arrives as a promise and must be awaited.
  searchParams: Promise<{ placed?: string }>;
}) {
  const user = await requireUser();
  const { placed } = await searchParams;

  const [orders, budget] = await Promise.all([
    db.order.findMany({
      where: { userId: user.id },
      include: { items: true },
      orderBy: { createdAt: "desc" },
    }),
    getBudget(),
  ]);

  // Only celebrate an order that really exists and really belongs to this buyer,
  // so a hand-edited ?placed= in the URL can't fake a confirmation.
  const requestedId = placed ? Number(placed) : null;
  const justPlacedId =
    requestedId !== null && orders.some((order) => order.id === requestedId)
      ? requestedId
      : null;

  return (
    <>
      <Nav user={user} current="orders" />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Your orders</h1>

        {justPlacedId !== null && (
          <p
            role="status"
            className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
          >
            Order #{justPlacedId} placed. Your balance has been updated.
          </p>
        )}

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
          <div>
            {orders.length === 0 ? (
              <div className="rounded-xl border border-brand-200 bg-white p-10 text-center">
                <p className="text-brand-700">
                  You haven&apos;t placed any orders yet.
                </p>
                <Link
                  href="/catalogue"
                  className="mt-4 inline-block rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Browse the catalogue
                </Link>
              </div>
            ) : (
              <ul className="space-y-4">
                {orders.map((order) => (
                  <li
                    key={order.id}
                    className={`overflow-hidden rounded-xl border bg-white ${
                      order.id === justPlacedId
                        ? "border-emerald-400 ring-2 ring-emerald-100"
                        : "border-brand-200"
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-brand-100 bg-brand-50/60 px-5 py-3">
                      <div>
                        <p className="font-semibold text-brand-900">
                          Order #{order.id}
                        </p>
                        <p className="text-xs text-brand-600">
                          {dateFormat.format(order.createdAt)}
                        </p>
                      </div>
                      <p className="text-lg font-semibold tabular-nums text-brand-900">
                        {formatMoney(order.totalCents)}
                      </p>
                    </div>

                    <ul className="divide-y divide-brand-100">
                      {order.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-baseline justify-between gap-4 px-5 py-2.5 text-sm"
                        >
                          <span className="text-brand-800">
                            {item.productName}
                            {item.quantity > 1 && (
                              <span className="text-brand-600">
                                {" "}
                                × {item.quantity}
                              </span>
                            )}
                          </span>
                          <span className="tabular-nums text-brand-700">
                            {formatMoney(item.unitPriceCents * item.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <aside className="space-y-4">
            <BudgetBar budget={budget} />
            <div className="rounded-xl border border-brand-200 bg-white p-5 text-sm">
              <dl className="space-y-2">
                <div className="flex justify-between">
                  <dt className="text-brand-600">Orders placed</dt>
                  <dd className="font-medium tabular-nums">{orders.length}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-brand-600">Total committed</dt>
                  <dd className="font-medium tabular-nums">
                    {formatMoney(
                      orders.reduce((sum, order) => sum + order.totalCents, 0),
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </aside>
        </div>
      </main>
    </>
  );
}
