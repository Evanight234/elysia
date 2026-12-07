import { Elysia, t } from 'elysia'
import { adminOnly } from '../../middleware/role.middleware'
import { successResponse, errorResponse } from '../../utils/response'
import { BUDGETS, recordVital, vitalsSummary, VITALS } from '../../utils/rum'
import { requestSummary } from '../../utils/tracing'

/**
 * Endpoint metrik (Quest 31 & 32).
 *
 * POST /metrics        — dipanggil browser lewat navigator.sendBeacon, publik,
 *                        hanya menerima nama metrik yang di-whitelist.
 * GET  /metrics/summary — ringkasan p75/p95 Web Vitals + route terlambat (admin).
 */
export const metricsRoute = new Elysia({ prefix: '/metrics' })
  .post(
    '/',
    async ({ body, set }) => {
      if (!VITALS.includes(body.name as (typeof VITALS)[number])) {
        set.status = 422
        return errorResponse('Nama metrik tidak dikenal', 422)
      }
      if (!Number.isFinite(body.value) || body.value < 0) {
        set.status = 422
        return errorResponse('Nilai metrik tidak valid', 422)
      }
      const path = typeof body.path === 'string' ? body.path.slice(0, 120) : '/'
      recordVital(body.name as (typeof VITALS)[number], body.value, path)
      set.status = 204
      return new Response(null, { status: 204 })
    },
    {
      body: t.Object({
        name: t.String(),
        value: t.Number(),
        id: t.Optional(t.String()),
        path: t.Optional(t.String()),
      }),
    }
  )

  .use(adminOnly)
  .get('/summary', () => successResponse({
    vitals: vitalsSummary(),
    budgets: BUDGETS,
    slowRoutes: requestSummary(),
  }))