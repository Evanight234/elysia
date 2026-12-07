import { Elysia } from "elysia";
import { authRoute } from "./modules/auth/auth.route";
import { swagger } from "@elysiajs/swagger";
import { cors } from "@elysiajs/cors";
import { bookRoute } from './modules/books/books.route';
import { libraryRoute } from './modules/library/library.route';
import { notifRoute } from './modules/Notification/notif.route'
import { profileRoute } from './modules/profile/profile.route'
import { recommendationRoute } from './modules/recomendation/recomendation.route';
import { adminRoute } from './modules/admin/admin.route';
import { chapterRoute } from './modules/chapters/chapter.route'
import { aiRoute } from './modules/ai/ai.route'
import { metricsRoute } from './modules/metrics/metrics.route'
import { errorResponse, successResponse } from "./utils/response";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { db } from "./db";
import { sql } from "drizzle-orm";
import { drain, startWorker } from "./jobs";
import { newRequestId, recordRequest, requestSummary } from "./utils/tracing";

const isProduction = process.env.NODE_ENV === 'production'

const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://elysia-kappa-seven.vercel.app',
  ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
]

const app = new Elysia()
  // Setiap request diberi id + waktu mulai untuk tracing (Quest 31)
  .derive({ as: 'global' }, () => ({ reqStart: performance.now(), reqId: newRequestId() }))
  .use(cors({
    origin: (request: Request): boolean => {
      const origin = request.headers.get('origin')
      if (!origin) return true
      if (allowedOrigins.includes(origin)) return true
      // Support preview deployments on Vercel only if explicitly matching project prefix
      if (origin.startsWith('https://elysia-') && origin.endsWith('.vercel.app')) {
        return true
      }
      return false
    },
    credentials: true,
  }))
  .onAfterHandle(({ set, request, response, reqStart, reqId }: any) => {
    // ── Tracing (Quest 31) ───────────────────────────────────────────
    if (reqStart && reqId) {
      const path = new URL(request.url).pathname
      set.headers['X-Request-Id'] = reqId
      recordRequest({
        id: reqId,
        method: request.method,
        path,
        status: Number(set.status) || 200,
        ms: Math.round(performance.now() - reqStart),
        at: Date.now(),
      })
    }

    set.headers['X-Content-Type-Options'] = 'nosniff'
    set.headers['X-Frame-Options'] = 'DENY'
    set.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    set.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
    set.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:;"

    // ── Kompresi response (Quest 25) ──────────────────────────────────
    // Baseline Q00: API mengirim JSON 4,5 MB tanpa Content-Encoding sama sekali.
    // Body gambar (Response) dilewati — sudah terkompresi, brotli malah membengkakkan.
    if (response instanceof Response) return
    if (response === null || response === undefined) return
    if (typeof response === 'function') return

    const accept = String(request?.headers?.get?.('accept-encoding') ?? '').toLowerCase()
    const useBrotli = accept.includes('br')
    const useGzip = !useBrotli && accept.includes('gzip')
    if (!useBrotli && !useGzip) return

    const text = typeof response === 'string' ? response : JSON.stringify(response)
    if (typeof text !== 'string' || text.length < 1024) return

    const compressed = useBrotli ? brotliCompressSync(text) : gzipSync(text)
    set.headers['Content-Type'] = 'application/json;charset=utf-8'
    set.headers['Content-Encoding'] = useBrotli ? 'br' : 'gzip'
    // Vary bisa sudah diisi CORS (huruf kecil/besar berbeda) → gabungkan dengan aman
    const existingVary = String(set.headers['Vary'] ?? set.headers['vary'] ?? '')
    set.headers['Vary'] = existingVary
      ? existingVary.toLowerCase().includes('accept-encoding')
        ? existingVary
        : `${existingVary}, Accept-Encoding`
      : 'Accept-Encoding'
    delete set.headers['Content-Length']
    return compressed
  })
  .onError(({ code, error, set }: any) => {
    if (code === 'VALIDATION') {
      set.status = 422
      return errorResponse((error as any)?.message || 'Validation error', 422)
    }
    if (code === 'NOT_FOUND') {
      set.status = 404
      return errorResponse('Route tidak ditemukan', 404)
    }
    // Request dibatalkan / timeout → 504 supaya klien tahu boleh retry (Quest 11)
    if (code === 'TIMEOUT' || code === 'ABORTED') {
      set.status = 504
      return errorResponse('Permintaan melewati batas waktu server', 504)
    }
    // Jika middleware sudah menetapkan status 4xx (seperti 401 / 403), pertahankan status dan pesan tersebut
    const rawStatus = typeof set.status === 'number' ? set.status : Number(set.status)
    if (!isNaN(rawStatus) && rawStatus >= 400 && rawStatus < 500) {
      const msg = (error as any)?.message || 'Terjadi kesalahan pada permintaan'
      return errorResponse(msg, rawStatus)
    }
    console.error('Global Error Handler:', error)
    set.status = 500
    return errorResponse('Terjadi kesalahan internal pada server', 500)
  })
  .get("/", () => "Hello Elysia")

  /** Liveness: dipakai load balancer / uptime check (Quest 29). */
  /**
   * Drainer antrian job untuk cron (Quest 28).
   * Serverless bisa mati kapan saja, jadi antrian in-memory tidak bisa
   * diandalkan: panggil endpoint ini dari Vercel Cron / QStash tiap menit
   * dengan header `x-job-secret: $JOB_SECRET`.
   */
  .post("/internal/jobs/run", async ({ headers, set }: any) => {
    const secret = process.env.JOB_SECRET
    if (!secret || headers["x-job-secret"] !== secret) {
      set.status = 401
      return errorResponse("Unauthorized", 401)
    }
    const result = await drain()
    return successResponse(result, "Job dijalankan")
  })

  .get("/health", () => ({ status: "ok", uptime: Math.round(process.uptime()) }))

  /** Readiness: benar-benar menyentuh DB, bukan sekadar proses hidup. */
  .get("/ready", async ({ set }) => {
    try {
      await db.execute(sql`select 1`)
      return { status: "ready", db: "ok" }
    } catch (err) {
      set.status = 503
      return { status: "degraded", db: "down" }
    }
  })

// Nonaktifkan Swagger di production untuk mencegah information disclosure
if (!isProduction) {
  app.use(swagger({
    documentation: {
      info: {
        title: 'Elysia API Documentation',
        version: '1.0.0'
      }
    }
  }))
}

app
  .use(authRoute)
  .use(bookRoute)
  .use(libraryRoute)
  .use(notifRoute)
  .use(profileRoute)
  .use(recommendationRoute)
  .use(adminRoute)
  .use(chapterRoute)
  .use(aiRoute)
  .use(metricsRoute);

if (!process.env.VERCEL) {
  // Worker in-process hanya untuk deployment yang hidup terus (bukan serverless)
  startWorker();
  app.listen(process.env.PORT ?? 7860);
  console.log(
    `Elysia is running at ${app.server?.hostname}:${app.server?.port}`
  );
}

export default app;
