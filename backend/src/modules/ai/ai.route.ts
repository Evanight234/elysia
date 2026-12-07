import { Elysia, t } from 'elysia'
import { authMiddleware } from '../../middleware/auth.middleware'
import { errorResponse } from '../../utils/response'

/**
 * Streaming LLM per token (Quest 30).
 *
 * STATUS: plumbing siap pakai, TANPA fitur produk. Repo ini belum punya fitur
 * AI, jadi endpoint ini hanya meneruskan stream SSE dari provider yang
 * kompatibel OpenAI. Aktif hanya kalau `AI_API_URL` diset; kalau tidak, 503
 * dengan pesan jelas (bukan crash).
 *
 * Kontrak:
 *   POST /ai/chat  { messages: [{ role, content }], model?: string }
 *   → text/event-stream, tiap `data:` berisi potongan JSON dari provider,
 *     diakhiri `data: [DONE]`.
 *
 * Frontend tinggal membaca `res.body.getReader()` + TextDecoder, atau
 * EventSource kalau memakai GET. Batas waktu 60 s dan bisa di-abort klien
 * (AbortSignal diteruskan ke provider).
 */
export const aiRoute = new Elysia({ prefix: '/ai' })
  .use(authMiddleware)
  .post(
    '/chat',
    async ({ body, set, request }) => {
      const upstream = process.env.AI_API_URL
      if (!upstream) {
        set.status = 503
        return errorResponse('Fitur AI belum dikonfigurasi (AI_API_URL kosong)', 503)
      }

      const key = process.env.AI_API_KEY
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 60_000)
      // kalau klien memutus koneksi, hentikan juga panggilan ke provider
      request.signal.addEventListener('abort', () => controller.abort())

      try {
        const upstreamRes = await fetch(upstream, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(key ? { Authorization: `Bearer ${key}` } : {}),
          },
          body: JSON.stringify({ ...body, stream: true }),
          signal: controller.signal,
        })

        if (!upstreamRes.ok || !upstreamRes.body) {
          set.status = 502
          return errorResponse(`Provider AI menolak permintaan (${upstreamRes.status})`, 502)
        }

        // Teruskan stream apa adanya: tidak di-buffer, tidak dikompres
        return new Response(upstreamRes.body, {
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          },
        })
      } catch (err: any) {
        set.status = err?.name === 'AbortError' ? 504 : 502
        return errorResponse('Streaming AI gagal atau melewati batas waktu', set.status as number)
      } finally {
        clearTimeout(timeout)
      }
    },
    {
      body: t.Object({
        messages: t.Array(
          t.Object({ role: t.String(), content: t.String() }),
          { minItems: 1 }
        ),
        model: t.Optional(t.String()),
      }),
    }
  )