/**
 * RUM — menerima metrik Web Vitals dari browser (Quest 32).
 *
 * Disimpan sebagai sampel ringkas di memori + satu baris JSON ke stdout
 * (bisa ditelan Vercel Log Drain). Tanpa tabel baru karena volume kecil dan
 * metrik ini tidak perlu histori panjang; kalau nanti perlu tren, tinggal
 * ganti `samples` dengan Upstash/Postgres.
 */
export const VITALS = ['LCP', 'INP', 'CLS', 'TTFB', 'FCP'] as const
export type VitalName = (typeof VITALS)[number]

export const BUDGETS: Record<VitalName, number> = {
  LCP: 2500,
  INP: 200,
  CLS: 0.1,
  TTFB: 800,
  FCP: 1800,
}

interface Sample {
  name: VitalName
  value: number
  path: string
  at: number
}

const samples: Sample[] = []
const MAX_SAMPLES = 500
const violations: Sample[] = []

export function recordVital(name: VitalName, value: number, path: string) {
  const sample = { name, value, path, at: Date.now() }
  samples.push(sample)
  if (samples.length > MAX_SAMPLES) samples.shift()

  const budget = BUDGETS[name]
  const overBudget = name === 'CLS' ? value > budget : value > budget
  if (overBudget) {
    violations.push(sample)
    if (violations.length > MAX_SAMPLES) violations.shift()
    console.log(JSON.stringify({ level: 'warn', kind: 'vital_budget', ...sample, budget }))
  }
}

const pct = (arr: number[], q: number) => {
  if (arr.length === 0) return 0
  const sorted = [...arr].sort((a, b) => a - b)
  return Math.round(sorted[Math.min(sorted.length - 1, Math.round(q * (sorted.length - 1)))] * 100) / 100
}

export function vitalsSummary() {
  const byName = new Map<VitalName, number[]>()
  for (const s of samples) {
    const list = byName.get(s.name) ?? []
    list.push(s.value)
    byName.set(s.name, list)
  }

  return {
    samples: samples.length,
    violations: violations.length,
    metrics: [...byName.entries()].map(([name, values]) => ({
      name,
      count: values.length,
      p75: pct(values, 0.75),
      p95: pct(values, 0.95),
      budget: BUDGETS[name],
      ok: pct(values, 0.75) <= BUDGETS[name],
    })),
  }
}