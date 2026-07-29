// Fills the database with demo data. Safe to run as often as you like —
// it updates existing rows rather than creating duplicates.
//
//   npx prisma db seed
//
// The products are invented. Replace the PRODUCTS array below with real data
// when there is some.

import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import bcrypt from "bcryptjs";

const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL ?? "file:./dev.db",
});
const db = new PrismaClient({ adapter });

/** Stable ids so re-seeding updates rows instead of piling up new ones. */
const PRODUCTS = [
  {
    id: "sofa-linen-3seat",
    name: "Halden 3-Seater Sofa",
    description:
      "Deep-seated linen sofa with a solid oak frame and feather-blend cushions.",
    category: "Seating",
    priceCents: 249900,
    emoji: "🛋️",
    accent: "from-amber-100 to-orange-200",
  },
  {
    id: "chair-armchair-boucle",
    name: "Wren Bouclé Armchair",
    description:
      "Rounded lounge chair in textured bouclé, sized for smaller living rooms.",
    category: "Seating",
    priceCents: 89900,
    emoji: "🪑",
    accent: "from-rose-100 to-rose-200",
  },
  {
    id: "chair-dining-oak-pair",
    name: "Ashby Dining Chairs (Pair)",
    description:
      "Two solid-oak dining chairs with woven rush seats. Stackable.",
    category: "Dining",
    priceCents: 64900,
    emoji: "🪑",
    accent: "from-lime-100 to-emerald-200",
  },
  {
    id: "table-dining-oak-6",
    name: "Fenwick Dining Table",
    description:
      "Six-seater oak table with a hand-oiled finish and tapered legs.",
    category: "Dining",
    priceCents: 179900,
    emoji: "🍽️",
    accent: "from-emerald-100 to-teal-200",
  },
  {
    id: "desk-oak-writing",
    name: "Merrow Writing Desk",
    description:
      "Compact desk with two drawers and a cable channel along the back edge.",
    category: "Workspace",
    priceCents: 119900,
    emoji: "🗄️",
    accent: "from-sky-100 to-blue-200",
  },
  {
    id: "chair-office-ergo",
    name: "Pivot Task Chair",
    description:
      "Mesh-backed office chair with adjustable lumbar support and armrests.",
    category: "Workspace",
    priceCents: 74900,
    emoji: "💼",
    accent: "from-slate-100 to-slate-300",
  },
  {
    id: "bed-queen-uphol",
    name: "Sorrel Upholstered Bed",
    description:
      "Queen bed frame with a channel-stitched headboard and slatted base.",
    category: "Bedroom",
    priceCents: 199900,
    emoji: "🛏️",
    accent: "from-indigo-100 to-violet-200",
  },
  {
    id: "wardrobe-2door-oak",
    name: "Calder Two-Door Wardrobe",
    description:
      "Full-height wardrobe with a hanging rail, top shelf and soft-close doors.",
    category: "Bedroom",
    priceCents: 154900,
    emoji: "🚪",
    accent: "from-purple-100 to-fuchsia-200",
  },
  {
    id: "bookcase-5shelf",
    name: "Ledger Five-Shelf Bookcase",
    description:
      "Tall open bookcase in oak veneer with an anti-tip wall bracket included.",
    category: "Storage",
    priceCents: 84900,
    emoji: "📚",
    accent: "from-yellow-100 to-amber-200",
  },
  {
    id: "sideboard-walnut",
    name: "Ellery Walnut Sideboard",
    description:
      "Low sideboard with three drawers and two cupboards. Walnut veneer.",
    category: "Storage",
    priceCents: 139900,
    emoji: "🗃️",
    accent: "from-orange-100 to-red-200",
  },
  {
    id: "lamp-floor-arc",
    name: "Nyle Arc Floor Lamp",
    description:
      "Brushed-brass arc lamp with a marble base and a dimmable warm bulb.",
    category: "Lighting",
    priceCents: 42900,
    emoji: "💡",
    accent: "from-amber-100 to-yellow-200",
  },
  {
    id: "rug-wool-large",
    name: "Tamsin Wool Rug 200×300",
    description:
      "Hand-loomed wool rug in a low pile, suitable for high-traffic rooms.",
    category: "Soft furnishings",
    priceCents: 59900,
    emoji: "🧶",
    accent: "from-teal-100 to-cyan-200",
  },
];

const DEMO_BUYER = {
  email: "buyer@example.com",
  password: "password123",
  name: "Sam Buyer",
  budgetCents: 750000, // $7,500 to spend
};

async function main() {
  for (const product of PRODUCTS) {
    const { id, ...fields } = product;
    await db.product.upsert({
      where: { id },
      update: fields,
      create: { id, ...fields },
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
  console.log(`    budget:   $${(DEMO_BUYER.budgetCents / 100).toFixed(2)}`);
}

main()
  .then(() => db.$disconnect())
  .catch(async (error) => {
    console.error("Seeding failed:", error);
    await db.$disconnect();
    process.exit(1);
  });
