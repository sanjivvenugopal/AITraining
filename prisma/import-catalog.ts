// One-off import: pulls the furniture catalogue from the training MongoDB
// instance into prisma/catalog-data.json, the offline snapshot that
// prisma/seed.ts loads on `db:seed` / `db:reset`.
//
//   npx tsx prisma/import-catalog.ts     (or: npm run db:import-catalog)
//
// The /catalogue page no longer depends on this snapshot at runtime — it
// refreshes live from the shop's catalogue API on every visit (see
// src/lib/catalogue.ts). This script exists so a freshly cloned project
// still has a real-looking catalogue before its first page load, and so the
// database can be reset without needing network access to either source.
//
// Safe to re-run. It wipes existing Order/CartItem/OrderItem/Product rows
// (orders and carts reference products, so they have to go first) and
// reloads the catalogue fresh from MongoDB.

import "dotenv/config";
import { writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { toProduct, type SourceProduct } from "../src/lib/catalogue-mapping";

async function main() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error(
      "MONGODB_URI is missing from .env — see .env.example for the shape.",
    );
  }

  const mongo = new MongoClient(mongoUri);
  await mongo.connect();
  const source = await mongo
    .db()
    .collection<SourceProduct>("catalog")
    // Drop the embedded photo field — this app doesn't use real photos.
    .find({}, { projection: { image_url: 0 } })
    .toArray();
  await mongo.close();

  const products = source.map(toProduct);

  writeFileSync(
    new URL("./catalog-data.json", import.meta.url),
    JSON.stringify(products, null, 2) + "\n",
  );

  const adapter = new PrismaBetterSqlite3({
    url: process.env.DATABASE_URL ?? "file:./dev.db",
  });
  const db = new PrismaClient({ adapter });

  // Replace the catalogue wholesale. Orders and cart rows are cleared first —
  // a Product can't be deleted while an OrderItem still references it.
  await db.$transaction([
    db.orderItem.deleteMany(),
    db.order.deleteMany(),
    db.cartItem.deleteMany(),
    db.product.deleteMany(),
    db.product.createMany({ data: products }),
  ]);

  console.log(`✓ Imported ${products.length} products from MongoDB`);
  console.log("✓ Cleared existing carts/orders (they referenced the old catalogue)");
  console.log("✓ Snapshot written to prisma/catalog-data.json");

  await db.$disconnect();
}

main().catch((error) => {
  console.error("Import failed:", error);
  process.exit(1);
});
