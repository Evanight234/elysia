-- library.last_chapter_read was created as `text` in the live database while the
-- Drizzle schema and every consumer treat it as an integer (progress chapter number).
-- Normalise defensively: keep digits only, empty/invalid values become NULL.
ALTER TABLE "library"
  ALTER COLUMN "last_chapter_read" TYPE integer
  USING NULLIF(regexp_replace("last_chapter_read", '\D', '', 'g'), '')::integer;