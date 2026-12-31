/**
 * Turns DATABASE_URL into settings for the `pg` driver that Prisma 7 connects with.
 *
 * `pg` reads the address differently from Prisma 6. It ignores connection_limit, pool_timeout and
 * connect_timeout, waits forever by default, and sends everything unencrypted unless told not to.
 * This keeps the addresses that already work with this app working the same way.
 */

export interface DatabasePoolConfig {
  connectionString: string;
  /** Left out when the address itself asks for a verified certificate: `pg` handles that. */
  ssl?: false | { rejectUnauthorized: boolean };
  max: number;
  connectionTimeoutMillis: number;
  idleTimeoutMillis: number;
  keepAlive: boolean;
  keepAliveInitialDelayMillis: number;
}

// Defaults of Prisma 6, in seconds. The pool size is the one `pg` uses.
const DEFAULT_CONNECT_TIMEOUT = 5;
const DEFAULT_POOL_TIMEOUT = 10;
const DEFAULT_IDLE_LIFETIME = 300;
const DEFAULT_POOL_SIZE = 10;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Without an address `pg` would try a database on this computer. ".invalid" never exists, so the
 * first query fails instead, with an error that names the cause.
 */
const NO_DATABASE = "postgresql://database-url-is-missing-or-invalid.invalid/";

function parseDatabaseUrl(databaseUrl: string | undefined): URL {
  const url = databaseUrl && URL.canParse(databaseUrl) ? new URL(databaseUrl) : undefined;
  const isPostgres = url && ["postgresql:", "postgres:"].includes(url.protocol) && url.hostname;
  return isPostgres ? url : new URL(NO_DATABASE);
}

/** Reads the encryption settings, removing those that `pg` would understand differently. */
function takeSslSetting(url: URL): DatabasePoolConfig["ssl"] {
  const params = url.searchParams;
  const mode = params.get("sslmode");
  if (mode === "verify-full" || mode === "verify-ca" || params.has("sslrootcert")) {
    return undefined;
  }

  const isStrict = params.get("sslaccept") === "strict";
  // `pg` lets these win over the `ssl` setting returned here.
  for (const name of ["ssl", "sslmode", "sslaccept"]) params.delete(name);

  if (mode === "disable") return false;
  if (isStrict) return { rejectUnauthorized: true };
  if (LOCAL_HOSTS.has(url.hostname) && mode !== "require") return false;

  // Supabase signs its own certificates, so checking them needs its root certificate (see
  // docs/DEPLOYMENT_GUIDE.md). Without it the connection is encrypted but not verified, as before.
  return { rejectUnauthorized: false };
}

export function buildPoolConfig(databaseUrl: string | undefined): DatabasePoolConfig {
  const url = parseDatabaseUrl(databaseUrl);
  const ssl = takeSslSetting(url);

  const takeNumber = (name: string, fallback: number) => {
    const value = Number(url.searchParams.get(name));
    url.searchParams.delete(name);
    return Number.isInteger(value) && value > 0 ? value : fallback;
  };

  const max = takeNumber("connection_limit", DEFAULT_POOL_SIZE);
  const connectTimeout = takeNumber("connect_timeout", DEFAULT_CONNECT_TIMEOUT);
  const poolTimeout = takeNumber("pool_timeout", DEFAULT_POOL_TIMEOUT);
  const idleLifetime = takeNumber("max_idle_connection_lifetime", DEFAULT_IDLE_LIFETIME);
  // Prisma 7 never names its prepared statements, which is what this switch was for.
  url.searchParams.delete("pgbouncer");

  return {
    connectionString: url.toString(),
    ...(ssl === undefined ? {} : { ssl }),
    max,
    // `pg` has one limit for both waiting for a free connection and opening a new one.
    connectionTimeoutMillis: Math.max(connectTimeout, poolTimeout) * 1000,
    idleTimeoutMillis: idleLifetime * 1000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  };
}
