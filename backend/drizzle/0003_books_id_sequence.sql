-- `books.id` was derived in application code by selecting every row and taking
-- the max numeric suffix (O(n) round-trip + race when two admins save at once).
-- A Postgres sequence makes ID allocation a single atomic statement.
CREATE SEQUENCE IF NOT EXISTS "books_id_seq";

-- Seed from the current maximum so the next id continues the existing series
-- (book-1..book-19 -> next is book-20). is_called = false => first nextval
-- returns last_value itself.
SELECT setval(
  'books_id_seq',
  COALESCE((
    SELECT MAX((regexp_replace(id, '\D', '', 'g'))::int)
    FROM books
    WHERE id ~ '^book-[0-9]+$'
  ), 0) + 1,
  false
);