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

## 6. Background job (Quest 28)

`backend/src/jobs/index.ts` — antrian in-memory, worker 5 detik, retry 3×, semua job wajib idempoten.

| Job | Pemicu | Efek |
|---|---|---|
| `increment-view` | `POST /books/:id/view` (202 langsung) | View dikumpulkan, lalu **1 UPDATE per buku per batch** |
| `broadcast-notification` | admin | Insert **satu baris per user** (27 user saat ini) |

**Serverless:** proses bisa mati kapan saja, jadi antrian in-memory tidak bisa diandalkan. Panggil
`POST /internal/jobs/run` dengan header `x-job-secret: $JOB_SECRET` dari Vercel Cron (tiap menit)
atau QStash. Tanpa secret → 401.

Catatan bug yang ditutup: broadcast lama memakai `userId: 'all'` yang **melanggar FK** `users.id`
(terbukti `23503`) sehingga tidak pernah bisa terkirim; view counter dulu tidak pernah bertambah sama sekali.

## 7. Scaling & health (Quest 29)

| Endpoint | Guna |
|---|---|
| `GET /health` | liveness murah (`{status, uptime}`) |
| `GET /ready` | readiness yang benar-benar `select 1` ke DB |

- **Vercel**: tidak perlu load balancer — platform auto-scale per request. Cukup `/health`.
- **VPS/Docker** (`Dockerfile` port 7860): Nginx/Caddy `least_conn` + 2+ instance Bun, probe `/ready`,
  sticky session tidak perlu karena JWT stateless.
- **Rate limit**: `elysia-rate-limit` saat ini **in-memory**, jadi tidak berlaku lintas instance.
  Sebelum multi-instance, pindahkan store-nya ke Redis (Upstash) atau pasang limit di reverse proxy.

## 8. AI streaming (Quest 30)

`POST /ai/chat` (wajib login) meneruskan SSE dari provider OpenAI-compatible; `AI_API_URL` kosong →
503 dengan pesan jelas, `AbortSignal` 60 s, `X-Accel-Buffering: no`. Mekanisme sudah diuji dengan
provider tiruan, tetapi **tidak ada UI** karena fitur produknya belum dipilih.

## 9. Observability (Quest 31–34)

| Alat | Di mana | Isi |
|---|---|---|
| `X-Request-Id` | setiap response | cuid2, untuk korelasi error FE ↔ log |
| Log `slow_request` | stdout (JSON) | request ≥ `SLOW_REQUEST_MS` (default 300 ms) |
| `GET /metrics/summary` | admin | p50/p95 per route + p75 Web Vitals vs budget |
| `POST /metrics` | publik (beacon) | LCP/INP/CLS/TTFB/FCP dari browser nyata |

Budget yang dipakai sebagai alarm: LCP ≤ 2500 ms, INP ≤ 200 ms, CLS ≤ 0,1,
TTFB ≤ 800 ms, FCP ≤ 1800 ms, plus budget bundle (entry 120 kB gzip, chunk 45 kB, CSS 45 kB).

CI (`.github/workflows/performance.yml`) menjalankan: build → `check:third-party` → `check:bundle`
→ Lighthouse CI dengan assertion yang sama. Tanpa langkah ini, hasil optimasi akan mundur pelan-pelan.

**Hasil uji perangkat lambat (CPU 6×, Slow 4G, `/login`):** Performance 76, FCP 2,1 s, LCP 3,7 s,
TBT 450 ms, CLS 0, total 307 KiB. Elemen LCP = `.login-wrapper` (background hero) → sisa biaya ada di
gambar latar dan eksekusi JS, bukan layout.

## 10. Yang belum diputuskan

- **Redis produksi:** perlu akun Upstash (free tier cukup). Tanpa itu, cache hanya in-memory per instance.
- **Load balancer:** tidak perlu di Vercel (auto-scale). Relevan hanya bila pindah VPS/Docker (port 7860).
- **Background job:** view counter & broadcast notifikasi masih sinkron → Quest 28.
- **Render di server:** masih SPA murni → Quest 27.