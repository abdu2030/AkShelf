-- How long a film is, for the statistics.
--
-- SAFE TO RE-RUN: every statement is idempotent, so this file can also be pasted into the
-- Supabase SQL Editor. It adds two columns. Nothing on the shelf is changed or deleted.

-- 1. Minutes of a film, or of every episode of an anime. Empty as long as nobody knows.
ALTER TABLE "titles" ADD COLUMN IF NOT EXISTS "runtime" INTEGER;

-- 2. Whether an anime is a film. Empty until AniList has told.
ALTER TABLE "titles" ADD COLUMN IF NOT EXISTS "is_film" BOOLEAN;

-- 3. Lets the next run of the daily job ask for every title, so that the lengths are there soon.
UPDATE "titles" SET "releases_checked_at" = NULL WHERE "releases_checked_at" IS NOT NULL;
