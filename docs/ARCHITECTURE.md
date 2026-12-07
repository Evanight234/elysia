# ElysiaApp — Arsitektur & Keputusan Teknis

Dokumen ini mencatat keputusan yang **mengikat** implementasi (Quest 11–13), bukan tutorial.
Setiap keputusan menyertakan alasan dan angka yang sudah diukur.

---

## 1. Alur request

```
Browser (React 19, Vite)
   │  axios (timeout 15 s, dedupe GET, retry 2× untuk GET)
   ▼
Vercel / host Bun  ──►  Elysia (port 7860)
   │                        │  cache: Upstash Redis (REST) atau in-memory
   │                        ▼
   │                    Neon Postgres (driver `neon-http`)
   └──────────────────────────────────────────────────────────►
```

---

## 2. Driver database: tetap `neon-http`

**Keputusan:** memakai `drizzle-orm/neon-http` (stateless HTTP), **tidak** pindah ke `neon-serverless` Pool.

Konsekuensi yang harus dipahami:

| Sifat | Dampak |
|---|---|
| Setiap query = satu request HTTPS | Biaya per query = round-trip; **batching wajib** untuk query yang saling terkait |
| Tidak ada transaksi multi-statement | ID buku dibuat lewat **Postgres sequence** (`books_id_seq`), bukan `SELECT MAX()+1` |
| Tidak ada connection pooling di sisi app | Tidak ada kebocoran koneksi; tidak perlu `pg.Pool` |
| Cocok untuk serverless | Instance mati kapan saja tanpa memutus koneksi |

**Batching yang sudah dipakai:** `getBookById` menjalankan **4 query dalam satu `db.batch([...])`**
(buku, daftar chapter, cek like, progress baca) — sebelumnya 1 request + 3 paralel = 2 round-trip.

Kalau suatu saat butuh transaksi (mis. multi-tabel atomik), jalur migrasinya:
`@neondatabase/serverless` Pool + `drizzle-orm/neon-serverless`, connection string **`-pooler`** dari Neon,
lalu `createBook` kembali ke transaksi. Sampai kebutuhan itu muncul, `neon-http` lebih murah dan sederhana.

---

## 3. Cache (Quest 12)

`backend/src/utils/cache.ts` — satu API, dua backend:

- **Upstash Redis REST** bila `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` diset.
- **In-memory per-instance** sebagai fallback (app tetap jalan tanpa Redis; cache hilang saat cold start).

**Invalidasi:** version counter per namespace (`INCR books:version`), sehingga key lama `books:v{n}:*`
otomatis tidak terpakai. Tidak ada `KEYS`/scan — O(1) dan aman di serverless.

| Key | TTL |
|---|---|
| `books:v{n}:page:{page}:{limit}` | 60 s |
| `books:v{n}:search:{q}:{page}:{limit}` | 30 s |
| `books:v{n}:detail:{id}` (hanya anonim) | 120 s |
| `books:v{n}:admin:stats` | 300 s |

Aturan penting:
- Response **per-user** (`isLiked`, `lastChapterRead`) **tidak** di-cache → `X-Cache: BYPASS`.
- Mutasi buku/chapter memanggil `invalidate('books')` sehingga daftar langsung segar.
- Redis mati/lambat tidak menjatuhkan request (timeout 1,5 s, error ditelan → fallback ke DB).

**Terukur** (`/books/paginated?page=1&limit=4`, 10 request):

| | p50 | p95 |
|---|---:|---:|
| MISS | 263 ms | — |
| HIT | **15 ms** | 24 ms |

---

## 4. Panggilan eksternal (Quest 11)

| Pemanggil | Batas | Retry |
|---|---|---|
| axios (browser → API) | 15 s | 2× backoff 300/600 ms, **hanya GET**, tidak untuk 4xx |
| Redis REST (Upstash) | 1,5 s (`AbortSignal.timeout`) | tidak — gagal = lewati cache |
| Elysia | `TIMEOUT`/`ABORTED` → **504** dengan pesan jelas | klien yang memutuskan retry |

Prinsip: **mutasi tidak pernah diulang otomatis** (POST/PATCH/DELETE) supaya tidak terjadi double write.

---

## 5. Beban & koneksi

Uji 100 request paralel (50 worker) ke backend lokal:

| Skenario | Hasil |
|---|---|
| 50× `/books/paginated?limit=8` + 50× `/books/book-13` | **100/100 status 200**, wall 3,5 s, p50 1.425 ms |
| 100× `/books/search?q=zzz` (payload 115 B) | **100/100 status 200**, wall 6,0 s, p50 605 ms |

Interpretasi jujur:
- **Tidak ada** connection leak / error 5xx pada 100 request paralel → driver HTTP aman.
- Angka p50 masih didominasi **payload** dan overhead host lokal (Python threadpool), bukan query:
  `/books/paginated` masih mengangkut **4,75 MB** karena 5 cover tersimpan base64 → **Quest 20**.
- Setelah cover dipindah ke Cloudinary dan kompresi aktif, uji ini perlu diulang untuk angka final.

---

## 6. Yang belum diputuskan

- **Redis produksi:** perlu akun Upstash (free tier cukup). Tanpa itu, cache hanya in-memory per instance.
- **Load balancer:** tidak perlu di Vercel (auto-scale). Relevan hanya bila pindah VPS/Docker (port 7860).
- **Background job:** view counter & broadcast notifikasi masih sinkron → Quest 28.
- **Render di server:** masih SPA murni → Quest 27.