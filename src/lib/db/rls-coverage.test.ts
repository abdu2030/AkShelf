import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Supabase publishes every table in the public schema through its Data API, so a new Prisma
 * model without row level security is readable by anyone with the project's anon key.
 * This fails the build when a model is added without a migration that locks it down.
 */
describe("Row level security coverage", () => {
  const prismaDir = path.resolve(__dirname, "../../../prisma");
  const schema = fs.readFileSync(path.join(prismaDir, "schema.prisma"), "utf-8");
  const migrationsDir = path.join(prismaDir, "migrations");
  const migrations = fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => fs.readFileSync(path.join(migrationsDir, entry.name, "migration.sql"), "utf-8"))
    .join("\n");

  const models = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)].map((match) => ({
    model: match[1],
    body: match[2],
    table: match[2].match(/@@map\("([^"]+)"\)/)?.[1] ?? match[1],
  }));

  it("finds the Prisma models", () => {
    expect(models.length).toBeGreaterThanOrEqual(7);
  });

  it.each(models)("enables row level security on $table", ({ table }) => {
    expect(migrations).toMatch(new RegExp(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`, "i"));
  });

  it("never disables or forces row level security", () => {
    const statements = migrations.replace(/^\s*--.*$/gm, "");
    expect(statements).not.toMatch(/DISABLE ROW LEVEL SECURITY/i);
    // FORCE would subject the owner role, and therefore the app itself, to the deny policies.
    expect(statements).not.toMatch(/FORCE ROW LEVEL SECURITY/i);
  });

  it.each(models)("has a migration for every column of $table", ({ body, table }) => {
    const createTable = migrations.match(
      new RegExp(`CREATE TABLE (?:IF NOT EXISTS )?"${table}" \\(([\\s\\S]*?)\\n\\);`),
    )?.[1];
    expect(createTable, `no CREATE TABLE for ${table}`).toBeDefined();

    const modelNames = new Set(models.map((entry) => entry.model));
    const columns = body
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("//") && !line.startsWith("@@"))
      .map((line) => ({ name: line.split(/\s+/)[0], type: line.split(/\s+/)[1] ?? "", line }))
      .filter(({ type }) => !modelNames.has(type.replace(/[?[\]]/g, "")))
      .map(({ name, line }) => line.match(/@map\("([^"]+)"\)/)?.[1] ?? name);

    for (const column of columns) {
      const isCreated = createTable!.includes(`"${column}"`);
      const isAdded = new RegExp(
        `ALTER TABLE "${table}" ADD COLUMN (IF NOT EXISTS )?"${column}"`,
      ).test(migrations);
      expect(isCreated || isAdded, `${table}.${column} has no migration`).toBe(true);
    }
  });
});
