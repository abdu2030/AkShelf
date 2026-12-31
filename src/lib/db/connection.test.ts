import { describe, expect, it } from "vitest";
import { buildPoolConfig } from "./connection";

const POOLER = "postgresql://postgres.ref:p%40ss%23word@aws-0-eu.pooler.supabase.com:6543/postgres";

describe("buildPoolConfig", () => {
  describe("encryption", () => {
    it.each(["", "?pgbouncer=true&connection_limit=1", "?sslmode=prefer", "?sslmode=require"])(
      "encrypts a connection to another computer (%s)",
      (query) => {
        const config = buildPoolConfig(POOLER + query);
        expect(config.ssl).toEqual({ rejectUnauthorized: false });
        // `pg` would let this override the setting above, and then refuse Supabase's certificate.
        expect(config.connectionString).not.toContain("sslmode");
      },
    );

    it.each(["localhost", "127.0.0.1", "[::1]"])("does not need encryption for %s", (host) => {
      expect(buildPoolConfig(`postgresql://user:pass@${host}:5432/db`).ssl).toBe(false);
    });

    it("encrypts a local connection when asked to", () => {
      const config = buildPoolConfig("postgresql://user:pass@localhost:5432/db?sslmode=require");
      expect(config.ssl).toEqual({ rejectUnauthorized: false });
    });

    it("sends data unencrypted to another computer only when the address says so", () => {
      expect(buildPoolConfig(`${POOLER}?sslmode=disable`).ssl).toBe(false);
      expect(buildPoolConfig(`${POOLER}?ssl=false`).ssl).toEqual({ rejectUnauthorized: false });
    });

    it.each([
      "sslmode=verify-full",
      "sslmode=verify-full&sslrootcert=supabase.crt",
      "sslrootcert=supabase.crt",
    ])("leaves certificate checks to the driver (%s)", (query) => {
      const config = buildPoolConfig(`${POOLER}?${query}&connection_limit=1`);
      expect(config).not.toHaveProperty("ssl");
      expect(config.connectionString).toBe(`${POOLER}?${query}`);
    });

    it("keeps checking certificates for addresses that used sslaccept=strict", () => {
      expect(buildPoolConfig(`${POOLER}?sslaccept=strict`).ssl).toEqual({
        rejectUnauthorized: true,
      });
    });
  });

  describe("limits", () => {
    it("uses the limits from the address", () => {
      const config = buildPoolConfig(
        `${POOLER}?pgbouncer=true&connection_limit=3&connect_timeout=30&pool_timeout=20`,
      );
      expect(config).toMatchObject({ max: 3, connectionTimeoutMillis: 30_000 });
      expect(config.connectionString).toBe(POOLER);
    });

    it.each(["", "?connection_limit=0&pool_timeout=-1&connect_timeout=soon"])(
      "never waits forever for a connection (%s)",
      (query) => {
        expect(buildPoolConfig(POOLER + query)).toMatchObject({
          max: 10,
          connectionTimeoutMillis: 10_000,
          idleTimeoutMillis: 300_000,
        });
      },
    );
  });

  it("keeps the rest of the address", () => {
    const config = buildPoolConfig(`${POOLER}?application_name=akshelf&pgbouncer=true`);
    expect(config.connectionString).toBe(`${POOLER}?application_name=akshelf`);
  });

  it.each([undefined, "", "not an address", "https://example.com", "postgresql:///akshelf"])(
    "never falls back to a database on this computer (%s)",
    (databaseUrl) => {
      const { hostname } = new URL(buildPoolConfig(databaseUrl).connectionString);
      expect(hostname).toBe("database-url-is-missing-or-invalid.invalid");
    },
  );
});
