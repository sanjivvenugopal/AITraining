import "server-only";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { toProduct, type SourceProduct } from "@/lib/catalogue-mapping";

const SEARCH_INDEX_URL =
  "https://day1.training.cognitivo.com.au/catalogue/search-index";

// The live API is real but slow (multi-second responses) and this catalogue
// doesn't change second-to-second, so a full sync runs at most once per this
// window rather than blocking every single catalogue page view on it.
const SYNC_INTERVAL_MS = 60_000;
let lastSyncedAt = 0;

/**
 * Refreshes the local Product table from the shop's live catalogue API.
 * Existing rows are updated in place (matched by id); nothing is ever
 * deleted here, so carts and past orders referencing a product keep working
 * even if that item later drops out of the live feed.
 *
 * Failures are logged and swallowed rather than thrown, so a network hiccup
 * during a demo never breaks the catalogue page — it just falls back to
 * whatever was synced last time.
 */
export async function refreshCatalogueFromApi(): Promise<void> {
  if (Date.now() - lastSyncedAt < SYNC_INTERVAL_MS) return;

  try {
    const res = await fetch(SEARCH_INDEX_URL, {
      headers: process.env.API_KEY ? { "x-api-key": process.env.API_KEY } : undefined,
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`Catalogue API returned ${res.status}`);
    }

    const items: SourceProduct[] = await res.json();
    const products = items.map(toProduct);
    if (products.length === 0) return;

    // One bulk upsert instead of one query per product, so syncing hundreds
    // of rows stays fast. `inStock` is left out of both the column list and
    // the UPDATE clause, so SQLite's own column default applies only on
    // first insert — a manual "mark out of stock" edit made through
    // db:studio is never undone by a later sync.
    const rows = products.map(
      (p) =>
        Prisma.sql`(${p.id}, ${p.name}, ${p.description}, ${p.category}, ${p.priceCents}, ${p.emoji}, ${p.accent})`,
    );
    await db.$executeRaw`
      INSERT INTO "Product" ("id", "name", "description", "category", "priceCents", "emoji", "accent")
      VALUES ${Prisma.join(rows, ", ")}
      ON CONFLICT("id") DO UPDATE SET
        "name" = excluded."name",
        "description" = excluded."description",
        "category" = excluded."category",
        "priceCents" = excluded."priceCents",
        "emoji" = excluded."emoji",
        "accent" = excluded."accent"
    `;

    lastSyncedAt = Date.now();
  } catch (error) {
    console.error(
      "Catalogue API sync failed — showing the last-known catalogue instead.",
      error,
    );
  }
}
