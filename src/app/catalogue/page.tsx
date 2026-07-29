import { db } from "@/lib/db";
import { requireUser, getBudget } from "@/lib/dal";
import { refreshCatalogueFromApi } from "@/lib/catalogue";
import { Nav } from "@/components/Nav";
import { BudgetBar } from "@/components/BudgetBar";
import { ProductCard } from "@/components/ProductCard";

export const metadata = { title: "Catalogue — Hearth & Grain" };

export default async function CataloguePage() {
  const user = await requireUser();

  // Pull the latest prices/names/categories from the shop's live catalogue
  // API before reading from the local table, so what's shown here is always
  // current. Add to cart / budget checks still run against the local table
  // (never the live response directly), which this keeps in sync.
  await refreshCatalogueFromApi();

  const [products, cartItems, budget] = await Promise.all([
    db.product.findMany({ orderBy: [{ category: "asc" }, { name: "asc" }] }),
    db.cartItem.findMany({
      where: { userId: user.id },
      select: { productId: true, quantity: true },
    }),
    getBudget(),
  ]);

  // productId -> quantity, so each card can show "2 in cart" without its own query.
  const cartQuantities = new Map(
    cartItems.map((item) => [item.productId, item.quantity]),
  );

  // Group into sections by category, preserving the sorted order above.
  const byCategory = new Map<string, typeof products>();
  for (const product of products) {
    const bucket = byCategory.get(product.category) ?? [];
    bucket.push(product);
    byCategory.set(product.category, bucket);
  }

  return (
    <>
      <Nav user={user} current="catalogue" />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <div className="mb-8 grid gap-6 md:grid-cols-[2fr_1fr]">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Welcome back, {user.name.split(" ")[0]}
            </h1>
            <p className="mt-1 text-brand-700/80">
              {products.length} pieces available. Add what you need, then review
              your cart before ordering.
            </p>
          </div>
          <BudgetBar budget={budget} />
        </div>

        {products.length === 0 ? (
          <p className="rounded-xl border border-brand-200 bg-white p-6 text-brand-700">
            The catalogue is empty. Run{" "}
            <span className="font-mono text-sm">npx prisma db seed</span> to load
            the demo products.
          </p>
        ) : (
          <div className="space-y-10">
            {[...byCategory.entries()].map(([category, items]) => (
              <section key={category}>
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-brand-600">
                  {category}
                </h2>
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      remainingCents={budget.remainingCents}
                      inCart={cartQuantities.get(product.id) ?? 0}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
