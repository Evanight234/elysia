/**
 * Antrian tugas latar (Quest 28).
 *
 * Tujuan: pekerjaan non-kritis (menaikkan view count, fan-out notifikasi) tidak
 * lagi menahan response API. Modelnya sengaja sederhana dan portabel:
 *
 *  - `enqueue()` menaruh job di memori lalu `drain()` dijalankan tanpa ditunggu
 *    (fire-and-forget), jadi handler HTTP tetap < 200 ms.
 *  - `drain()` juga bisa dipanggil dari luar lewat
 *    `POST /internal/jobs/run` (header `x-job-secret`) — inilah pintu untuk
 *    Vercel Cron / QStash di production, karena proses serverless bisa mati
 *    kapan saja sehingga antrian in-memory tidak bisa diandalkan.
 *
 * Job harus idempoten: kalau di-retry, hasil akhirnya sama.
 */
import { db } from '../db'
import { books, notifications, users } from '../db/schema'
import { eq, sql } from 'drizzle-orm'

export type JobName = 'increment-view' | 'broadcast-notification'

interface Job {
  id: number
  name: JobName
  payload: Record<string, unknown>
  attempts: number
}

let seq = 0
const queue: Job[] = []
const MAX_ATTEMPTS = 3
const stats = { processed: 0, failed: 0 }

/** View per buku dikumpulkan dulu supaya 100 kunjungan = 1 UPDATE. */
const pendingViews = new Map<string, number>()

const handlers: Record<JobName, (payload: any) => Promise<void>> = {
  'increment-view': async ({ bookId, count }) => {
    await db
      .update(books)
      .set({ viewCount: sql`${books.viewCount} + ${Number(count) || 1}` })
      .where(eq(books.id, String(bookId)))
  },

  'broadcast-notification': async ({ title, message }) => {
    // Dulu: satu baris dengan userId 'all' → melanggar FK users.id dan tidak
    // pernah terbaca user mana pun. Sekarang: satu baris per user aktif.
    const recipients = await db.select({ id: users.id }).from(users).where(eq(users.role, 'USER'))
    if (recipients.length === 0) return

    const rows = recipients.map((r) => ({
      userId: r.id,
      title: String(title),
      message: String(message),
      isRead: false,
    }))

    const CHUNK = 200
    for (let i = 0; i < rows.length; i += CHUNK) {
      await db.insert(notifications).values(rows.slice(i, i + CHUNK))
    }
  },
}

export function enqueue(name: JobName, payload: Record<string, unknown>): void {
  queue.push({ id: ++seq, name, payload, attempts: 0 })
}

/** Kumpulkan view lalu kirim sebagai satu job (dipanggil dari route). */
export function trackView(bookId: string): void {
  pendingViews.set(bookId, (pendingViews.get(bookId) ?? 0) + 1)
}

function flushViews(): void {
  for (const [bookId, count] of pendingViews) {
    enqueue('increment-view', { bookId, count })
  }
  pendingViews.clear()
}

export async function drain(limit = 50): Promise<{ processed: number; failed: number; remaining: number }> {
  flushViews()

  let processed = 0
  let failed = 0
  let handled = 0

  while (queue.length > 0 && handled < limit) {
    const job = queue.shift()!
    handled += 1
    try {
      await handlers[job.name](job.payload)
      processed += 1
      stats.processed += 1
    } catch (err) {
      job.attempts += 1
      if (job.attempts < MAX_ATTEMPTS) {
        queue.push(job) // retry di putaran berikutnya
      } else {
        failed += 1
        stats.failed += 1
        console.error(`[jobs] ${job.name} gagal permanen:`, err)
      }
    }
  }

  return { processed, failed, remaining: queue.length }
}

/** Jalankan drain setiap 5 detik selama proses hidup (non-serverless). */
export function startWorker(): void {
  const timer = setInterval(() => {
    if (queue.length > 0 || pendingViews.size > 0) {
      void drain().catch((err) => console.error('[jobs] drain error:', err))
    }
  }, 5000)
  // jangan menahan proses tetap hidup hanya karena interval ini
  ;(timer as unknown as { unref?: () => void }).unref?.()
}

export function queueStats() {
  return { queued: queue.length, pendingViews: pendingViews.size, ...stats }
}