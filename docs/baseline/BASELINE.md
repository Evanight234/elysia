# ElysiaApp — Baseline Performa (Quest 00)

**Diukur:** 2026-12-06 19:33–19:43 WIB · **Mesin:** Windows 11, Node 24.12.0, Bun 1.3.14
**Cara ukur:** build produksi lokal (`vite preview` :4173), backend lokal (`bun` :7860 + Neon HTTP), Lighthouse 12 (mobile, throttling default), curl 20× per endpoint.

> Semua angka di bawah **hasil eksekusi nyata**, bukan estimasi. Dipakai sebagai pembanding tiap quest.

---

## 1. Build produksi

Commando: `cd frontend && bun run build`

| File | Raw | Gzip |
|---|---:|---:|
| `dist/index.html` | 0,46 kB | 0,29 kB |
| `dist/assets/index-*.css` | **112,30 kB** | 19,54 kB |
| `dist/assets/index-*.js` | **803,04 kB** | **219,53 kB** |

- 1.890 modul, **1 chunk tunggal** → nol code splitting (semua halaman + 30 file locale ikut di bundle awal).
- Vite memberi warning: chunk > 500 kB.
- ⚠️ **Build sempat GAGAL** sebelum baseline: `Toast.tsx(36,35): error TS2345 Argument of type 'number | null' is not assignable to parameter of type 'number | undefined'`. Sudah diperbaiki di Quest 00 (guard `if (timerRef.current)`) — ini blocker deploy, bukan kosmetik.

**Target (Q19):** entry+vendor < 250 kB gzip.

---

## 2. Gambar — ukuran asli vs transformasi Cloudinary

Semua gambar dikirim **apa adanya** (JPG/PNG tanpa parameter transformasi).

| Aset | Lokasi pakai | Asli | Tipe | `f_auto,q_auto` + lebar | Hemat |
|---|---|---:|---|---:|---:|
| `wallpaperflare.com_wallpaper_6_ppp71k.jpg` | wallpaper desktop (user+admin) | 2.196.435 B | jpeg | 203.406 B (w_1600, webp) | **−90,7 %** |
| `wallpaperflare.com_wallpaper_kitej3.jpg` | banner About | 1.805.319 B | jpeg | 189.006 B (w_1600, webp) | **−89,5 %** |
| `honkai-impact-artwork-…_xrefrv.jpg` | background auth | 743.324 B | jpeg | 52.944 B (w_1024, webp) | **−92,9 %** |
| | | | avif | 30.674 B (w_800, **avif**) | **−95,9 %** |
| `WhatsApp_Image_…_q65fkc.jpg` | panel auth | 102.887 B | jpeg | 60.526 B (w_1024, webp) | −41,2 % |
| `250_wolupe.png` | dekorasi auth | 84.335 B | png | 2.908 B (w_64, webp) | **−96,6 %** |
| `part-four-traced-…_q0mbsq.png` | dekorasi auth | ~804 KB (transfer LH) | png | — | — |
| `public/qr.png` | lokal | 104 KB | png | perlu konversi build-time | — |
| `src/assets/hero.png` | lokal | 13 KB | png | perlu konversi build-time | — |

**Kesimpulan:** AVIF & WebP tersedia di akun Cloudinary (`f_avif` aktif, terbukti `content-type: image/avif`). Estimasi Lighthouse: **1.029 KiB** bisa dihemat dari format next-gen, **802 KiB** dari resize.

**Target (Q20–Q21):** total byte gambar `/login` turun ≥ 80 %; cover kartu ≤ 320 px di viewport 375 px.

---

## 3. API — latency & payload (20 request hangat per endpoint)

| Endpoint | p50 | p95 | min | max | Payload |
|---|---:|---:|---:|---:|---:|
| `GET /books/paginated?page=1&limit=12` | **1.517 ms** | **2.482 ms** | 990 ms | 4.661 ms | **4.750.756 B (4,53 MiB)** |
| `GET /books/book-4` | 505 ms | 546 ms | 491 ms | 601 ms | 11.762 B |
| `GET /books/book-4/chapters/1` | 289 ms | 361 ms | 256 ms | 439 ms | 22.965 B |
| `GET /books/search?q=lord&page=1&limit=12` | 316 ms | 353 ms | 252 ms | 373 ms | 1.287 B |

- **Tanpa kompresi:** request dengan `Accept-Encoding: br, gzip` tetap balik `Content-Length: 4750756` tanpa `Content-Encoding` → Q25 wajib.
- `GET /books?limit=3` mengembalikan **12** baris → parameter `limit` diabaikan (Q08).

### Kenapa `/books/paginated` 4,53 MiB dari 12 buku?

Rincian payload per buku (`page.json`):

| Buku | Total field | `cover` | Tipe cover |
|---|---:|---:|---|
| `book-18` | 2.821.312 B | 2.821.242 B | **base64 data URI** |
| `book-16` | 1.503.797 B | 1.503.707 B | **base64 data URI** |
| `book-17` | 249.940 B | 249.863 B | **base64 data URI** |
| `book-13` | 116.951 B | 115.891 B | **base64 data URI** |
| `book-12` | 22.719 B | 21.819 B | **base64 data URI** |
| 7 buku lain | 650–1.306 B | URL Cloudinary | url |

→ **≈4,71 MB dari 4,75 MB (99,2 %) adalah cover base64 di dalam JSON.** Ini penyebab utama home page lambat, dan jalur upload admin masih menerima Base64 (lihat Q20).

**Target:** `GET /books/paginated` < 60 kB & p95 < 300 ms; `GET /books/:id` < 8 kB untuk 50 chapter.

---

## 4. Lighthouse — `/login` (mobile, simulated Slow 4G + 4× CPU)

| Kategori | Skor |
|---|---:|
| Performance | **56** |
| Accessibility | 91 |
| Best Practices | 100 |
| SEO | 83 |

| Metrik | Nilai |
|---|---:|
| FCP | 3,4 s |
| LCP | **11,5 s** |
| TBT | 440 ms |
| CLS | 0 |
| Speed Index | 3,9 s |
| TTI | 11,5 s |
| Total weight | **2.015 KiB** / 15 request |

**Resource terberat**

| Transfer | Tipe | URL |
|---:|---|---|
| 804,3 KB | Image | `…part-four-traced-…_q0mbsq.png` |
| 726,6 KB | Image | `…honkai-impact-artwork-…_xrefrv.jpg` |
| 213,5 KB | Script | `/assets/index-CDPRAoiL.js` |
| 100,8 KB | Image | `…WhatsApp_Image_…_q65fkc.jpg` |
| 82,9 KB | Image | `…250_wolupe.png` |
| 31,6 KB | Font | `fonts.gstatic.com/…/outfit…woff2` |
| 19,4 KB | CSS | `/assets/index-*.css` |
| 8,2 KB | Font | `fonts.gstatic.com/…/poppins…woff2` |

**Peluang yang dilaporkan Lighthouse**

| Peluang | Estimasi hemat |
|---|---|
| Eliminate render-blocking resources (Google Fonts `@import`) | 1.520 ms |
| Serve images in next-gen formats | 1.029 KiB |
| Properly size images | 802 KiB |
| Reduce unused JavaScript | 76 KiB |
| Reduce unused CSS | 16 KiB |
| Preconnect ke origin yang dipakai | 310 ms |

> `/home` **belum** bisa diukur dengan Lighthouse karena butuh akun login. Proxy baseline-nya: payload JSON 4,53 MiB (bagian 3) + bundle 803 kB yang sama.

**Target (Q22, Q33):** Performance ≥ 90 mobile, LCP < 2,5 s, CLS < 0,1, TBT < 200 ms.

---

## 5. Database (Neon) — fakta live

| Tabel | Baris |
|---|---:|
| `books` | 12 |
| `chapters` | 58 |
| `users` | 32 |
| `library` | 30 |
| `notifications` | 11 |
| `paragraph_comments` | **0** |
| `reading_progress` | **0** |

→ Kedua tabel yang mau dihapus **kosong** → Q01/Q02 aman, nol kehilangan data.

**Extension aktif:** `plpgsql`, `pg_session_jwt`, `pg_trgm`
**Index ada (21):** `books_title_trgm_idx`, `books_author_trgm_idx`, `books_category_trgm_idx`, `library_user_status_idx`, `library_user_added_at_idx`, semua unique constraint.

**Index yang BELUM ada:**
- `books (created_at)` — dipakai setiap pagination default.
- `chapters (book_id, number)` — lookup chapter & urutan (sekarang hanya PK).
- `notifications (user_id, created_at)` + partial `(user_id) WHERE is_read = false`.
- `likes (book_id)`.

---

## 5b. Hasil setelah Q19–Q24 (diukur ulang 2026-12-06)

Lighthouse mobile `/login` — pembanding langsung dengan §4:

| Metrik | Baseline (Q00) | Sekarang | Δ |
|---|---:|---:|---:|
| Performance | 56 | **79–80** | +23 |
| FCP | 3,4 s | 2,2–2,6 s | −1,0 s |
| LCP | **11,5 s** | **4,3 s** | −7,2 s |
| TBT | 440 ms | 50–60 ms | −390 ms |
| CLS | 0 | 0 | — |
| Total weight | 2.015 KiB | **304 KiB** | **−85%** |
| Request | 15 | 24 (file kecil) | +9 |
| Font pihak ketiga | 2 file gstatic | **0** (self-host, 160 KB) | — |

Payload API:

| Endpoint | Baseline | Sekarang |
|---|---:|---:|
| `/books/paginated?page=1&limit=12` | 4.750.576 B | **10.432 B** |
| `/books/book-18` | 2.821.312 B | **420 B** |
| `/chapters` | ~215 KB | ~16 KB |

Bundle: entry JS 806 kB (220 kB gzip) → **310 kB (99 kB gzip)**, 83 chunk.

## 6. Ringkasan selisih target

| Metrik | Sekarang | Target | Quest |
|---|---:|---:|---|
| Bundle awal (gzip) | 219,5 kB (1 chunk) | < 250 kB + split | Q19 |
| CSS | 112,3 kB | < 40 kB | Q03, Q19 |
| Payload `/books/paginated` | 4.750.756 B | < 60 kB | Q05, Q20 |
| p95 `/books/paginated` | 2.482 ms | < 300 ms | Q05, Q07, Q12 |
| LCP mobile `/login` | 11,5 s | < 2,5 s | Q20–Q22, Q24 |
| Performance mobile | 56 | ≥ 90 | semua |
| Byte `/login` | 2.015 KiB | < 500 KiB | Q20–Q25 |
| Kompresi API | tidak ada | brotli | Q25 |
| Request `/auth/me` per load | 4× | 1× | Q09 |
| Chunk per halaman | 1 (semua) | ≥ 1 per route | Q19 |

---

## 7. Cara reproduksi

```bash
# build + ukuran bundle
cd D:/elysiaapp/frontend && bun run build && ls -lh dist/assets

# backend + latency
cd D:/elysiaapp/backend && bun run src/index.ts          # :7860
for i in $(seq 20); do curl -s -o out.bin -w '%{time_total}\n' \
  "http://127.0.0.1:7860/books/paginated?page=1&limit=12"; done

# ukuran payload + kompresi
curl -s "http://127.0.0.1:7860/books/paginated?page=1&limit=12" | wc -c
curl -s -H 'Accept-Encoding: br, gzip' -D - -o out.bin \
  "http://127.0.0.1:7860/books/paginated?page=1&limit=12" | grep -i content-encoding

# gambar
curl -sL "https://res.cloudinary.com/<cloud>/image/upload/f_auto,q_auto,w_1600/<versi>/<file>" | wc -c

# lighthouse mobile
cd D:/elysiaapp/frontend && bun run preview --port 4173
CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" \
  npx lighthouse http://localhost:4173/login --only-categories=performance,accessibility,best-practices,seo \
  --output=json --output-path=../docs/baseline/lighthouse-login-mobile.json \
  --chrome-flags="--headless=new --no-sandbox --disable-gpu" --quiet

# audit DB
cd D:/elysiaapp/backend && bun run scripts/db-audit.ts
```

---

## 8. Temuan yang MENGUBAH rencana

| # | Temuan | Dampak ke plan |
|---|---|---|
| 1 | **Build gagal** (TS error `Toast.tsx`) | Blocker semua quest; sudah diperbaiki di Q00 |
| 2 | **Cover buku disimpan base64 di DB** (5 buku, 4,71 MB) | Q20 harus menambah migrasi cover → Cloudinary + ubah jalur upload admin & validasi |
| 3 | Index `pg_trgm` **ternyata ADA** di DB walau `0001` tidak ada di `_journal.json` | BUG-01 dikoreksi: bukan "index hilang", tapi "migrasi tidak reproducible". Tugas pertama Q07 = masukkan `0001` ke journal |
| 4 | API tanpa kompresi (4,5 MB mentah) | Q25 naik prioritas: P1 → **P0 bersama Q05** |
| 5 | `/books?limit=` diabaikan | Tambah ke Q08 (validasi parameter) |
| 6 | Google Fonts dimuat lewat `@import` di 3 CSS auth + reader | Q24 memblokir LCP; naikkan prioritas P1 → **P0** |
| 7 | `paragraph_comments` & `reading_progress` = 0 baris | Q01/Q02 tanpa backup khusus, cukup migration DROP |