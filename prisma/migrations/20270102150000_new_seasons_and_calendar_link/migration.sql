-- New seasons of finished series, and a private link for calendar apps.
--
-- SAFE TO RE-RUN: every statement is idempotent, so this file can also be pasted into the
-- Supabase SQL Editor. It adds a column and a table. No existing rows are modified or deleted.

-- 1. The newest season of a finished series that the owner does not want to go on with.
ALTER TABLE "user_titles" ADD COLUMN IF NOT EXISTS "skipped_season" INTEGER;

-- 2. The link that shows the owner's releases in a calendar app. Only the hash of its secret is
--    saved, so nobody can read the link from the database.
CREATE TABLE IF NOT EXISTS "calendar_links" (
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_read_at" TIMESTAMP(3),

    CONSTRAINT "calendar_links_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "calendar_links_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "calendar_links_token_hash_key" ON "calendar_links"("token_hash");

-- 3. Keep the table out of Supabase's Data API, like every other one: see 20261230120000_secure_public_schema.
ALTER TABLE "calendar_links" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      CONTINUE;
    END IF;

    EXECUTE format('REVOKE ALL ON TABLE public."calendar_links" FROM %I', api_role);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public."calendar_links"', 'deny_' || api_role);
    EXECUTE format(
      'CREATE POLICY %I ON public."calendar_links" AS RESTRICTIVE FOR ALL TO %I USING (false) WITH CHECK (false)',
      'deny_' || api_role, api_role
    );
  END LOOP;
END
$$;
