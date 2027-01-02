-- Release calendar: when episodes and films come out.
--
-- SAFE TO RE-RUN: every statement is idempotent, so this file can also be pasted into the
-- Supabase SQL Editor. It adds a table and two columns. No existing rows are modified or deleted.

-- 1. One row per episode or film with a known day. A film has season 0 and episode 0.
--    "airs_at" stays empty if the catalogue only knows the day.
CREATE TABLE IF NOT EXISTS "releases" (
    "title_id" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "episode" INTEGER NOT NULL,
    "airs_on" DATE NOT NULL,
    "airs_at" TIMESTAMP(3),

    CONSTRAINT "releases_pkey" PRIMARY KEY ("title_id", "season", "episode"),
    CONSTRAINT "releases_title_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "releases_airs_on_idx" ON "releases"("airs_on");

-- 2. When the catalogue was last asked about a title, also if it knew no dates.
ALTER TABLE "titles" ADD COLUMN IF NOT EXISTS "releases_checked_at" TIMESTAMP(3);

-- 3. The owner's time zone, e.g. "Europe/Berlin". Decides on which day an episode is shown.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "time_zone" TEXT;

-- 4. Keep the table out of Supabase's Data API, like every other one: see 20261230120000_secure_public_schema.
ALTER TABLE "releases" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      CONTINUE;
    END IF;

    EXECUTE format('REVOKE ALL ON TABLE public."releases" FROM %I', api_role);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public."releases"', 'deny_' || api_role);
    EXECUTE format(
      'CREATE POLICY %I ON public."releases" AS RESTRICTIVE FOR ALL TO %I USING (false) WITH CHECK (false)',
      'deny_' || api_role, api_role
    );
  END LOOP;
END
$$;
