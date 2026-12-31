-- Notes, tags and rewatches: a note on every shelf entry, tags, and one row per time a title was watched.
--
-- SAFE TO RE-RUN: every statement is idempotent, so this file can also be pasted into the
-- Supabase SQL Editor. It adds a column, three tables and a trigger, and copies the watch dates
-- into one of the new tables. No existing rows are modified or deleted.

-- 1. A private note per title.
ALTER TABLE "user_titles" ADD COLUMN IF NOT EXISTS "note" TEXT;

-- 2. One row per time a title was watched. Without a date, the day is not known.
CREATE TABLE IF NOT EXISTS "watches" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title_id" TEXT NOT NULL,
    "watched_at" TIMESTAMP(3),
    "rating" DOUBLE PRECISION,
    "is_rewatch" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "watches_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "watches_user_id_title_id_fkey" FOREIGN KEY ("user_id", "title_id") REFERENCES "user_titles"("user_id", "title_id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "watches_user_id_title_id_idx" ON "watches"("user_id", "title_id");
CREATE UNIQUE INDEX IF NOT EXISTS "watches_first_watch_key" ON "watches"("user_id", "title_id") WHERE NOT "is_rewatch";

-- 3. Tags. "Cosy" and "cosy" are the same tag.
CREATE TABLE IF NOT EXISTS "tags" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tags_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "tags_user_id_name_key" ON "tags"("user_id", lower("name"));

CREATE TABLE IF NOT EXISTS "title_tags" (
    "user_id" TEXT NOT NULL,
    "title_id" TEXT NOT NULL,
    "tag_id" TEXT NOT NULL,

    CONSTRAINT "title_tags_pkey" PRIMARY KEY ("user_id", "title_id", "tag_id"),
    CONSTRAINT "title_tags_user_id_title_id_fkey" FOREIGN KEY ("user_id", "title_id") REFERENCES "user_titles"("user_id", "title_id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "title_tags_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "tags"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "title_tags_tag_id_idx" ON "title_tags"("tag_id");

-- 4. The first watch always follows the shelf entry: it exists while the title is watched or has a
--    watch date, and has the same date. In the database, so that no part of the app can forget it,
--    also not the version that is still running while this is applied. Rewatches are left alone.
CREATE OR REPLACE FUNCTION "sync_first_watch"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW."status" = 'WATCHED' OR NEW."watched_at" IS NOT NULL THEN
    INSERT INTO public."watches" AS first_watch ("id", "user_id", "title_id", "watched_at", "is_rewatch")
    VALUES (gen_random_uuid(), NEW."user_id", NEW."title_id", NEW."watched_at", false)
    ON CONFLICT ("user_id", "title_id") WHERE NOT "is_rewatch"
    DO UPDATE SET "watched_at" = EXCLUDED."watched_at"
    WHERE first_watch."watched_at" IS DISTINCT FROM EXCLUDED."watched_at";
  ELSE
    DELETE FROM public."watches"
    WHERE "user_id" = NEW."user_id" AND "title_id" = NEW."title_id" AND NOT "is_rewatch";
  END IF;
  RETURN NULL;
END
$$;

CREATE OR REPLACE TRIGGER "sync_first_watch"
AFTER INSERT OR UPDATE OF "status", "watched_at" ON "user_titles"
FOR EACH ROW EXECUTE FUNCTION "sync_first_watch"();

-- 5. Copy the dates of everything that was watched before.
INSERT INTO "watches" ("id", "user_id", "title_id", "watched_at", "is_rewatch")
SELECT gen_random_uuid(), "user_id", "title_id", "watched_at", false
FROM "user_titles"
WHERE "status" = 'WATCHED' OR "watched_at" IS NOT NULL
ON CONFLICT ("user_id", "title_id") WHERE NOT "is_rewatch" DO NOTHING;

-- 6. Keep them out of Supabase's Data API, like every other table: see 20261230120000_secure_public_schema.
ALTER TABLE "watches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "title_tags" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  api_role TEXT;
  app_table TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      CONTINUE;
    END IF;

    FOREACH app_table IN ARRAY ARRAY['watches', 'tags', 'title_tags'] LOOP
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', app_table, api_role);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'deny_' || api_role, app_table);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO %I USING (false) WITH CHECK (false)',
        'deny_' || api_role, app_table, api_role
      );
    END LOOP;
  END LOOP;
END
$$;
