-- Quest 07: index untuk query yang jalan di hampir setiap page load.
--
-- Setiap index di sini menutup satu pola query nyata di aplikasi:
--   1. books            → pagination default `ORDER BY created_at` (Home, Search, admin)
--   2. chapters         → daftar chapter per buku `WHERE book_id ORDER BY number`
--                         + UNIQUE mencegah dua chapter bernomor sama di buku yang sama
--   3. notifications    → daftar notifikasi user `WHERE user_id ORDER BY created_at DESC`
--   4. notifications    → badge unread `WHERE user_id AND is_read = false`
--   5. likes            → hitung/toggle like `WHERE book_id`
--
-- Data saat migration: 12 buku, 58 chapter, 0 duplikat (book_id, number) — aman untuk UNIQUE.

CREATE INDEX IF NOT EXISTS "books_created_at_idx" ON "books" ("created_at" DESC);

CREATE UNIQUE INDEX IF NOT EXISTS "chapters_book_id_number_unique" ON "chapters" ("book_id", "number");

CREATE INDEX IF NOT EXISTS "notifications_user_created_idx" ON "notifications" ("user_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "notifications_user_unread_idx" ON "notifications" ("user_id") WHERE "is_read" = false;

CREATE INDEX IF NOT EXISTS "likes_book_id_idx" ON "likes" ("book_id");