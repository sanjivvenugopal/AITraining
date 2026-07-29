// Fills the database with demo data. Safe to run as often as you like —
// it updates existing rows rather than creating duplicates.
//
//   npx prisma db seed
//
// The catalogue below is a snapshot pulled from a real furniture dataset by
// prisma/import-catalog.ts. To refresh it from the source again, run
// `npm run db:import-catalog` (needs MONGODB_URI in .env).

import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import bcrypt from "bcryptjs";
import PRODUCTS from "./catalog-data.json";

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL ?? "file:./dev.db",
});
const db = new PrismaClient({ adapter });

const DEMO_BUYER = {
  email: "buyer@example.com",
  password: "password123",
  name: "Sam Buyer",
  // Vestigial — the buyer's real balance comes live from the furniture
  // shop's own API (src/lib/balance.ts), not this column. Still required
  // because the schema column is NOT NULL; see the note in schema.prisma.
  budgetCents: 750000,
};

async function main() {
  for (const product of PRODUCTS) {
    // inStock is left out of `update` so re-seeding never undoes a manual
    // "mark out of stock" edit made through db:studio.
    const { id, inStock, ...fields } = product;
    await db.product.upsert({
      where: { id },
      update: fields,
      create: { id, inStock, ...fields },
    });
  }
  console.log(`✓ ${PRODUCTS.length} products in the catalogue`);

  const passwordHash = await bcrypt.hash(DEMO_BUYER.password, 10);
  await db.user.upsert({
    where: { email: DEMO_BUYER.email },
    // Reset the password and budget on re-seed so the demo login always works,
    // but leave any orders the buyer has already placed alone.
    update: {
      name: DEMO_BUYER.name,
      passwordHash,
      budgetCents: DEMO_BUYER.budgetCents,
    },
    create: {
      email: DEMO_BUYER.email,
      name: DEMO_BUYER.name,
      passwordHash,
      budgetCents: DEMO_BUYER.budgetCents,
    },
  });

  console.log("✓ demo buyer ready");
  console.log(`    email:    ${DEMO_BUYER.email}`);
  console.log(`    password: ${DEMO_BUYER.password}`);
  console.log("    balance:  fetched live from the shop's API, not seeded here");
}

main()
  .then(() => db.$disconnect())
  .catch(async (error) => {
    console.error("Seeding failed:", error);
    await db.$disconnect();
    process.exit(1);
  });
