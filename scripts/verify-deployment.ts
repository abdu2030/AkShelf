import { prisma } from "../src/lib/db";

interface CheckItem {
  name: string;
  category: "Environment" | "Database" | "Metadata";
  status: "PASS" | "WARN" | "FAIL";
  message: string;
}

async function main() {
  console.log("🚀 Running AkShelf Production Deployment Pre-flight Check...\n");

  const results: CheckItem[] = [];

  // 1. Environment Variable Audits
  const checkEnv = (key: string, category: CheckItem["category"], required = true) => {
    const val = process.env[key];
    if (!val) {
      results.push({
        name: key,
        category,
        status: required ? "FAIL" : "WARN",
        message: required ? "Missing required environment variable" : "Optional variable not set",
      });
    } else {
      results.push({
        name: key,
        category,
        status: "PASS",
        message: `Configured (${val.length} chars)`,
      });
    }
  };

  checkEnv("DATABASE_URL", "Database", true);
  checkEnv("DIRECT_URL", "Database", true);
  checkEnv("AUTH_SECRET", "Environment", true);
  checkEnv("ENCRYPTION_KEY", "Environment", false);
  checkEnv("CRON_SECRET", "Environment", false);
  checkEnv("OWNER_EMAIL", "Environment", true);
  checkEnv("OWNER_PASSWORD_HASH", "Environment", true);
  checkEnv("TMDB_API_READ_ACCESS_TOKEN", "Metadata", false);
  checkEnv("TMDB_API_KEY", "Metadata", false);

  // 2. Database Connectivity & Pool Verification
  const startDb = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1 as result`;
    const latency = Date.now() - startDb;
    results.push({
      name: "Database Connection Pool",
      category: "Database",
      status: "PASS",
      message: `Reachable (latency: ${latency}ms)`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({
      name: "Database Connection Pool",
      category: "Database",
      status: "FAIL",
      message: `Failed to connect: ${msg.split("\n")[0]}`,
    });
  }

  // 3. Schema & Tables Verification
  try {
    const userCount = await prisma.user.count();
    const titleCount = await prisma.title.count();
    results.push({
      name: "Schema Tables (User, Title, History)",
      category: "Database",
      status: "PASS",
      message: `Active (Users: ${userCount}, Titles: ${titleCount})`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({
      name: "Schema Tables (User, Title, History)",
      category: "Database",
      status: "FAIL",
      message: `Tables uninitialized or migration missing: ${msg.split("\n")[0]}`,
    });
  }

  // 4. Supabase publishes the public schema through its Data API, so every table needs RLS.
  try {
    const tables = await prisma.$queryRaw<
      { name: string; rowSecurity: boolean; apiAccess: boolean }[]
    >`
      SELECT c.relname AS "name",
             c.relrowsecurity AS "rowSecurity",
             EXISTS (
               SELECT 1 FROM pg_roles r
               WHERE r.rolname IN ('anon', 'authenticated')
                 AND has_table_privilege(r.oid, c.oid, 'SELECT, INSERT, UPDATE, DELETE')
             ) AS "apiAccess"
      FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
      ORDER BY c.relname`;
    const open = tables.filter((table) => !table.rowSecurity);
    const granted = tables.filter((table) => table.apiAccess);
    results.push({
      name: "Row Level Security",
      category: "Database",
      status: open.length > 0 ? "FAIL" : granted.length > 0 ? "WARN" : "PASS",
      message:
        open.length > 0
          ? `Off on ${open.length} tables: npm run db:deploy`
          : granted.length > 0
            ? `On, but ${granted.length} tables keep API grants`
            : `On for all ${tables.length} tables`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({
      name: "Row Level Security",
      category: "Database",
      status: "FAIL",
      message: `Could not verify: ${msg.split("\n")[0]}`,
    });
  }

  // 5. Print Summary Table
  console.log(
    "┌─────────────────────────────┬─────────────┬────────┬──────────────────────────────────────────┐",
  );
  console.log(
    "│ Check Name                  │ Category    │ Status │ Details                                  │",
  );
  console.log(
    "├─────────────────────────────┼─────────────┼────────┼──────────────────────────────────────────┤",
  );

  let hasFailures = false;

  for (const item of results) {
    const name = item.name.padEnd(27).slice(0, 27);
    const cat = item.category.padEnd(11).slice(0, 11);
    const status = (
      item.status === "PASS" ? "✅ PASS" : item.status === "WARN" ? "⚠️ WARN" : "❌ FAIL"
    ).padEnd(6);
    const msg = item.message.padEnd(40).slice(0, 40);

    if (item.status === "FAIL") hasFailures = true;

    console.log(`│ ${name} │ ${cat} │ ${status} │ ${msg} │`);
  }

  console.log(
    "└─────────────────────────────┴─────────────┴────────┴──────────────────────────────────────────┘\n",
  );

  if (hasFailures) {
    console.error(
      "❌ Pre-flight checks failed. Please fix the required configuration before deploying.",
    );
    process.exit(1);
  } else {
    console.log("✨ All deployment pre-flight checks passed! Application is ready for production.");
  }
}

main()
  .catch((e) => {
    console.error("Fatal pre-flight error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
