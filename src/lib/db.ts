import "server-only";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

// The single database connection used by the whole app. Import `db` from here;
// never call `new PrismaClient()` anywhere else.
//
// The connection is stashed on `globalThis` because Next.js reloads modules on
// every file save in development. Without this, each save would open another
// connection until SQLite refused to open any more.

function createClient() {
  const adapter = new PrismaBetterSqlite3({
    // Resolved relative to the project root, matching what the Prisma CLI does.
    url: process.env.DATABASE_URL ?? "file:./dev.db",
  });
  return new PrismaClient({ adapter });
}

const globalForDb = globalThis as unknown as {
  db: ReturnType<typeof createClient> | undefined;
};

export const db = globalForDb.db ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForDb.db = db;
}
