import { addToCart } from "@/lib/actions";
import { formatMoney } from "@/lib/money";
import { SubmitButton } from "@/components/SubmitButton";
import { BuyButtonForm } from "@/components/BuyButtonForm";

type ProductCardProps = {
  product: {
    id: string;
    name: string;
    description: string;
    category: string;
    priceCents: number;
    emoji: string;
    accent: string;
    inStock: boolean;
  };
  /**
   * Used only to warn the buyer early — the real check happens on the
   * server. Null when the live balance couldn't be fetched; the warning is
   * skipped rather than guessed at.
   */
  remainingCents: number | null;
  /** How many of this product are already in the cart, if any. */
  inCart: number;
};

export function ProductCard({ product, remainingCents, inCart }: ProductCardProps) {
  const overBudget = remainingCents !== null && product.priceCents > remainingCents;

  return (
    <article className="flex flex-col overflow-hidden rounded-xl border border-brand-200 bg-white shadow-sm transition-shadow hover:shadow-md">
      {/* Stand-in for product photography. See the note in schema.prisma. */}
      <div
        className={`flex h-36 items-center justify-center bg-gradient-to-br ${product.accent}`}
        aria-hidden="true"
      >
        <span className="text-5xl drop-shadow-sm">{product.emoji}</span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-brand-600">
          {product.category}
        </p>
        <h3 className="mt-1 font-semibold leading-snug text-brand-900">
          {product.name}
        </h3>
        <p className="mt-1.5 flex-1 text-sm leading-relaxed text-brand-700/80">
          {product.description}
        </p>

        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-lg font-semibold tabular-nums text-brand-900">
            {formatMoney(product.priceCents)}
          </p>

          {inCart > 0 && (
            <span className="rounded-full bg-brand-100 px-2 py-0.5 text-xs font-medium text-brand-700 tabular-nums">
              {inCart} in cart
            </span>
          )}
        </div>

        {overBudget && (
          <p className="mt-2 text-xs font-medium text-amber-700">
            More than your remaining balance
          </p>
        )}

        <form action={addToCart} className="mt-3">
          <input type="hidden" name="productId" value={product.id} />
          <SubmitButton
            pendingLabel="Adding…"
            disabled={!product.inStock}
            className="w-full rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
          >
            {product.inStock ? "Add to cart" : "Unavailable"}
          </SubmitButton>
        </form>

        {/* Skips the cart entirely — a real, immediate charge for just this item. */}
        <BuyButtonForm productId={product.id} disabled={!product.inStock} />
      </div>
    </article>
  );
}
