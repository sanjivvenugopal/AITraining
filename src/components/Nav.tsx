import Link from "next/link";
import { db } from "@/lib/db";
import { getBudget, type CurrentUser } from "@/lib/dal";
import { logout } from "@/lib/actions";
import { formatMoneyShort } from "@/lib/money";

/**
 * The top bar shown on every signed-in page: navigation, a live cart count,
 * the remaining balance at a glance, and sign out.
 */
export async function Nav({
  user,
  current,
}: {
  user: CurrentUser;
  current: "catalogue" | "cart" | "orders" | "assistant";
}) {
  const [cartCount, budget] = await Promise.all([
    db.cartItem.aggregate({
      where: { userId: user.id },
      _sum: { quantity: true },
    }),
    getBudget(),
  ]);

  const itemsInCart = cartCount._sum.quantity ?? 0;

  return (
    <header className="border-b border-brand-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-6 py-4">
        <Link href="/catalogue" className="text-lg font-semibold tracking-tight">
          Hearth <span className="text-brand-600">&amp;</span> Grain
        </Link>

        <nav aria-label="Main" className="flex items-center gap-1 text-sm">
          <NavLink href="/catalogue" active={current === "catalogue"}>
            Catalogue
          </NavLink>
          <NavLink href="/cart" active={current === "cart"}>
            Cart
            {itemsInCart > 0 && (
              <span className="ml-1.5 rounded-full bg-brand-600 px-1.5 py-0.5 text-xs font-semibold text-white tabular-nums">
                {itemsInCart}
              </span>
            )}
          </NavLink>
          <NavLink href="/orders" active={current === "orders"}>
            Orders
          </NavLink>
          <NavLink href="/assistant" active={current === "assistant"}>
            Ask
          </NavLink>
        </nav>

        <div className="ml-auto flex items-center gap-4 text-sm">
          <span
            className={`hidden rounded-full px-3 py-1 font-medium tabular-nums sm:inline ${
              budget.remainingCents === null
                ? "bg-brand-50 text-brand-600"
                : budget.remainingCents <= 0
                  ? "bg-red-50 text-red-700"
                  : "bg-emerald-50 text-emerald-800"
            }`}
            title="Balance remaining"
          >
            {budget.remainingCents === null
              ? "Balance unavailable"
              : `${formatMoneyShort(Math.max(0, budget.remainingCents))} left`}
          </span>

          <span className="hidden text-brand-600 md:inline">{user.name}</span>

          <form action={logout}>
            <button
              type="submit"
              className="rounded-md px-2 py-1 text-brand-600 underline-offset-4 hover:bg-brand-50 hover:underline"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}

function NavLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center rounded-md px-3 py-1.5 font-medium transition-colors ${
        active
          ? "bg-brand-100 text-brand-900"
          : "text-brand-600 hover:bg-brand-50"
      }`}
    >
      {children}
    </Link>
  );
}
