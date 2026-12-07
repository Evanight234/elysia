# Migrations — ElysiaApp

## Status saat ini

Database production (Neon) **belum** memakai `drizzle-kit migrate`. Tabel dibuat dengan
`drizzle-kit push`, sehingga tabel `drizzle.__drizzle_migrations` tidak ada dan riwayat
migrasi tidak tercatat. Konsekuensinya:

- File di folder ini adalah **dokumentasi + sumber kebenaran** untuk perubahan skema.
- Perubahan sudah diterapkan ke DB live secara manual (lihat `QUEST` di `UPGRADE_PLAN.md`).
- `drizzle-kit migrate` **belum bisa dipakai** karena akan mencoba menjalankan `0000` lagi.

Menjadikan alur migrasi reproducible adalah bagian dari **Quest 07**.

## Isi folder

| File | Isi | Status di DB live |
|---|---|---|
| `0000_silky_jack_murdock` (snapshot 0000) | Baseline 10 tabel | diterapkan (via push) |
| `0001_drop_paragraph_comments_and_reading_progress.sql` | `DROP TABLE paragraph_comments, reading_progress` | ✅ diterapkan (Quest 01/02) |
| `0002_fix_library_last_chapter_read_type.sql` | `ALTER COLUMN library.last_chapter_read text → integer` | ✅ diterapkan (Quest 02) |
| `0003_books_id_sequence.sql` | `CREATE SEQUENCE books_id_seq` + seed dari max id | ✅ diterapkan (Quest 06) |
| `0004_performance_indexes.sql` | 5 index: books(created_at), chapters(book_id,number) UNIQUE, notif(user,created_at), notif partial unread, likes(book_id) | ✅ diterapkan (Quest 07) |
| `manual/0001_search_and_library_optimization.sql` | `pg_trgm` + GIN index + composite index library | ✅ index ada di DB, **tidak** ada di `_journal.json` → dipindah ke `manual/` agar tidak bentrok nomor |

## Aturan

1. Nomor file mengikuti `idx` di `meta/_journal.json` (`0000`, `0001`, `0002`, …). Jangan mengarang nomor.
2. Perubahan skema baru: ubah schema Drizzle → `bunx drizzle-kit generate --name <slug>` → review SQL → terapkan.
3. Jangan menaruh SQL manual di folder ini; taruh di `manual/` supaya penomoran otomatis tetap rapi.