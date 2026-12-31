import { defineConfig } from "prisma/config";

// Settings for the Prisma command line only. The app connects through src/lib/db/prisma.ts.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node node_modules/tsx/dist/cli.mjs prisma/seed.ts",
  },
  datasource: {
    // Migrations need a direct connection, not the pooler. `prisma generate` runs without one.
    url: process.env.DIRECT_URL ?? "",
  },
});
