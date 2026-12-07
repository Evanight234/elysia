import { describe, expect, it, beforeEach } from 'bun:test'
import { __resetMemoryCache, cached, cacheBackend, get, invalidate, set } from './cache'

// Test hanya menjalankan jalur in-memory (tanpa UPSTASH_* env), yang dipakai
// sebagai fallback di production kalau Redis belum dikonfigurasi.
describe('cache (memory backend)', () => {
  beforeEach(() => __resetMemoryCache())

  it('menyimpan lalu mengembalikan nilai', async () => {
    await set('books:v0:test', { a: 1 }, 60)
    expect(await get('books:v0:test')).toEqual({ a: 1 })
  })

  it('cached() memanggil compute sekali lalu HIT', async () => {
    let calls = 0
    const compute = async () => {
      calls++
      return { items: [1, 2, 3] }
    }
    const first = await cached('books', 'list:1', 60, compute)
    const second = await cached('books', 'list:1', 60, compute)

    expect(calls).toBe(1)
    expect(first.hit).toBe(false)
    expect(second.hit).toBe(true)
    expect(second.value).toEqual({ items: [1, 2, 3] })
  })

  it('invalidate() membuat entry lama tidak terpakai', async () => {
    let calls = 0
    const compute = async () => {
      calls++
      return { n: calls }
    }
    await cached('books', 'list', 60, compute)
    await invalidate('books')
    const after = await cached('books', 'list', 60, compute)

    expect(after.hit).toBe(false)
    expect(after.value).toEqual({ n: 2 })
  })

  it('TTL habis → dihitung ulang', async () => {
    let calls = 0
    const compute = async () => ({ n: ++calls })
    await cached('books', 'ttl', 0, compute)
    await new Promise((r) => setTimeout(r, 10))
    const again = await cached('books', 'ttl', 0, compute)

    expect(again.hit).toBe(false)
    expect(again.value).toEqual({ n: 2 })
  })

  it('backend default adalah memory saat env Redis kosong', () => {
    expect(cacheBackend).toBe('memory')
  })
})