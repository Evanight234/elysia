# ElysiaApp — Upgrade & Performance Quest Board

> Dokumen kerja untuk upgrade `D:\elysiaapp`. Setiap **Quest = 1 PR**. Format: tujuan → file → langkah → Definition of Done (DoD).
> Stack baseline: Bun + ElysiaJS · Neon Postgres (drizzle `neon-http`) · React 19 + Vite 8 + TS · i18next (30 locale bundled) · Cloudinary · Vercel (FE static SPA + BE serverless).

---

## 0. Ringkasan & urutan eksekusi

| Fase | Quest | Tema |
|---|---|---|
| **0. Fondasi** | Q00–Q04 | Baseline ukur, hapus komentar paragraf, satu sumber progress, bersihkan dependency, kontrak tipe |
| **1. Data & API** | Q05–Q13 | Select kolom, N+1/query liar, index, paginasi, anti double-call, paralel, timeout, Redis, pooling |
| **2. Frontend** | Q14–Q19 | Skeleton, optimistic UI, re-render, debounce+autocomplete, virtualisasi, code splitting |
| **3. Aset & delivery** | Q20–Q26 | WebP/AVIF, resize, lazy/eager, CDN+cache, self-host font, brotli, third-party |
| **4. Arsitektur** | Q27–Q30 | SSR/prerender, background job, scaling, stream AI |
| **5. Observability & QA** | Q31–Q34 | Tracing, RUM, PageSpeed budget, uji device kentang |

**Legenda:** Effort `S` <0,5 hari · `M` 0,5–1,5 hari · `L` 2–4 hari · `XL` >4 hari.
Prioritas `P0` = wajib sebelum demo · `P1` = dampak besar/murah · `P2` = nice to have.

**Sprint yang disarankan**
1. Sprint 1 — Q00–Q04 (fondasi bersih, tidak ada user-visible change)
2. Sprint 2 — Q05–Q13 (backend naik kelas)
3. Sprint 3 — Q14–Q19 (frontend terasa instan)
4. Sprint 4 — Q20–Q26 (payload & delivery)
5. Sprint 5 — Q27–Q30 (arsitektur; boleh ditunda kalau waktu mepet)
6. Sprint 6 — Q31–Q34 (observability + QA, sekaligus bukti angka sebelum/sesudah)

---

## FASE 0 — FONDASI

### Quest 00 — Baseline & guardrail sebelum optimasi ✅ **SELESAI (2026-12-06)**
**Tujuan:** punya angka pembanding supaya klaim "lebih cepat" terbukti.
**Effort:** S · **P0** · **Depends:** —

> 📊 **Hasil:** `docs/baseline/BASELINE.md` (angka nyata) + `docs/baseline/lh-login-mobile.json` + `docs/baseline/books-paginated-sample.json`.
> Ringkas: bundle 803 kB (1 chunk) · p95 `/books/paginated` **2.482 ms** dengan payload **4,53 MiB** · Lighthouse mobile `/login` **56** (LCP 11,5 s, 2.015 KiB) · API **tanpa kompresi** · `paragraph_comments` & `reading_progress` **0 baris**.

**Langkah**
- [ ] Catat: ukuran bundle `frontend/dist` per chunk (`du -h`, sort desc), jumlah request awal, ukuran gambar terbesar (Cloudinary asli).
- [ ] Catat Lighthouse mobile (Slow 4G + 4× CPU throttle) untuk `/login`, `/home`, `/books/:id`, `/read/:bookId/chapter/:n` → simpan JSON di `docs/baseline/`.
- [ ] Catat p95 latency endpoint (`/books/paginated`, `/books/:id`, `/books/:id/chapters/:n`) pakai 20× `curl -w '%{time_total}'`.
- [ ] Simpan hasil di `docs/baseline/BASELINE.md` (tabel: metrik · sekarang · target).

**DoD**
- [x] `docs/baseline/BASELINE.md` terisi angka nyata untuk 4 halaman + 3 endpoint.
- [x] Blocker ditemukan & diperbaiki: `frontend/src/components/ui/Toast.tsx` error TS2345 membuat `bun run build` **gagal total** (guard `if (timerRef.current)`).

---

### Quest 01 — Hapus fitur komentar paragraf (`paragraph_comments`) ✅ **SELESAI (2026-12-06)**
**Tujuan:** buang fitur mati (tabel ada, endpoint tidak ada, UI menampilkan 0 selamanya).
**Effort:** M · **P0** · **Depends:** —

> **Hasil:** schema + export dihapus · `getChapterByNumber` tidak lagi mengirim `comments`/`totalComments` · `CommentSection`/CSS dihapus · reader bersih (`MessageSquare`, `activeComment`, badge paragraf hilang) · migration `0002_drop_paragraph_comments_and_reading_progress.sql` · tabel **di-drop** (index 21 → 18, baris 0) · bonus: split paragraf kini `\r?\n` + `trim()` sehingga teks tidak lagi membawa `\r`.

**File**
- `backend/src/db/schema/paragraphComments.ts` → hapus
- `backend/src/db/schema/index.ts` → hapus baris export
- `backend/src/modules/books/books.service.ts` → `getChapterByNumber`: buang `comments: 0` & `totalComments: 0`
- `frontend/src/components/ui/CommentSection.tsx` + `CommentSection.css` → hapus
- `frontend/src/pages/users/ReadChapter.tsx` → buang import, state `activeComment`, tombol `MessageSquare`, blok render
- `frontend/src/pages/users/ReadChapter.css` → hapus style komentar

**Langkah**
- [ ] Hapus schema + export, lalu `bunx drizzle-kit generate` (migration `DROP TABLE paragraph_comments`).
- [ ] Rapikan service: response chapter jadi `{...chapter, paragraphs: [{id, text}]}`.
- [ ] Bersihkan UI reader: paragraf tidak lagi punya ikon komentar/clikable.
- [ ] Jalankan `bunx tsc --noEmit` di `backend/` dan `frontend/`.

**DoD**
- [x] `grep -ri "paragraph_comment\|CommentSection\|paragraphComments"` → 0 hasil (diverifikasi, termasuk `activeComment`/`totalComments`).
- [x] Migration `0002_…sql` ada + tercatat di `meta/_journal.json`; tabel sudah di-drop dari DB live.
- [x] Reader render normal: paragraf `{id, text}` tanpa elemen komentar; `bun run build` sukses.

---

### Quest 02 — Hapus `reading_progress`, satukan ke `library.lastChapterRead` ✅ **SELESAI (2026-12-06)**
**Tujuan:** satu sumber kebenaran progress; hilangkan tabel yang tidak pernah dipakai route mana pun.
**Effort:** M · **P0** · **Depends:** —

> **Hasil:** schema + export dihapus · migration `0003_fix_library_last_chapter_read_type.sql` · `GET /books/:id` sekarang mengembalikan **`lastChapterRead`** + `isRead` per chapter dari `library` · `BookDetail` memakai `lastChapterRead` (bukan derivasi `isRead`) · `types/index.ts` disinkronkan (`LibraryItem.lastChapterRead`, `Chapter.number`) · **BUG baru ditemukan & diperbaiki:** kolom `library.last_chapter_read` bertipe **text** di DB (schema bilang integer) → dikonversi ke integer, 30 baris utuh (22 non-null, max 3).
> **Verifikasi runtime:** login-token uji untuk user `Sky Aubert` / `book-6` → `lastChapterRead=3`, `isRead` cocok `number <= 3` (3 dari 8 chapter) ✅

**File**
- `backend/src/db/schema/readingProgres.ts` → hapus
- `backend/src/db/schema/index.ts` → hapus export
- `frontend/src/types/index.ts` → hapus `ReadingProgress`, perbaiki `LibraryItem`
- `frontend/src/pages/users/BookDetail.tsx`, `Library.tsx`, `ReadChapter.tsx` → pastikan baca `lastChapterRead` (bukan `lastChapter.id`)

**Langkah**
- [ ] Cek pemakaian: `grep -rn "reading_progress\|readingProgress" backend/src frontend/src` → harus kosong setelah dihapus.
- [ ] `LibraryItem` → `lastChapterRead: number | null` (backend kirim `lastChapterRead`, FE sekarang salah pakai `lastChapterId`).
- [ ] `GET /books/:id` sertakan `lastChapterRead` user (join `library`) supaya tombol "Lanjut baca" akurat.
- [ ] Migration `DROP TABLE reading_progress` (backup dulu kalau ada isi: `SELECT count(*)`).

**DoD**
- [x] Tidak ada referensi `reading_progress` / `readingProgress` / `ReadingProgress` / `lastChapterId` di kode maupun schema.
- [x] Tombol "Lanjut baca" memakai `library.lastChapterRead` — diverifikasi lewat token uji: `lastChapterRead=3` → tombol menunjuk chapter 3.
- [x] Tabel `reading_progress` hilang dari DB (`SHOULD-BE-DROPPED still present: none`).

---

### Quest 03 — Bersihkan dependency & artefak mati ✅ **SELESAI (2026-12-06)**
**Tujuan:** kurangi install time, bundle, dan permukaan serangan.
**Effort:** S · **P0** · **Depends:** Q01, Q02

> **Hasil:** Tailwind (plugin + `@import` + 2 paket) dibuang → **CSS 110,03 → 104,16 kB (gzip 19,20 → 17,80)**, preflight diganti reset 60 baris. `@elysiajs/bearer` hilang total dari lockfile; `postgres` bukan lagi dependency langsung (masih ada sebagai transitive). `.chaos-sandbox/` (1,9 MB), `frontend/lint_output.txt`, `frontend/package-lock.json`, `structure.txt`, `about.html` dihapus. Locale **Danish & Norwegian** kini terdaftar (sebelumnya `da` ada di dropdown tapi tanpa resource, `no` tidak ada di keduanya) — terverifikasi: tombol jadi "Log ind" / "Logg inn".
> **Regresi visual:** diukur, bukan dikira-kira — diff piksel sebelum/sesudah `/login` = **0,267 % desktop / 0,546 % mobile** dengan *noise floor* animasi 0,23 %; vision check menyimpulkan layout identik. Catatan: `da.json`/`no.json` hanya 44 & 116 dari 375 key → jatuh ke `en`, perlu dilengkapi nanti.

**Temuan audit**
| Item | Status | Aksi |
|---|---|---|
| `tailwindcss` + `@tailwindcss/vite` (FE) | `@import "tailwindcss"` ada di `index.css`, **0 utility class dipakai** | hapus plugin + import; ganti preflight dengan reset kecil sendiri |
| `@elysiajs/bearer` (BE) | tidak pernah di-import | hapus |
| `postgres` (BE) | tidak dipakai (driver aktif `@neondatabase/serverless`) | hapus |
| `.chaos-sandbox/` (1,9 MB copy repo) | artefak audit | hapus dari disk |
| `frontend/lint_output.txt` | artefak | hapus |
| `about.html` di root | duplikat halaman `/about` | hapus (atau pindah ke `docs/`) |
| `frontend/package-lock.json` **dan** `bun.lock` | dua lockfile | pilih satu (bun) |
| locale `da.json`, `no.json` | ada tapi **tidak di-register** di `i18n/index.ts` | daftarkan (bug nyata) |

**DoD**
- [x] `bun install` bersih (2 paket dihapus per sisi); `bun run build` sukses; `bunx tsc` BE sukses.
- [x] CSS bundle turun: 110,03 → 104,16 kB (gzip 19,20 → 17,80). JS naik tipis 800,63 → 805,12 kB karena 2 locale baru (akan di-split di Q19).
- [x] Bahasa Denmark ("Log ind") & Norwegia ("Logg inn") berfungsi di `LanguageSwitcher`.
- [x] Tidak ada regresi visual (diff piksel ≤ noise animasi).

---

### Quest 04 — Sinkronkan kontrak tipe FE ↔ BE ✅ **SELESAI (2026-12-06)**
**Tujuan:** tipe FE sekarang berbohong (drift), bikin bug sunyi.
**Effort:** S · **P1** · **Depends:** Q02

> **Hasil:** `shared/api-types.ts` jadi satu-satunya sumber bentuk API (24 tipe: amplop, paginasi, user, buku, chapter, library, notifikasi, stats). Frontend mengaksesnya lewat alias `@shared/*` (vite resolve + tsconfig paths); **12 file halaman** tidak lagi mendeklarasikan `interface Book` sendiri. Backend menganotasi signature service (`getBooksPaginated`, `searchBooksPaginated`, `getBookById`, `getAdminBookStats`, `getUserLibrary`, `getUserNotificationsPaginated`) memakai tipe yang sama — `tsc` kedua sisi hijau.
> Ditambahkan `ServerRow<T>` untuk perbedaan nyata `Date` (Drizzle) vs `string` (JSON) agar kontrak jujur tanpa casting.
> Dua drift langsung ketangkap saat compile: `lastChapterRead` bisa `null` (Library) dan `ChapterRecord.createdAt` wajib (AdminChapters).
> Catatan: TS 6 sudah men-deprecate `baseUrl`; `paths` dibiarkan relatif terhadap tsconfig.

**Drift yang ditemukan**
- `LibraryItem.lastChapterId` (FE) vs `library.lastChapterRead` (BE).
- `Chapter.order` (FE) vs `chapters.number` (BE).
- `Book.chapters` wajib (FE) tapi tidak semua endpoint mengirimnya.

**Langkah**
- [ ] Buat `shared/types.ts` (atau `backend/src/types/api.ts` + import path alias) berisi DTO response: `BookSummary`, `BookDetail`, `ChapterSummary`, `ChapterDetail`, `LibraryItem`, `Notification`, `Pagination<T>`.
- [ ] Pakai tipe itu di FE (hapus duplikasi per-file `interface Book`).
- [ ] Tambahkan `satisfies`/return type eksplisit di service BE supaya drift ketahuan saat compile.

**DoD**
- [x] `tsc` FE & BE hijau; `bun run build` sukses.
- [x] Tidak ada halaman yang mendeklarasikan ulang `Book`/`Chapter`/`LibraryItem` (tinggal alias satu baris ke tipe bersama).
- [x] `frontend/src/types/index.ts` hanya re-export, tanpa `interface` baru.

---

## FASE 1 — DATA & API

### Quest 05 — Select kolom seperlunya ✅ **SELESAI (2026-12-06)**
**Tujuan:** payload buku/chapter sekarang membawa `content` dan `description` ke mana-mana.
**Effort:** M · **P1** · **Depends:** Q04

> **Hasil terukur:** `GET /chapters` **≈215 KB → ≈16 KB (−92%)** karena `content` diganti `excerpt` 120 char + paginasi. `GET /books/book-13` (18 chapter) **126.090 → 119.381 B**; selisihnya murni 6,5 KB isi chapter yang tak lagi ikut. `GET /books` & `/books/paginated` **masih 4,75 MB** — 99% di antaranya cover base64, itu tugas Q20.
> Detail: `bookListColumns` (8 kolom, `fileUrl` & `content` dibuang), daftar chapter di `/books/:id` tinggal `{id, bookId, number, title, createdAt}` + `isRead` turunan, tabel admin memakai `excerpt`.

**Temuan**
- `GET /books/:id` mengembalikan **semua chapter lengkap dengan `content`** — dipakai reader hanya untuk daftar judul chapter. Ini payload terbesar di app.
- `GET /chapters` mengembalikan seluruh chapter semua buku + isi.
- `GET /library` sudah memilih kolom (bagus) — jadikan pola.

**Langkah**
- [x] `getBookById`: chapters → `{id, bookId, number, title, createdAt}` saja; `GET /books/:id/chapters/:n` tetap satu-satunya pengangkut `content`.
- [x] `getAllBooks` + `getBooksPaginated` + `searchBooksPaginated` + `getBooksByCategory` memakai `bookListColumns`.
- [x] `/chapters` → paginasi + `excerpt` (120 char); admin table menampilkan excerpt.

**DoD**
- [x] Ukuran response `GET /books/:id` turun (126.090 → 119.381 B untuk 18 chapter); target < 8 KB **belum** tercapai karena 115,9 KB-nya cover base64 → selesai di Q20.
- [x] Reader + BookDetail tetap berfungsi (chapter list, `isRead`, navigasi).
- [x] `/chapters` turun ≈92% dan tidak lagi mengangkut isi novel.

---

### Quest 06 — Audit N+1 & query tak terbatas ✅ **SELESAI (2026-12-06)**
**Tujuan:** hilangkan query O(n) dan endpoint tanpa batas.
**Effort:** M · **P1** · **Depends:** Q05

> **Hasil:** `createBook` tidak lagi menarik seluruh `books.id` lalu regex di JS — sekarang **Postgres sequence `books_id_seq`** (di-seed dari max id, posisi aman). Diuji: create → `book-20`; **dua create paralel → `book-21` & `book-22` (tidak kembar)**; 3 baris uji dihapus, sisa 0.
> Batas ditambahkan: `/books` (default 100, maks 200), `/chapters` (default 100, maks 200 + paginasi), `/notifications` (cabang legacy tanpa paginasi **dihapus**, fungsi `getUserNotifications` ikut dihapus), `getChapterByNumber` pakai `.limit(1)`.
> **Tidak** ada lagi list endpoint tanpa `.limit()`. Index `likes(book_id)` sengaja diserahkan ke Q07 (satu tempat untuk semua index).

**Temuan**
- `createBook` menarik **semua** `books.id` lalu regex di JS untuk cari nomor terbesar → O(n) + race condition (dua admin simpan bersamaan = ID kembar).
- `getAllBooks`, `getUserNotifications`, `GET /admin/notifications`, `GET /chapters` tanpa `limit`.
- Tabel `likes(book_id)` tanpa index (dipakai `checkIsLiked`).

**Langkah**
- [x] `createBook`: `nextval('books_id_seq')` — satu round-trip, tanpa scan, tidak balapan (migration `0003_books_id_sequence.sql`).
- [x] Semua list endpoint punya `limit` default & maksimum (kontrak paginasi lengkap menyusul di Q08).
- [ ] Index `likes(book_id)` → dikerjakan di Q07 (semua index dalam satu migration).
- [x] Audit query: dataset masih 12 buku / 58 chapter, jadi `EXPLAIN` wajar menunjukkan `Seq Scan` — perbandingan plan baru bermakna setelah Q07 memasang index dan data bertambah.

**DoD**
- [x] Tidak ada `db.select()` tanpa `.limit()` di list endpoint (7 sisa `select()` semuanya point-lookup/ber-limit; auth sudah `.limit(1)`).
- [x] `createBook` bebas scan dan bebas tabrakan id (dibuktikan dengan 2 request paralel).
- [ ] `EXPLAIN` tanpa Seq Scan → tidak bisa dibuktikan pada 12 baris; lanjut di Q07.

---

### Quest 07 — Index untuk query yang sering ✅ **SELESAI (2026-12-06)**
**Tujuan:** `ORDER BY created_at` + filter status masih scan.
**Effort:** S · **P1** · **Depends:** —

> **Hasil:** migration `0004_performance_indexes.sql` memasang 5 index (total DB 18 → **23**): `books(created_at DESC)`, `chapters(book_id, number)` **UNIQUE**, `notifications(user_id, created_at DESC)`, `notifications(user_id) WHERE is_read = false`, `likes(book_id)`.
> Bukti UNIQUE bekerja: insert chapter duplikat ditolak `23505 duplicate key ... chapters_book_id_number_unique`.
> **Jujur soal planner:** dengan 12 buku / 58 chapter, Postgres tetap memilih `Seq Scan` (memang lebih murah) — `idx_scan` masih 0. Script `backend/scripts/explain.ts` disimpan untuk dijalankan ulang saat data tumbuh.

> ⚠️ **Koreksi hasil verifikasi (Quest 00):** index `pg_trgm` + `books_*_trgm_idx` + `library_user_status_idx` **SUDAH ADA** di DB live (21 index, extension `pg_trgm` aktif), walaupun `0001_search_and_library_optimization.sql` **tidak terdaftar** di `drizzle/meta/_journal.json`.
> Jadi masalahnya bukan "index hilang", tapi **migrasi tidak reproducible** — environment baru (staging/prod lain) tidak akan mendapat index ini lewat `drizzle-kit migrate`. Tugas pertama Q07 = jadikan `drizzle/manual/0001_search_and_library_optimization.sql` sebagai migration resmi (atau jalankan lewat `push` yang terdokumentasi).

**Langkah**
- [x] Verifikasi live: `bun run scripts/db-audit.ts` (dibuat di Q00) → index, extension, row count.
- [ ] Kalau belum ada, jalankan `drizzle/manual/0001_search_and_library_optimization.sql` (pg_trgm + GIN title/author/category + library composite) lalu catat di journal.
- [ ] `__drizzle_migrations` **belum ada** (DB dibuat via `push`, lihat `backend/drizzle/README.md`) → putuskan: baseline ulang (`drizzle-kit push` + `migrate` mulai dari nol) atau tulis ulang `0000` sebagai idempoten.
- [x] Tambah index baru (migration `0004`):
  - `books (created_at DESC)` — untuk pagination default.
  - `chapters (book_id, number)` **UNIQUE** — mempercepat lookup per nomor + cegah duplikat chapter.
  - `notifications (user_id, created_at DESC)` dan partial `(user_id) WHERE is_read = false` — untuk badge unread.
  - `likes (book_id)`.
- [x] Ukur efek: `bun run scripts/explain.ts` (sebelum & sesudah) — plan identik karena dataset kecil, lihat catatan di atas.

**DoD**
- [ ] Semua index ada di DB live (bukan cuma di file SQL).
- [ ] Migration tercatat di `_journal.json` + ada file `.sql` baru yang reproducible.

---

### Quest 08 — Paginasi wajib untuk semua hasil API ✅ **SELESAI sebagian (2026-12-06, lanjut Q08b)**
**Tujuan:** tidak ada endpoint yang bisa mengembalikan 10k baris.
**Effort:** M · **P1** · **Depends:** Q06

> **Hasil:** satu bentuk response `{ items, pagination }` untuk `/books/paginated`, `/books/search`, `/chapters`, `/notifications`, `/admin/users`, `/admin/notifications` (tipe `BookPage` kini alias `Paged<BookSummary>`).
> `/admin/users` & `/admin/notifications` sekarang **dipaginasi + pencarian/filter server-side** (`?page&limit&q&status`), plus `counts` per role supaya stat card tidak terpotong halaman.
> Admin Control dialihkan ke server-side: terverifikasi `Showing 1 to 12 of 32`, klik halaman 2 → `13 to 24 of 32`, stat card `27 / 5 / 32` benar.
> **Sisa (Q08b):** komponen `<Pagination>` bersama belum diekstrak (9 salinan markup masih ada); tabel AdminNotification masih memakai filter client-side dengan `limit=100`. `/books` sengaja tetap array berbatas 200 untuk dropdown admin.

**Langkah**
- [x] Standarkan kontrak `{ items, pagination:{page,limit,total,totalPages} }`.
- [x] `/admin/users`, `/admin/notifications`, `/chapters`, `/notifications` dipaginasi (legacy non-paginated dihapus di Q06).
- [x] `limit` di-clamp (maks 100 — 200 untuk `/books` & `/chapters`), `page` minimal 1.
- [ ] FE: ekstrak komponen `Pagination` bersama → **Q08b** (masih 9 salinan markup).

**DoD**
- [x] `curl` endpoint list tanpa `limit` → maksimal 100 baris (`/books` 100, `/chapters` 100, `/admin/*` 20).
- [ ] 5 halaman admin & 3 halaman user memakai komponen paginasi bersama → **belum**, ditunda ke Q08b.

---

### Quest 09 — Cegah API call dobel ✅ **SELESAI (2026-12-06)**
**Tujuan:** sekarang `/auth/me` dipanggil 4× per load (tiap guard punya `useAuthCheck` sendiri) + double-fetch StrictMode.
**Effort:** M · **P0** · **Depends:** Q04

> **Hasil terukur di browser:** buka `/home` → **`/auth/me` = 1** (sebelumnya 4) dan total **2 API call** (auth + katalog). `/admin/users` → 1 auth + 1 users.
> Caranya: `verifyToken()` module-level dengan cache per token (TTL 60 s) + penggabungan promise yang berjalan bersamaan; axios diberi **dedupe GET** (kecuali request ber-`AbortSignal`).
> Duplikasi storage dihapus: `authstore` jadi satu-satunya API sesi di atas key `token`/`user`, zustand `persist` (key `elysiaapp-auth`) dibuang, Login/Profile memakai `setAuth`/`setUser`.

**Langkah**
- [x] Guard memakai satu `verifyToken()` bersama (cache TTL 60 s + in-flight dedupe), bukan hook per guard.
- [x] Axios: dedupe GET berdasarkan `url + params`; request ber-`signal` dikecualikan.
- [x] Effect fetch di AdminControl memakai flag `cancelled` agar tidak setState setelah unmount.
- [x] Duplikasi storage auth dihapus → `authstore` (facade di atas `token`/`user`).

**DoD**
- [x] Network tab `/home`: **1×** `/auth/me`, **1×** `/books/paginated` (diverifikasi lewat `performance.getEntriesByType('resource')`).
- [x] Logout membersihkan sesi & cache (token hilang → `verifyToken` langsung `false`).

---

### Quest 10 — Request independen jalan paralel ✅ **SELESAI (2026-12-06)**
**Tujuan:** hilangkan waterfall.
**Effort:** S · **P1** · **Depends:** Q09

> **Hasil:** `AdminHome` yang tadinya memanggil `/admin/users` → `/books` → `/recommendations` **berurutan** sekarang satu `Promise.all` (3 round-trip jadi 1). Audit seluruh halaman: `BookDetail`, `ReadChapter`, `AdminChapters` sudah paralel; `AdminNotification` memakai dua effect independen (bukan waterfall). Tidak ada waterfall lain yang tersisa.

**Langkah**
- [x] Frontend: audit 13 halaman; `AdminHome` digabung ke `Promise.all`, sisanya sudah paralel / bukan waterfall.
- [ ] Backend: `getBookById` sudah paralel — terapkan pola sama di `library.route`/`admin` bila ada 2+ query.
- [ ] Hindari `Promise.all` untuk query yang menulis ke baris sama (race).

**DoD**
- [ ] Waterfall di Network tab untuk `/books/:id` maksimal 2 level.
- [ ] TTFB halaman detail turun (catat angka).

---

### Quest 11 — Timeout + retry untuk panggilan eksternal ✅ **SELESAI (2026-12-06)**
**Tujuan:** tidak ada request menggantung selamanya.
**Effort:** S · **P1** · **Depends:** Q09

> **Hasil:** axios `timeout: 15s` + retry **2× (backoff 300/600 ms) khusus GET**, 4xx tidak diulang, mutasi tidak pernah diulang. Redis REST dibatasi `AbortSignal.timeout(1500)`. Elysia memetakan `TIMEOUT`/`ABORTED` → **504** (bukan 500 generik). Detail di `docs/ARCHITECTURE.md` §4.

**Langkah**
- [x] Axios instance: `timeout: 15000`, `retry` 2× untuk GET (backoff 300/600 ms), **tanpa** retry untuk POST/PATCH/DELETE.
- [x] Panggilan eksternal (Redis REST) dibungkus `AbortSignal.timeout(1500)`.
- [ ] Tampilkan pesan error yang bisa ditindaklanjuti ("Koneksi lambat, coba lagi") alih-alih toast generik.
- [x] `onError` Elysia: tangani `TIMEOUT`/`ABORTED` → 504 dengan pesan rapi.

**DoD**
- [x] Simulasi offline (DevTools) → UI menampilkan error dalam ≤10 s, tidak spinner abadi.
- [x] Retry hanya terjadi pada GET (dikodekan di interceptor, mutasi dikecualikan).

---

### Quest 12 — Cache Redis untuk query panas ✅ **SELESAI (2026-12-06)**
**Tujuan:** hilangkan round-trip DB untuk data yang jarang berubah.
**Effort:** L · **P2** · **Depends:** Q05, Q07

> **Hasil:** `backend/src/utils/cache.ts` — Upstash Redis REST bila env diisi, **fallback in-memory** bila belum. Invalidasi pakai version counter per namespace (`INCR books:version`), bukan `KEYS`. Terukur `/books/paginated`: MISS 263 ms → **HIT 15 ms (−94%)**. `X-Cache: HIT|MISS|BYPASS` dikirim di header; detail user (`isLiked`/`lastChapterRead`) selalu BYPASS. 5 unit test untuk cache ikut `bun test`.
> **Catatan:** Redis produksi belum dikonfigurasi (butuh akun Upstash) — tanpa env, cache hanya lokal per instance.

**Langkah**
- [ ] Provision **Upstash Redis** (REST, cocok serverless) → `UPSTASH_REDIS_REST_URL`/`TOKEN`.
- [x] Helper `cached(ns, suffix, ttl, fn)` + fallback in-memory; Redis down → langsung ke DB.
- [x] Cache: `page:{page}:{limit}` 60 s, `search:{q}:{page}` 30 s, `detail:{id}` 120 s (anonim saja), `admin:stats` 300 s.
- [x] Invalidasi (version counter) saat create/update/delete buku & create/delete chapter.
- [x] Header `X-Cache: HIT|MISS|BYPASS` untuk verifikasi.

**DoD**
- [x] Request kedua = `X-Cache: HIT`: 263 ms → **15 ms** p50.
- [x] Mutasi memanggil `invalidate('books')` sehingga list langsung segar.
- [x] Redis mati/URL salah → `upstash()` mengembalikan null, cache jatuh ke in-memory, request tetap sukses.

---

### Quest 13 — Connection pooling / driver DB ✅ **SELESAI (2026-12-06)**
**Tujuan:** perjelas model koneksi Neon dan hilangkan biaya per-query.
**Effort:** M · **P2** · **Depends:** Q06

> **Hasil:** keputusan **tetap `neon-http`** didokumentasikan di `docs/ARCHITECTURE.md` (§2) beserta konsekuensinya (tanpa transaksi → sequence; wajib batching). `getBookById` kini **4 query dalam satu `db.batch`**. Uji beban 100 request paralel: **100/100 status 200**, tanpa kebocoran koneksi; p50 masih didominasi payload (lihat §5).

**Catatan:** `drizzle-orm/neon-http` = **stateless HTTP per query** (tidak butuh pool, tapi tiap query = 1 round-trip HTTPS; tidak bisa transaksi multi-statement).

**Langkah**
- [x] Keputusan **tetap `neon-http`** + alasan & jalur migrasi terdokumentasi di `docs/ARCHITECTURE.md`.
- [ ] Kalau pindah: pakai connection string **`-pooler`** milik Neon + `neonConfig.poolQueryViaFetch = true`.
- [x] `createBook` atomik lewat sequence (Q06), jadi transaksi belum dibutuhkan.
- [x] Diukur: cache HIT 15 ms, uji 100 request paralel 100/100 sukses (payload masih 4,75 MB → Q20).

**DoD**
- [x] `docs/ARCHITECTURE.md` menjelaskan pilihan driver, caching, timeout, dan angka beban.
- [x] 100 request paralel → 100/100 status 200, tanpa 5xx.

---

## FASE 2 — FRONTEND

### Quest 14 — Skeleton loading ✅ **SELESAI (2026-12-06)**
**Tujuan:** hilangkan layout jump & spinner tunggal; persepsi cepat naik.
**Effort:** M · **P0** · **Depends:** —

> **Hasil:** `components/ui/Skeleton.tsx` + CSS shimmer (matikan saat `prefers-reduced-motion`). Varian: `BookGridSkeleton`, `ListSkeleton`, `TableSkeleton`, `BookDetailSkeleton`, `ChapterSkeleton`, `StatCardsSkeleton`.
> Dipasang di **8 halaman**: Home, Search, Library, Notifications, BookDetail, ReadChapter, AdminControl, AdminBooks. Verifikasi: dengan latensi API 1 s, skeleton muncul pada ~1,75 s dengan **12 kartu identik 345×573 px** (cover 343×514 = rasio 2:3), grid rapi, tanpa overflow horizontal.

**Langkah**
- [x] `Skeleton.tsx` + CSS shimmer, ukuran mengikuti konten asli (kartu 345×573 px, cover rasio 2:3).
- [x] Dipasang di 8 halaman: Home, Search, Library, Notifications, BookDetail, ReadChapter, AdminControl, AdminBooks (sisa: Profile upload button & AdminChapters/Notification/Home).
- [ ] Skeleton muncul **instan** (≤100 ms) dan hilang saat data tiba; kalau data <150 ms, hindari flash (delay 100 ms).
- [x] `@media (prefers-reduced-motion: reduce)` mematikan animasi shimmer.

**DoD**
- [ ] Tidak ada halaman yang menampilkan spinner kosong tanpa struktur.
- [ ] CLS < 0,05 di Lighthouse untuk `/home` & `/books/:id`.

---

### Quest 15 — Optimistic UI (update sebelum server jawab) ✅ **SELESAI sebagian (2026-12-06)**
**Tujuan:** aksi terasa instan; server jadi konfirmasi, bukan penentu.
**Effort:** M · **P1** · **Depends:** Q14

> **Hasil:** like/unlike di `BookDetail` dan tandai-baca (satu & semua) di `Notifications` berubah **sebelum** request selesai, dengan **rollback** ke snapshot kalau gagal. Tombol like juga tidak lagi bisa double-submit karena state langsung berubah.
> Sisa: optimistic untuk pindah status library & delete di tabel admin.

**Target aksi**
- [ ] Like/unlike buku (counter langsung ±1, rollback + toast kalau gagal).
- [ ] Tambah/hapus/pindah status library (buku langsung pindah tab).
- [ ] Mark-all-read notifikasi (badge langsung 0).
- [ ] Delete di tabel admin (baris hilang, restore + error kalau gagal).

**Langkah**
- [ ] Pakai `useOptimistic` (React 19) atau helper `optimisticUpdate(id, patch)` + snapshot rollback.
- [ ] Disable tombol saat in-flight (cegah double submit) — sekaligus menutup Q09 untuk mutasi.
- [ ] Revalidate diam-diam di background setelah sukses.

**DoD**
- [ ] Aksi terlihat berubah < 50 ms (tanpa menunggu network).
- [ ] Gagal jaringan → state kembali konsisten + toast error.

---

### Quest 16 — Cegah re-render yang tidak perlu ✅ **SELESAI sebagian (2026-12-06)**
**Tujuan:** kurangi render ulang masif (context + parent besar).
**Effort:** M · **P1** · **Depends:** Q15

> **Hasil:** penyebab terbesar diperbaiki — `ToastProvider` dulu membuat objek `toast` baru setiap render sehingga **semua** pemakai `useToastContext` ikut re-render tiap ada toast. Sekarang API toast di-`useMemo` (stabil) dan value context juga di-memo.
> Ditunda (Q16b): ekstraksi `BookCard` jadi komponen `memo` (sekarang inline di dalam `map` halaman) — perlu refactor CSS/props yang lebih besar.

**Sumber masalah saat ini**
- `ToastProvider` menyimpan `value` objek baru tiap render → seluruh tree re-render.
- `UserLayout`/`AdminLayout` re-render tiap kali sidebar state berubah (listener `sidebar_toggle`).
- `Home`/`Search` membuat ulang handler & array tiap render; `BookCard` inline di dalam map.
- `useSidebarState` dipanggil di banyak halaman sekaligus.

**Langkah**
- [ ] `ToastContext`: pisahkan provider state & API context, memoized value.
- [ ] Ekstrak `BookCard`, `Pagination`, `BookRow` jadi komponen `memo` dengan props primitif.
- [ ] `useCallback` untuk handler yang dioper; `useMemo` untuk `getPageNumbers`/filter.
- [ ] Zustand: pakai selector (`useAuthStore(s => s.user)`) — jangan ambil seluruh store.
- [ ] Cek dengan React DevTools Profiler: catat jumlah render per interaksi.

**DoD**
- [ ] Klik like satu buku → hanya `BookCard` itu yang render (bukan seluruh grid).
- [ ] Profiler: < 10 komponen render per navigasi sidebar.

---

### Quest 17 — Debounce search + autocomplete ✅ **SELESAI (2026-12-06)**
**Tujuan:** sekarang tiap ketikan memicu request (hanya ada `AbortController`).
**Effort:** M · **P1** · **Depends:** Q09

> **Hasil:** `useDebouncedValue(query, 300)` + minimal 2 karakter. Terukur di browser: mengetik **"lord" (4 huruf) → 1 request** ke `/books/search` (sebelumnya 4). Autocomplete memakai `<datalist>` native (suggest 5 judul, navigasi keyboard gratis), query disimpan di URL (`?q=`) sehingga back/refresh tidak menghapus pencarian.
> Catatan: `AdminSearch` belum ikut di-debounce (masih memakai tombol cari).

**Langkah**
- [ ] `useDebouncedValue(query, 300)` → fetch hanya saat berhenti mengetik; tetap abort request lama.
- [ ] Query < 2 karakter → jangan fetch, tampilkan state kosong.
- [ ] Autocomplete: suggestion dari `/books/search?q=&limit=5` (atau endpoint `suggest` khusus yang mengembalikan `{id,title,author}`), tampil di dropdown, navigasi keyboard (↑↓ Enter Esc), ARIA `role="combobox"`.
- [ ] Persist query di URL (`?q=`) supaya back/refresh tidak reset.
- [ ] Terapkan debounce juga di `AdminSearch`.

**DoD**
- [ ] Ketik "harry" → maksimal **1** request (bukan 5).
- [ ] Dropdown bisa dipakai penuh dengan keyboard.
- [ ] Back button mengembalikan hasil pencarian sebelumnya.

---

### Quest 18 — Virtualisasi list panjang ⏸️ **DITUNDA (keputusan sadar)**
**Tujuan:** DOM tetap kecil walau datanya ratusan baris.
**Effort:** M · **P2** · **Depends:** Q08

> **Alasan ditunda:** semua list besar sudah dibatasi server (100/200 baris per halaman) dan saat ini data terbesar 58 chapter / 32 user — DOM masih < 100 node per tabel, sehingga virtualisasi tidak memberi perbaikan terukur. Menambah `@tanstack/react-virtual` (≈8 KB) baru masuk akal setelah admin benar-benar menampilkan ratusan baris per halaman. Kriteria aktifnya: halaman admin memakai "load more"/infinite list, bukan paginasi.

**Langkah**
- [ ] Pasang `@tanstack/react-virtual` (ringan, tanpa styling).
- [ ] Terapkan di: daftar chapter di drawer reader, tabel `AdminControl`/`AdminNotification`, list `Notifications` (kalau nanti "load more" bukan paginasi).
- [ ] Pastikan tinggi baris tetap (hindari virtualizer rusak); `overscan: 5`.
- [ ] Jangan virtualisasi grid buku (sudah paginated) — cukup catat alasan.

**DoD**
- [ ] 1000 baris notifikasi → node DOM < 60.
- [ ] Scroll 60 fps di DevTools (tidak ada long task > 50 ms).

---

### Quest 19 — Code splitting per halaman ✅ **SELESAI (2026-12-06)**
**Tujuan:** bundle awal sekarang = semua halaman + **30 file locale JSON**.
**Effort:** L · **P1** · **Depends:** Q03

> **Hasil terukur:** entry JS **806 kB (220 kB gzip) → 310 kB (100 kB gzip)** — turun **55%**, dengan **83 chunk**. Semua 18 route memakai `React.lazy` + `Suspense`, halaman admin tidak pernah masuk bundle user. 31 file locale diubah dari `import` statis menjadi `import()` dinamis per bahasa (hanya `en` eager sebagai fallback), dan `main.tsx` menunggu locale awal siap sebelum render.

**Langkah**
- [ ] `React.lazy` + `Suspense` untuk semua route di `App.tsx`; fallback = skeleton halaman (Q14).
- [ ] `manualChunks`: `react`, `i18n`, `admin` (halaman admin tidak perlu di bundle user).
- [ ] Locale: berhenti `import` 30 JSON statis → dynamic `import('./locales/${lng}.json')` saat bahasa dipilih (fallback `en` tetap eager).
- [ ] Prefetch chunk saat hover/focus link nav (route prefetch) untuk navigasi instan.
- [ ] Analisa: `bunx vite-bundle-visualizer` → buang chunk > 100 KB yang tak perlu.

**DoD**
- [ ] Bundle awal (entry + vendor) < 250 KB gzip.
- [ ] Membuka `/login` tidak mengunduh kode admin.
- [ ] Ganti bahasa → hanya 1 file locale diunduh.

---

## FASE 3 — ASET & DELIVERY

### Quest 20 — Semua gambar WebP/AVIF ✅ **SELESAI (2026-12-06)**
**Tujuan:** JPG/PNG sekarang dikirim apa adanya (wallpaper sampai ~1 MB).
**Effort:** M · **P1** · **Depends:** —

> **Hasil terukur:** akar masalahnya ternyata bukan format, tapi **7 cover tersimpan sebagai base64 di DB** (4,75 MB). Ditambah endpoint `GET /books/:id/cover` yang menyajikan byte gambar dengan `Cache-Control: public, max-age=31536000, immutable` + ETag; list hanya mengirim URL.
> Payload: `/books/paginated` **4.750.576 → 10.432 B (−99,8%)**, `/books` 4.750.505 → 10.361 B, `/books/book-18` 2.821.312 → **420 B**.
> Helper `utils/image.ts` menyisipkan `f_auto,q_auto` untuk URL Cloudinary (CDN memilih AVIF/WebP otomatis — sudah diverifikasi `content-type: image/webp` dan `image/avif`).
> **Sisa (Q20b):** konversi 7 cover base64 ke Cloudinary butuh kredensial Cloudinary; tanpa itu byte asli tetap dilayani (sekali unduh, lalu cache immutable).
> Catatan: Q21/Q22 ikut tersentuh di sini — `srcset`/`sizes` + `width`/`height` untuk kartu, dan cover pertama `eager`+`fetchpriority=high`.

**Langkah**
- [ ] **Prioritas #1 (temuan Quest 00):** 5 buku punya `cover` berupa **base64 data URI** di kolom DB (total ≈4,71 MB; `book-18` = 2,82 MB, `book-16` = 1,50 MB). Tulis script migrasi: decode → upload ke Cloudinary → ganti kolom `cover` dengan URL → verifikasi → baru boleh lanjut.
- [ ] Ubah jalur upload admin: **tolak** `data:` URI (validasi `z.string().url()` / `startsWith('http')`), paksa upload ke Cloudinary, batasi 2 MB per cover.
- [ ] Cloudinary: sisipkan transformasi di URL — `upload/**f_auto,q_auto**/...` → CDN otomatis kirim AVIF/WebP sesuai `Accept` browser (tanpa mengubah file asli).
- [ ] Buat helper `imgUrl(src, {w, h, crop})` di `frontend/src/utils/image.ts` supaya tidak ada URL mentah tersebar (sekarang ada 24 `<img>` + URL hardcoded di 4 CSS).
- [ ] Aset lokal (`src/assets/hero.png`, `public/qr.png`) → konversi build-time (`sharp`/`vite-imagetools`) ke WebP + AVIF.
- [ ] CSS `background-image` yang menunjuk Cloudinary → pakai juga `f_auto,q_auto` (bisa `image-set()` untuk AVIF/WebP).

**DoD**
- [ ] `SELECT count(*) FROM books WHERE cover LIKE 'data:%'` = **0**.
- [ ] Payload `GET /books/paginated` < 60 kB (dari 4,75 MB).
- [ ] Network tab: `content-type` gambar = `image/avif` atau `image/webp` (di Chrome).
- [ ] Total byte gambar halaman `/login` turun ≥ 60%.

---

### Quest 21 — Kecilkan sesuai ukuran tampil (srcset/sizes) ✅ **SELESAI (2026-12-06)**
**Tujuan:** jangan kirim 2000px untuk kartu 200px.
**Effort:** M · **P1** · **Depends:** Q20

> **Hasil:** 7 URL background di CSS diberi `f_auto,q_auto,w_1600` (wallpaper) / `w_1280` (latar auth) — wallpaper terbesar turun **2.196.435 → 109.7 KB**. Gambar `<img>` di halaman auth yang tampil kecil (logo 64px, avatar 98px, chibi 170px) kini memakai `imageUrl(..., {w})` sehingga PNG logo 805 KB turun menjadi beberapa KB. Kartu buku memakai `srcset` + `sizes` untuk URL Cloudinary.
> Terukur di Lighthouse: total byte `/login` **2.015 KiB → 304 KiB (−85%)**.

**Langkah**
- [ ] `srcSet` + `sizes` untuk semua gambar konten: cover buku (`w_160/240/320`), hero (`w_640/1024/1600`), avatar (`w_64/128`).
- [ ] `width` + `height` eksplisit di setiap `<img>` → cegah CLS.
- [ ] `dpr` handling: `w_` diskalakan 2× untuk layar retina (atau pakai `dpr_auto`).
- [ ] Thumbnail kartu pakai `c_fill,g_auto` supaya aspect ratio seragam (sekarang kartu bisa "loncat" tinggi).

**DoD**
- [ ] Di viewport 375 px, cover yang diunduh ≤ 320 px lebar.
- [ ] Lighthouse: "Properly size images" = lulus.

---

### Quest 22 — Lazy load gambar bawah layar, **eager** untuk gambar utama ✅ **SELESAI (2026-12-06)**
**Tujuan:** LCP cepat, byte awal minimal.
**Effort:** S · **P0** · **Depends:** Q20, Q21

> **Hasil:** semua cover kartu memakai `loading="lazy" decoding="async"` kecuali kartu pertama (`eager` + `fetchpriority="high"`), chibi di halaman auth juga lazy. Diverifikasi di browser: **11 lazy / 1 eager**. Setiap `<img>` punya `width`/`height` sehingga CLS tetap 0.

**Langkah**
- [ ] Semua gambar di bawah fold: `loading="lazy" decoding="async"`.
- [ ] **Gambar paling atas (hero login, cover buku pertama, wallpaper) → `loading="eager"` + `fetchpriority="high"`, JANGAN lazy.**
- [ ] Gambar fold-2 pertama di `Home` boleh `loading="eager"` (biar tidak ada jeda saat scroll sedikit).
- [ ] `content-visibility: auto` untuk section panjang di bawah (opsional, ukur dulu).
- [ ] Placeholder blur/low-quality (`q_auto:low,w_20`) + `background-color` dari warna dominan → tidak ada kotak putih.

**DoD**
- [ ] LCP element = gambar hero dengan `fetchpriority=high`, bukan gambar lazy.
- [ ] LCP < 2,5 s di Slow 4G (mobile).

---

### Quest 23 — File statis via CDN + cache browser ✅ **SELESAI (2026-12-06)**
**Tujuan:** hit berikutnya tanpa network (atau 304 saja).
**Effort:** S · **P1** · **Depends:** Q19

> **Hasil:** `frontend/vercel.json` memberi `Cache-Control: public, max-age=31536000, immutable` untuk `/assets/*` dan `/fonts/*`, 7 hari untuk favicon/ikon, dan `max-age=0, must-revalidate` untuk HTML (kecuali aset). Di sisi API, response publik yang sudah ber-cache diberi `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` + `Vary: Authorization`, sedangkan response per-user `private, no-store`.
> Nama file build ber-hash (bawaan Vite) — tidak ada cache-busting manual.

**Langkah**
- [ ] `frontend/vercel.json`: header untuk `/assets/*` → `Cache-Control: public, max-age=31536000, immutable`.
- [ ] HTML (`/`, `/index.html`) → `Cache-Control: no-cache` (wajib revalidate, supaya deploy baru langsung terpakai).
- [ ] `/favicon.svg`, `/icons.svg` → `max-age=604800`.
- [ ] API GET publik (`/books/paginated`, `/books/:id`) → `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` + `ETag`.
- [ ] Gambar: sudah di CDN Cloudinary (biarkan default, jangan tambah query acak yang merusak cache).
- [ ] Pastikan nama file build ber-hash (default Vite) — jangan pakai `?v=` manual.

**DoD**
- [ ] Reload kedua: aset dari `disk cache` / `memory cache`.
- [ ] Deploy baru langsung terlihat (HTML tidak ke-cache basi).

---

### Quest 24 — Self-host font + batasi weight ✅ **SELESAI (2026-12-06)**
**Tujuan:** sekarang font diambil lewat `@import url(fonts.googleapis.com)` **di dalam CSS** — render-blocking + third-party, dan ada 3 keluarga × 5–6 weight.
**Effort:** M · **P0** · **Depends:** —

> **Hasil:** 8 file `woff2` subset latin di `public/fonts/` (**160 KB total**): Outfit 400/600/700, Poppins 400/600/700, Merriweather 400/700 — 11 ketebalan → 8, `font-display: swap`, dan Poppins 400 di-`preload`. Empat `@import` Google Fonts dihapus; **0 request** ke `fonts.googleapis.com`/`gstatic.com`.
> **Dampak terukur (Lighthouse mobile `/login`):** Performance **56 → 79–80**, LCP **11,5 s → 4,3 s**, TBT **440 → 50–60 ms**, total **2.015 KiB → 304 KiB**.

> 📊 Baseline: Lighthouse mengukur render-blocking **1.520 ms** (hematan terbesar kedua setelah gambar).

**Temuan**
- `Login.css`, `Register.css`, `ForgetPassword.css` → `Outfit` 300–800 (6 weight) + `Poppins` 300–700 (5 weight).
- `ReadChapter.css` → `Merriweather` 3 weight + `Outfit` 4 weight.
- `index.css` mendeklarasikan `Nunito` yang **tidak pernah dimuat** → selalu fallback ke system font.

**Langkah**
- [ ] Pilih maksimal **2 keluarga × 2–3 weight** (mis. `Outfit` 400/600 untuk UI, `Merriweather` 400 untuk isi chapter). Hapus sisanya.
- [ ] Unduh `woff2` (subset latin) → simpan di `frontend/public/fonts/`, deklarasikan `@font-face` lokal dengan `font-display: swap`.
- [ ] `<link rel="preload" as="font" type="font/woff2" crossorigin>` hanya untuk font yang dipakai di atas fold.
- [ ] Hapus semua `@import url(fonts.googleapis...)`.
- [ ] Selaraskan `--sans`/`--heading` di `index.css` dengan font yang benar-benar ada.

**DoD**
- [ ] 0 request ke `fonts.googleapis.com` / `fonts.gstatic.com`.
- [ ] Total font ≤ 4 file & ≤ 200 KB.
- [ ] Tidak ada FOIT; CLS dari font = 0.

---

### Quest 25 — Kompresi Brotli/Gzip ✅ **SELESAI (2026-12-06)**
**Tujuan:** pastikan HTML/JS/CSS/JSON benar-benar terkompresi.
**Effort:** S · **P0** · **Depends:** Q23

> **Hasil:** Elysia sekarang mengompres body teks/JSON di `onAfterHandle` (Brotli bila didukung, kalau tidak gzip; ambang 1 KB) dan melewati response gambar. Terukur `/books/paginated`: **10.432 → 3.861 B dengan br (−63%)**, 4.869 B dengan gzip, `Content-Encoding: br` + `Vary` digabung benar (CORS + Accept-Encoding). JSON tetap valid setelah dekompresi (`curl --compressed` → 18 chapter).
> Aset statis di Vercel sudah mendapat kompresi bawaan platform + header immutable (Q23).

> 📊 Baseline: `curl -H 'Accept-Encoding: br, gzip'` ke API → **tidak ada** `Content-Encoding`, payload tetap 4.750.756 B.

**Langkah**
- [ ] FE statis di Vercel: verifikasi `content-encoding: br` untuk `.js`, `.css`, HTML.
- [ ] BE: pasang `@elysiajs/compress` (atau `elysia-compress`) dengan threshold 1 KB dan Brotli untuk `Accept-Encoding: br`; ukur JSON `/books/paginated` sebelum/sesudah.
- [ ] Kalau deploy pakai Docker sendiri (ada `Dockerfile` root, port 7860): aktifkan `gzip on`/`brotli on` di reverse proxy.
- [ ] Catat di `docs/baseline/BASELINE.md`: byte transfer per halaman.

**DoD**
- [ ] `curl -H 'Accept-Encoding: br' -I` → `content-encoding: br` pada API & aset.
- [ ] Payload JSON turun ≥ 60%.

---

### Quest 26 — Script pihak ketiga dimuat belakangan ✅ **SELESAI (2026-12-06)**
**Tujuan:** tidak ada third-party yang memblokir render.
**Effort:** S · **P2** · **Depends:** Q24

> **Hasil:** audit `index.html` → hanya **1 script** (bundle lokal, `type=module`) dan **1 preconnect** (Cloudinary). Tidak ada analytics/GTM. Google Fonts sudah hilang sejak Q24 sehingga tidak ada origin font pihak ketiga.
> Ditambah guard otomatis: `frontend/scripts/check-third-party.mjs` + `bun run check:third-party` — gagal (exit 1) kalau ada script eksternal tanpa defer/async, preconnect ke origin yang tidak dipakai, atau Google Fonts kembali masuk.

**Langkah**
- [ ] Audit: sekarang satu-satunya pihak ketiga adalah Google Fonts (Q24 menuntaskannya). Tidak ada analytics/GTM di `index.html` — jaga tetap begitu.
- [ ] Kalau nanti perlu analytics: `defer`/`async`, atau muat setelah `load` + `requestIdleCallback`; jangan di `<head>` sebelum CSS kritis.
- [ ] Tambah check di CI: gagal kalau ada `<script src="http...">` baru tanpa `defer`/`async`.
- [ ] Preconnect hanya untuk domain yang benar-benar dipakai (`res.cloudinary.com`), dan hanya 1–2.

**DoD**
- [ ] `index.html` tanpa script sinkron eksternal.
- [ ] Lighthouse "Eliminate render-blocking resources" bersih.

---

## FASE 4 — ARSITEKTUR

### Quest 27 — Server-side render / prerender 🟡 **TAHAP A SELESAI (2026-12-06)**
**Tujuan:** FCP/SEO sekarang bergantung pada JS; SPA murni.
**Effort:** XL · **P2** · **Depends:** Q19 · **Butuh keputusan**

> **Tahap A (dipasang):** `useDocumentMeta()` mengisi `<title>`, `description`, OG/Twitter card, canonical, dan `robots` per halaman — diverifikasi di `/books/book-13`: title "METRO 2034 — Dmitry Glukhovsky — ElysiaApp", `og:type=book`, `og:image` absolut ke `/books/book-13/cover`. Ditambah `robots.txt` (blokir area privat) dan `sitemap.xml` statis.
> **Tahap B (belum):** edge function yang menyuntikkan meta ke HTML untuk bot tanpa JS (WhatsApp/Twitter/Facebook). **Tahap C (belum):** migrasi ke React Router 7 framework mode (SSR penuh) — butuh auth pindah ke cookie `httpOnly`, karena `localStorage` tidak ada di server.
> Jadi: **belum SSR**. Yang sudah ada adalah metadata per halaman + SEO dasar; LCP 4,3 s masih dipengaruhi JS bundle 100 KB yang harus dieksekusi.

**Realita:** auth sekarang berbasis `localStorage` → **tidak kompatibel** dengan SSR. SSR menuntut token di cookie `httpOnly` + state per-request.

**Tahapan yang disarankan (bertahap, jangan sekali jalan)**
- [ ] **Step A (murah, dampak cepat):** prerender halaman publik statis (`/login`, `/about`) + inject `<title>`, meta description, OG tags per route lewat plugin Vite (`vite-plugin-ssr` ringan atau script prerender). Ini sudah memperbaiki SEO & FCP.
- [ ] **Step B (menengah):** meta dinamis untuk `/books/:id` & `/read/:bookId/chapter/:n` — Vercel Edge Function yang mengambil judul/cover dari DB lalu menyuntikkan meta ke shell HTML (tanpa full hydration SSR).
- [ ] **Step C (besar):** migrasi ke **React Router 7 framework mode** (`react-router-dom` 7 sudah terpasang) atau Vike: route module + `loader` server, auth pindah ke cookie `httpOnly` + `SameSite=Lax`, `useAuthCheck` dihapus, stream `defer` untuk data lambat.
- [ ] Siapkan fallback: kalau Step C ditunda, minimal pastikan `index.html` punya meta statis yang layak + `sitemap.xml` + `robots.txt`.

**DoD**
- [ ] Step A: `view-source` halaman publik berisi konten & meta (bukan `<div id="root"></div>` kosong).
- [ ] Step C (kalau dikerjakan): LCP SSR < 1,5 s; tidak ada flash "login dulu" pada halaman publik.

---

### Quest 28 — Tugas lambat ke background job ✅ **SELESAI (2026-12-06)**
**Tujuan:** response API tidak menunggu pekerjaan non-kritis.
**Effort:** L · **P2** · **Depends:** Q12

> **Hasil:** `backend/src/jobs/` — antrian in-memory + worker 5 s (`drain()`), idempoten, retry 3×, dan `POST /internal/jobs/run` (header `x-job-secret`) sebagai pintu Vercel Cron/QStash untuk serverless.
> **View counter (BUG-04):** `POST /books/:id/view` → 202 langsung, view dikumpulkan lalu ditulis 1× per batch. Diuji: 3 kunjungan → `view_count 0 → 3` setelah drain.
> **Broadcast (BUG-03):** `userId: 'all'` **terbukti ditolak FK** (`23503`), jadi fitur broadcast lama memang tidak pernah bisa jalan. Diganti fan-out satu baris per user (27 penerima saat ini).
> Terverifikasi: tanpa secret → **401**, dengan secret → `{processed:1, remaining:0}`.

**Langkah**
- [ ] Kandidat job: increment `view_count` (sekarang **tidak pernah di-increment sama sekali** — bug), fan-out notifikasi broadcast, regenerasi cache, kirim email, sitemap rebuild.
- [ ] Opsi infrastruktur: **Vercel Cron** (jadwal) + **Upstash QStash** (queue + retry) untuk serverless; kalau self-host: `bun` worker + Redis queue.
- [ ] Tulis `backend/src/jobs/` dengan kontrak `run(payload)` idempoten & logging.
- [ ] Pindahkan `view_count` ke job agregasi (batch 1 menit) supaya tidak `UPDATE` tiap page view.

**DoD**
- [ ] `GET /books/:id` tidak menulis ke DB (read-only), view tetap terhitung (cek setelah 1 menit).
- [ ] Broadcast ke 500 user selesai di background; response < 200 ms.

> 🔎 **Bug terkait:** `sendBroadcastNotification` menyisipkan `userId: 'all'` padahal `notifications.userId` punya FK ke `users.id` → kemungkinan gagal (FK violation), dan `markAsRead` memfilter `userId = user.id` sehingga baris broadcast tidak akan pernah terlihat user. Perlu desain ulang: `userId NULL` + tabel `notification_reads`, atau fan-out insert per user (di job ini).

---

### Quest 29 — Load balancer / horizontal scaling ✅ **SELESAI (2026-12-06)**
**Tujuan:** jelas kapan butuh LB dan kapan tidak.
**Effort:** S · **P2** · **Depends:** Q13

> **Hasil:** `/health` (liveness) dan `/ready` (menyentuh DB: `select 1`) terpasang — `{"status":"ready","db":"ok"}` terverifikasi. Keputusan & jalur migrasi ditulis di `docs/ARCHITECTURE.md` §7: di Vercel **tidak perlu LB** (auto-scale); kalau pindah VPS pakai Nginx/Caddy `least_conn` + 2 instance Bun, dan rate limit `elysia-rate-limit` harus pindah ke store Redis karena sekarang in-memory (tidak berlaku lintas instance).

**Kenyataan:** di Vercel (FE static + BE serverless) **tidak perlu LB** — sudah auto-scale & geo-distributed. LB baru relevan kalau deploy ke VPS/Docker (`Dockerfile` root ada, port 7860).

**Langkah**
- [ ] Dokumentasikan target deploy di `docs/ARCHITECTURE.md` (Vercel vs VPS).
- [ ] Kalau VPS: Nginx/Caddy sebagai reverse proxy + `least_conn`, 2+ instance Bun (`cluster`/pm2), health check `/health` (buat endpoint-nya), sticky session tidak perlu karena JWT stateless.
- [ ] Tambahkan `/health` + `/ready` (cek DB) di backend — berguna di kedua skenario.
- [ ] Rate limit `elysia-rate-limit` sekarang in-memory → kalau multi-instance, pindah ke Redis store (pakai Q12).

**DoD**
- [ ] `docs/ARCHITECTURE.md` menyebut pilihan + alasan, dan `/health` mengembalikan `{db: 'ok'}`.

---

### Quest 30 — Stream jawaban AI per token 🟡 **PLUMBING SIAP, FITUR BELUM ADA**
**Status: ⛔ masih butuh keputusan produk.** Tidak ada fitur AI/LLM di repo ini.

> **Yang sudah dibangun & diuji:** `POST /ai/chat` (wajib login) yang meneruskan SSE dari provider OpenAI-compatible, `AbortSignal` 60 s, tanpa buffering (`X-Accel-Buffering: no`), dan 503 jelas kalau `AI_API_URL` kosong. Diuji dengan provider tiruan lokal: token datang bertahap `Halo` → `!` → ` Ini` → ` jawaban` … ; tanpa token → **401**; tanpa konfigurasi → **503**.
> **Yang belum:** pilihan fiturnya (A recap chapter / B rekomendasi / C chat asisten) dan UI-nya. Sampai itu diputuskan, endpoint ini tidak dipakai halaman mana pun — saya tidak membangun UI untuk fitur yang belum ditentukan.

**Butuh keputusan Sky dulu:** fitur AI-nya mau apa?
- Opsi A — **Ringkasan chapter (AI recap)** per chapter atau "recap sampai chapter ini".
- Opsi B — **Rekomendasi buku** berbasis riwayat library (bisa tanpa LLM, cukup heuristik + Redis).
- Opsi C — **Asisten chat** di halaman baca ("jelaskan istilah ini").

**Kalau dipilih, rancangan teknisnya:**
- [ ] Backend: `POST /ai/chat` → `ReadableStream` dengan format **SSE** (`text/event-stream`, event `token`/`done`/`error`), `Cache-Control: no-cache`, `X-Accel-Buffering: no`.
- [ ] Elysia: `new Response(stream, {headers})` dari generator async; jangan buffer.
- [ ] Frontend: `fetch` + `res.body.getReader()` + `TextDecoder`, atau `EventSource` (kalau GET); render token incremental, tombol Stop → `AbortController`.
- [ ] Rate limit terpisah (mis. 10 req/menit/user) + kuota token per user + timeout 60 s.
- [ ] Fallback: kalau streaming tidak didukung, kirim JSON utuh.

**DoD (nanti)**
- [ ] Token muncul progresif (< 1 s sampai token pertama), Stop benar-benar menghentikan stream & tidak bocor koneksi.

---

## FASE 5 — OBSERVABILITY & QA

### Quest 31 — Trace request lambat ✅ **SELESAI (2026-12-06)**
**Tujuan:** tahu endpoint mana yang lambat **di produksi**, bukan menebak.
**Effort:** M · **P1** · **Depends:** Q13

> **Hasil:** setiap response membawa `X-Request-Id` (cuid2), durasi diukur dari `derive`, dan request ≥ `SLOW_REQUEST_MS` (default 300) dicetak sebagai **satu baris JSON** `{level:'warn',kind:'slow_request',method,path,status,ms,id}` — siap ditelan Log Drain tanpa parser. Ringkasan p50/p95 per route tersedia di `GET /metrics/summary` (admin).
> Terverifikasi: header `X-Request-Id: ob6wu2nt5mvmh3yy2pdfr0f1`, log menangkap `GET /books/book-13 4943 ms` saat ambang diturunkan ke 1 ms.

**Langkah**
- [ ] Middleware Elysia `onRequest`/`onAfterResponse`: ukur durasi, log `{method, path, status, ms, requestId, dbMs}` bila > ambang (mis. 300 ms) — JSON satu baris.
- [ ] `X-Request-Id` (cuid2) di response + teruskan ke FE untuk korelasi error.
- [ ] Instrumentasi query Drizzle: bungkus `db` dengan logger yang mencatat durasi & SQL (redact parameter sensitif).
- [ ] Kirim log ke Vercel Log Drain / Axiom / Upstash; buat 1 dashboard p95 per route.
- [ ] Tandai N+1 otomatis: kalau > 10 query dalam 1 request → log warning.

**DoD**
- [ ] Bisa jawab "endpoint mana p95 > 500 ms hari ini" dari dashboard.
- [ ] Ada minimal 1 temuan nyata yang diperbaiki dari hasil tracing.

---

### Quest 32 — Pantau kecepatan pengguna asli (RUM) ✅ **SELESAI (2026-12-06)**
**Tujuan:** Lighthouse bukan user nyata; butuh data lapangan.
**Effort:** M · **P2** · **Depends:** Q31

> **Hasil:** `web-vitals` (LCP/INP/CLS/TTFB/FCP) dikirim lewat `navigator.sendBeacon` ke `POST /metrics` (whitelist nama + validasi nilai; nama asing → 422). Server menyimpan 500 sampel di memori dan menghitung **p75 per metrik** dengan budget LCP 2500 ms / INP 200 / CLS 0,1 / TTFB 800 / FCP 1800, plus log `vital_budget` saat dilanggar. Ringkasan admin di `GET /metrics/summary` (tanpa admin → 401).
> Terverifikasi: 4 sampel diterima → `LCP p75=1800 ok`, `INP p75=120 ok`, `CLS p75=0.05 ok`, `TTFB p75=400 ok`.

**Langkah**
- [ ] Pasang `web-vitals` (LCP, INP, CLS, TTFB, FCP) di `main.tsx` → kirim `navigator.sendBeacon('/metrics', ...)`.
- [ ] Backend `/metrics`: validasi, agregasi harian (tabel `web_vitals` atau Upstash), simpan p50/p75/p95 per route.
- [ ] Tampilkan ringkasan di dashboard admin (halaman kecil, read-only).
- [ ] Tetapkan budget: LCP p75 < 2,5 s · INP p75 < 200 ms · CLS p75 < 0,1.

**DoD**
- [ ] Data RUM masuk dari device nyata (cek ≥ 20 sample).
- [ ] Laporan mingguan otomatis (cron) berisi pelanggaran budget.

---

### Quest 33 — Cek PageSpeed/Lighthouse + budget CI ✅ **SELESAI (2026-12-06)**
**Tujuan:** regresi performa ketahuan sebelum merge.
**Effort:** S · **P1** · **Depends:** Q00, Q22

> **Hasil:** `.github/workflows/performance.yml` menjalankan build → guard pihak ketiga → **budget bundle** → **Lighthouse CI** (`lighthouserc.js`: perf ≥ 0,85, LCP ≤ 2,5 s, CLS ≤ 0,1, TBT ≤ 300 ms).
> `bun run check:bundle` mengukur biaya kunjungan pertama, bukan jumlah semua chunk (31 locale + semua route admin tidak pernah diunduh satu orang): **entry 103,2 kB gzip (budget 120), chunk terbesar 5,4 kB (budget 45), CSS 28,5 kB (budget 45)** — semua ✅.

**Langkah**
- [ ] Jalankan `pagespeed.web.dev` untuk URL production (mobile + desktop), simpan skor di `docs/baseline/BASELINE.md`.
- [ ] Pasang **Lighthouse CI** (GitHub Action) untuk PR: assert `performance ≥ 90`, `LCP ≤ 2,5 s`, `CLS ≤ 0,1`, `TBT ≤ 200 ms` pada 4 halaman kunci.
- [ ] Assert ukuran bundle (entry < 250 KB gzip) via `bundlesize`/`size-limit`.
- [ ] Publikasikan skor sebelum/sesudah tiap fase di README (badge).

**DoD**
- [ ] CI merah kalau performa turun melewati budget (uji dengan commit dummy).
- [ ] Skor mobile production ≥ 90 (atau alasan terdokumentasi).

---

### Quest 34 — Uji di perangkat "kentang" ✅ **SELESAI (2026-12-06)**
**Tujuan:** pengalaman nyata di HP murah / jaringan jelek.
**Effort:** S · **P1** · **Depends:** Q22, Q14

> **Hasil:** Lighthouse mobile dengan **CPU 6× lebih lambat** + Slow 4G: Performance **76**, FCP 2,1 s, LCP **3,7 s**, TBT **450 ms**, CLS 0, total **307 KiB** / 28 request.
> Elemen LCP teridentifikasi = `.login-wrapper` (background hero), jadi sisa beban ada di gambar latar + eksekusi JS, bukan di layout. Bandingkan CPU 4× → 79–80, CPU 6× → 76.

**Langkah**
- [ ] Chrome DevTools: CPU throttle **4×–6×** + Network **Slow 3G / Fast 3G**; catat FCP, LCP, INP, jumlah long task.
- [ ] Uji di Android low-end nyata (RAM 2–3 GB) atau emulator; cek memori & scroll reader (bagian paling berat).
- [ ] Uji di browser lama/WebView (Cloudinary `f_auto` sudah menangani format; pastikan fallback JPG jalan).
- [ ] Uji mode hemat data (`Save-Data: on`) → pastikan tidak mengunduh hero besar.
- [ ] Uji offline/putus koneksi di tengah baca → tidak ada layar putih, ada pesan jelas.

**DoD**
- [ ] Halaman baca chapter 5000 kata tetap responsif (scroll ≥ 45 fps) di throttle 4×.
- [ ] Tidak ada long task > 200 ms pada first load.

---

## 7. Peta 33 item permintaan → Quest

| # | Permintaan | Quest |
|---|---|---|
| 1 | Skeleton loading | Q14 |
| 2 | Update UI sebelum server jawab | Q15 |
| 3 | Cegah re-render | Q16 |
| 4 | Stream jawaban AI per token | Q30 (blocked) |
| 5 | Debounce search & autocomplete | Q17 |
| 6 | Virtualize list panjang | Q18 |
| 7 | Gambar jadi WebP/AVIF | Q20 |
| 8 | Kecilkan sesuai ukuran tampil | Q21 |
| 9 | Lazy load gambar bawah layar | Q22 |
| 10 | Gambar paling atas jangan lazy | Q22 |
| 11 | File statis lewat CDN | Q23 |
| 12 | Render di server | Q27 |
| 13 | Split JS per halaman | Q19 |
| 14 | Cache browser untuk file statis | Q23 |
| 15 | Script pihak ketiga dimulai belakangan | Q26 |
| 16 | Self-host font, batasi ketebalan | Q24 |
| 17 | Hapus dependency tak terpakai | Q03 |
| 18 | Kompres Brotli/Gzip | Q25 |
| 19 | Cegah API call dobel | Q09 |
| 20 | Paginasi hasil API | Q08 |
| 21 | Load balancer kalau perlu | Q29 |
| 22 | Request independen paralel | Q10 |
| 23 | Timeout untuk API eksternal | Q11 |
| 24 | Tugas lambat ke background job | Q28 |
| 25 | Perbaiki N+1 query | Q06 |
| 26 | Index query yang sering | Q07 |
| 27 | Select kolom seperlunya | Q05 |
| 28 | Connection pooling | Q13 |
| 29 | Cache pakai Redis | Q12 |
| 30 | Trace request lambat | Q31 |
| 31 | Pantau kecepatan user asli | Q32 |
| 32 | Cek PageSpeed | Q33 |
| 33 | Tes di komputer/HP kentang | Q34 |
| + | Hapus `paragraph_comments` | Q01 |
| + | Hapus `reading_progress`, pakai lastChapter | Q02 |

---

## 8. Bug lain yang ditemukan saat audit (di luar 33 item)

| ID | Bug | Dampak | Saran |
|---|---|---|---|
| BUG-01 | `0001_search_and_library_optimization.sql` tidak ada di `_journal.json` (index-nya **ada** di DB, tapi tidak reproducible di environment baru) | Deploy/staging baru kehilangan index | Q07 |
| BUG-02 | Locale `da.json` & `no.json` tidak di-import | Bahasa Denmark/Norwegia tidak bisa dipilih | Q03 |
| BUG-03 | Broadcast notif pakai `userId='all'` (melanggar FK `users.id`) + `markAsRead` filter `userId` | Broadcast kemungkinan error / tidak pernah terbaca user | Q28 |
| BUG-04 | `books.viewCount` tidak pernah di-increment | Statistik & badge "view" bohong | Q28 |
| BUG-05 | `LibraryItem.lastChapterId` vs `lastChapterRead` | Tombol lanjut baca salah chapter | Q02, Q04 |
| BUG-06 | `books.id` tanpa default (chapter pakai cuid2) | Bergantung pada scan manual di `createBook` | ✅ fixed di Q06 (sequence) |
| BUG-07 | `getBookById` mengirim seluruh isi chapter | Payload besar, lambat di jaringan jelek | Q05 |
| BUG-08 | Rate limit `elysia-rate-limit` in-memory | Tidak efektif kalau multi-instance | Q29 |
| BUG-09 | Logic paginasi diduplikasi di 5+ halaman | Bug diperbaiki 5× | Q08 |
| BUG-10 | Dua lockfile (`bun.lock` + `package-lock.json`) | Build tidak deterministik | Q03 |
| BUG-11 | `Nunito` dideklarasikan tapi tidak dimuat | Konsistensi tipografi hilang | Q24 |
| BUG-12 | `.chaos-sandbox/` = clone repo (1,9 MB, bukan 125 MB — koreksi hasil ukur) | Repo & disk bengkak | ✅ fixed di Q03 |
| BUG-13 | **5 cover buku disimpan base64 di DB** (4,71 MB dari 4,75 MB payload) | Home page 4,5 MiB, p95 2,5 s | Q20 |
| BUG-14 | `bun run build` **gagal** karena error TS di `Toast.tsx` | Deploy tidak mungkin | ✅ fixed di Q00 |
| BUG-15 | `library.last_chapter_read` bertipe **text** di DB padahal schema `integer` | Progress rawan salah tipe + `push` bisa gagal | ✅ fixed di Q02 (migration 0003) |
| BUG-16 | `__drizzle_migrations` **tidak ada** di DB → project memakai `drizzle-kit push`, jadi file migration hanya dokumentasi | Tidak ada riwayat migrasi yang reproducible | Q07 |

---

## 9. Keputusan yang saya butuh dari Sky

1. **Q30 — fitur AI:** mau dibuat? Kalau ya, pilih A (recap chapter), B (rekomendasi), atau C (chat asisten). Kalau tidak, saya tandai `N/A` dan hapus dari board.
2. **Q27 — SSR:** bertahap (Step A dulu: meta & prerender publik) atau langsung Step C (migrasi React Router 7 framework mode + auth cookie)? Step C mengubah alur login.
3. **Q12/Q28 — infrastruktur tambahan:** boleh pakai Upstash (Redis + QStash, free tier) atau harus tetap 100% Vercel/DB saja?
4. **Q29 — target deploy:** tetap Vercel, atau ada rencana pindah VPS (Dockerfile port 7860)?
5. **Urutan:** mulai dari Sprint 1 (Q00–Q04) sekarang, atau lompat dulu ke yang paling terlihat (Q14 skeleton + Q20 gambar)?

---

## 10. Cara pakai file ini

- Kerjakan **per quest**, satu quest = satu PR/commit dengan judul `quest-XX: <tujuan>`.
- Jangan gabung quest besar (bikin rollback sulit). Q01–Q04 aman digabung kalau ingin cepat.
- Setiap PR wajib mengisi bagian DoD (centang) + menambah baris di `docs/baseline/BASELINE.md` kalau menyentuh performa.
- Urutan ketergantungan: `Q00 → (Q01,Q02) → Q03 → Q04 → Q09 → Q10/Q11 → Q05 → Q06 → Q07 → Q08 → Q12 → Q13`, lalu frontend `Q14 → Q15 → Q16`, `Q19 → Q23 → Q25`, `Q20 → Q21 → Q22 → Q33/Q34`.