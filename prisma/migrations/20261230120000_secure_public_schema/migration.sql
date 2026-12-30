-- Lock the public schema down for Supabase.
--
-- WHY: Supabase publishes every table in `public` through its Data API (REST and GraphQL).
-- Without row level security, anyone holding the project's public `anon` key can read and
-- change those tables, including users.password_hash. This is what the Supabase Security
-- Advisor reports as "RLS Disabled in Public" and "Sensitive Columns Exposed".
--
-- WHY THE APP KEEPS WORKING: AkShelf never uses the Data API. It connects through Prisma as
-- the role that owns these tables, and a table owner is not subject to row level security.
-- Do not add FORCE ROW LEVEL SECURITY: that would apply the policies to the owner as well.
--
-- SAFE TO RE-RUN: every statement is idempotent, so this file can also be pasted into the
-- Supabase SQL Editor for databases that were created with `prisma db push`.
-- It changes permissions only. No rows are read, modified or deleted.

-- 1. Column that was in schema.prisma but never had a migration.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "password_hash" TEXT;

-- 2. Turn on row level security. With no permissive policy, API roles see nothing.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "titles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "seasons" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "episodes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_titles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_episodes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "watch_history" ENABLE ROW LEVEL SECURITY;

-- Prisma's own bookkeeping table is exposed too. It is absent after `prisma db push`.
ALTER TABLE IF EXISTS "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

-- 3. Second layer: remove the API roles' table privileges and state the denial explicitly.
--    `anon` and `authenticated` exist only on Supabase, so other PostgreSQL hosts skip this.
DO $$
DECLARE
  api_role TEXT;
  app_table TEXT;
  app_tables CONSTANT TEXT[] := ARRAY[
    'users', 'titles', 'seasons', 'episodes',
    'user_titles', 'user_episodes', 'watch_history', '_prisma_migrations'
  ];
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      CONTINUE;
    END IF;

    FOREACH app_table IN ARRAY app_tables LOOP
      IF to_regclass(format('public.%I', app_table)) IS NULL THEN
        CONTINUE;
      END IF;

      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', app_table, api_role);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'deny_' || api_role, app_table);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO %I USING (false) WITH CHECK (false)',
        'deny_' || api_role, app_table, api_role
      );
    END LOOP;

    -- Tables added by future migrations should not be granted to the API roles either.
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role
    );
  END LOOP;
END
$$;
