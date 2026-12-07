/**
 * Cache hasil query panas (Quest 12).
 *
 * Dua backend, satu API:
 *  - Upstash Redis REST (kalau `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` diset)
 *  - fallback in-memory per-instance (kalau belum ada Redis: app tetap jalan,
 *    hanya cache-nya lokal dan hilang saat cold start)
 *
 * Invalidasi memakai version counter per namespace, bukan `KEYS`/prefix scan:
 * `INCR books:version` membuat seluruh key `books:v{n}:*` langsung basi — O(1),
 * aman untuk serverless, dan tidak perlu enumerasi key.
 */

type Entry = { value: unknown; expiresAt: number }

const memory = new Map<string, Entry>()
const memoryVersions = new Map<string, number>()

const REST_URL = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, '')
const REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN

export const cacheBackend: 'upstash' | 'memory' = REST_URL && REST_TOKEN ? 'upstash' : 'memory'

async function upstash(command: (string | number)[]): Promise<unknown> {
  if (!REST_URL || !REST_TOKEN) return null
  try {
    const res = await fetch(`${REST_URL}/${command.map((c) => encodeURIComponent(String(c))).join('/')}`, {
      headers: { Authorization: `Bearer ${REST_TOKEN}` },
      signal: AbortSignal.timeout(1500),
    })
    if (!res.ok) return null
    const json = (await res.json()) as { result?: unknown }
    return json.result ?? null
  } catch {
    // Redis mati/lambat tidak boleh menjatuhkan request user
    return null
  }
}

async function readVersion(ns: string): Promise<number> {
  if (cacheBackend === 'upstash') {
    const v = await upstash(['GET', `${ns}:version`])
    return Number(v ?? 0) || 0
  }
  return memoryVersions.get(ns) ?? 0
}

export async function invalidate(ns: string): Promise<void> {
  if (cacheBackend === 'upstash') {
    await upstash(['INCR', `${ns}:version`])
    return
  }
  memoryVersions.set(ns, (memoryVersions.get(ns) ?? 0) + 1)
  for (const key of memory.keys()) if (key.startsWith(`${ns}:v`)) memory.delete(key)
}

export async function get<T>(key: string): Promise<T | null> {
  if (cacheBackend === 'upstash') {
    const raw = await upstash(['GET', key])
    if (typeof raw !== 'string') return null
    try {
      return JSON.parse(raw) as T
    } catch {
      return null
    }
  }
  const hit = memory.get(key)
  if (!hit) return null
  if (hit.expiresAt < Date.now()) {
    memory.delete(key)
    return null
  }
  return hit.value as T
}

export async function set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  if (cacheBackend === 'upstash') {
    await upstash(['SET', key, JSON.stringify(value), 'EX', Math.max(1, Math.floor(ttlSeconds))])
    return
  }
  memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 })
}

/**
 * Ambil dari cache atau hitung lalu simpan.
 * Selalu mengembalikan `hit` supaya route bisa mengirim header `X-Cache`.
 */
export async function cached<T>(
  ns: string,
  suffix: string,
  ttlSeconds: number,
  compute: () => Promise<T>
): Promise<{ value: T; hit: boolean }> {
  const key = `${ns}:v${await readVersion(ns)}:${suffix}`
  const found = await get<T>(key)
  if (found !== null) return { value: found, hit: true }

  const value = await compute()
  // Jangan cache hasil kosong: lebih baik query ulang daripada menyajikan
  // "tidak ada data" selama TTL penuh.
  if (value !== null && value !== undefined) await set(key, value, ttlSeconds)
  return { value, hit: false }
}

/** Hanya untuk test: kosongkan seluruh cache in-memory. */
export function __resetMemoryCache() {
  memory.clear()
  memoryVersions.clear()
}