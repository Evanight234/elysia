/**
 * Trace request lambat (Quest 31).
 *
 * Setiap request mendapat `X-Request-Id` dan durasinya dihitung. Yang melewati
 * ambang (default 300 ms) dicatat sebagai satu baris JSON ke stdout — format ini
 * bisa langsung ditelan Vercel Log Drain / Axiom / Datadog tanpa parser khusus.
 *
 * Kenapa di level request, bukan per query: driver `neon-http` melakukan satu
 * round-trip HTTPS per query, jadi durasi request sudah mencakup seluruh biaya
 * DB. Untuk menelusuri query individual, gunakan `scripts/explain.ts`.
 */
import { createId } from '@paralleldrive/cuid2'

export const SLOW_REQUEST_MS = Number(process.env.SLOW_REQUEST_MS ?? 300)

interface Sample {
  id: string
  method: string
  path: string
  status: number
  ms: number
  at: number
}

const recent: Sample[] = []
const MAX_SAMPLES = 200

export function recordRequest(sample: Sample) {
  recent.push(sample)
  if (recent.length > MAX_SAMPLES) recent.shift()

  if (sample.ms >= SLOW_REQUEST_MS) {
    console.log(
      JSON.stringify({
        level: 'warn',
        kind: 'slow_request',
        ...sample,
      })
    )
  }
}

/** Ringkasan p50/p95 per route — dipakai /metrics/summary. */
export function requestSummary() {
  const byRoute = new Map<string, number[]>()
  for (const s of recent) {
    const key = `${s.method} ${s.path}`
    const list = byRoute.get(key) ?? []
    list.push(s.ms)
    byRoute.set(key, list)
  }

  const pct = (arr: number[], q: number) => {
    const sorted = [...arr].sort((a, b) => a - b)
    return sorted[Math.min(sorted.length - 1, Math.round(q * (sorted.length - 1)))] ?? 0
  }

  return [...byRoute.entries()]
    .map(([route, values]) => ({
      route,
      count: values.length,
      p50: pct(values, 0.5),
      p95: pct(values, 0.95),
      max: Math.max(...values),
    }))
    .sort((a, b) => b.p95 - a.p95)
}

export function newRequestId(): string {
  return createId()
}