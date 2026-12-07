import { Elysia, t } from 'elysia'
import { jwt } from '@elysiajs/jwt'
import { authMiddleware } from '../../middleware/auth.middleware'
import { adminOnly } from '../../middleware/role.middleware'
import {
    getAllBooks,
    getBooksPaginated,
    searchBooks,
    searchBooksPaginated,
    getBookById,
    getChapterByNumber,
    createBook,
    updateBook,
    deleteBook,
    toggleLike,
    getAdminBookStats,
    getBooksByCategory
} from './books.service'
import { createBookSchema, UpdateBookSchema } from './books.Schema'
import { successResponse, errorResponse, formatDbError } from '../../utils/response'
import { NewBook } from '../../db/schema'
import { books } from '../../db/schema'
import { db } from '../../db'
import { eq } from 'drizzle-orm'
import { createHash } from 'node:crypto'
import { cached, invalidate } from '../../utils/cache'
import { trackView } from '../../jobs'

/** Namespace cache katalog — semua key buku ikut basi saat data berubah. */
const CACHE_NS = 'books'
const TTL = { list: 60, detail: 120, stats: 300 } as const

export const bookRoute = new Elysia({ prefix: '/books' })
    /**
     * Header cache untuk response publik yang sudah dilindungi Redis (Quest 23).
     * `s-maxage` dipakai CDN Vercel; `Vary: Authorization` memastikan cache
     * tidak pernah menyajikan respons milik user lain (detail per-user = BYPASS).
     */
    .onAfterHandle(({ set, request }) => {
        const xCache = set.headers['X-Cache']
        if (!xCache || request.method !== 'GET') return

        if (xCache === 'BYPASS') {
            set.headers['Cache-Control'] = 'private, no-store'
            return
        }

        set.headers['Cache-Control'] = 'public, s-maxage=60, stale-while-revalidate=300'
        set.headers['Vary'] = 'Authorization'
    })
    .use(
        jwt({
            name: 'jwt',
            secret: process.env.JWT_SECRET!,
        })
    )
    // Helper to get optional user without throwing error
    .derive(async ({ jwt, headers }) => {
        const authHeader = headers.authorization
        if (!authHeader || !authHeader.startsWith('Bearer ')) return { user: null }

        const token = authHeader.split(' ')[1]
        const payload = await jwt.verify(token)
        return { user: payload as any }
    })

    // ── PUBLIC ROUTES ─────────────────────────────────────

    // GET /books — dibatasi (default 100, maks 200) supaya tidak pernah
    // mengembalikan seluruh tabel tanpa batas (Quest 06)
    .get('/', async ({ query, set }) => {
        try {
            const limit = Math.min(Math.max(Number(query.limit) || 100, 1), 200)
            const { value, hit } = await cached(CACHE_NS, `all:${limit}`, TTL.list, () => getAllBooks(limit))
            set.headers['X-Cache'] = hit ? 'HIT' : 'MISS'
            return successResponse(value)
        } catch (error: any) {
            set.status = 500
            return errorResponse(formatDbError(error), 500)
        }
    }, { query: t.Object({ limit: t.Optional(t.String()) }) })

    // GET /books/paginated?page=1&limit=10
    .get('/paginated', async ({ query, set }) => {
        try {
            const page = Math.max(Number(query.page) || 1, 1)
            const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100)
            const { value, hit } = await cached(CACHE_NS, `page:${page}:${limit}`, TTL.list, () =>
                getBooksPaginated(page, limit)
            )
            set.headers['X-Cache'] = hit ? 'HIT' : 'MISS'
            return successResponse(value)
        } catch (error: any) {
            set.status = 500
            return errorResponse(formatDbError(error), 500)
        }
    }, { query: t.Object({ page: t.Optional(t.String()), limit: t.Optional(t.String()) }) })

    // GET /books/search?q=xxx&page=1&limit=10
    .get(
        '/search',
        async ({ query, set }) => {
            try {
                const q = query.q || ''
                if (query.page || query.limit) {
                    const page = Math.max(Number(query.page) || 1, 1)
                    const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100)
                    const { value, hit } = await cached(CACHE_NS, `search:${q}:${page}:${limit}`, 30, () =>
                        searchBooksPaginated(q, page, limit)
                    )
                    set.headers['X-Cache'] = hit ? 'HIT' : 'MISS'
                    return successResponse(value)
                }
                const { value, hit } = await cached(CACHE_NS, `search:${q}:all`, 30, () => searchBooks(q))
                set.headers['X-Cache'] = hit ? 'HIT' : 'MISS'
                return successResponse(value)
            } catch (error: any) {
                set.status = 500
                return errorResponse(formatDbError(error), 500)
            }
        },
        {
            query: t.Object({
                q: t.Optional(t.String()),
                page: t.Optional(t.String()),
                limit: t.Optional(t.String())
            })
        }
    )

    // GET /books/:id
    // Hanya response anonim yang di-cache: untuk user login, isLiked /
    // lastChapterRead bersifat per-user sehingga tidak boleh dibagi.
    .get('/:id', async ({ params, set, user }) => {
        try {
            let data
            if (user?.id) {
                data = await getBookById(params.id, user.id)
                set.headers['X-Cache'] = 'BYPASS'
            } else {
                const result = await cached(CACHE_NS, `detail:${params.id}`, TTL.detail, () =>
                    getBookById(params.id)
                )
                data = result.value
                set.headers['X-Cache'] = result.hit ? 'HIT' : 'MISS'
            }

            if (!data) {
                set.status = 404
                return errorResponse('Buku tidak ditemukan', 404)
            }
            return successResponse(data)
        } catch (error: any) {
            set.status = 500
            return errorResponse(formatDbError(error), 500)
        }
    })

    // GET /books/:id/cover — menyajikan cover yang tersimpan sebagai base64
    // langsung sebagai byte gambar, sehingga JSON list tidak lagi mengangkut
    // ~4,75 MB base64 (Quest 20). Cache immutable: satu kali unduh per browser.
    .get('/:id/cover', async ({ params, set }) => {
        try {
            const [row] = await db
                .select({ cover: books.cover })
                .from(books)
                .where(eq(books.id, params.id))
                .limit(1)

            const stored = row?.cover
            if (!stored) {
                set.status = 404
                return errorResponse('Cover tidak ditemukan', 404)
            }

            // Cover berupa URL eksternal → arahkan browser ke sana
            if (!stored.startsWith('data:')) {
                set.status = 302
                set.headers['Location'] = stored
                return new Response(null, { status: 302, headers: { Location: stored } })
            }

            const match = /^data:([^;,]+);base64,(.*)$/s.exec(stored)
            if (!match) {
                set.status = 415
                return errorResponse('Format cover tidak didukung', 415)
            }

            const [, mime, payload] = match
            const bytes = Buffer.from(payload, 'base64')
            const etag = `"${createHash('sha1').update(bytes).digest('hex').slice(0, 16)}"`

            set.headers['Content-Type'] = mime
            set.headers['Cache-Control'] = 'public, max-age=31536000, immutable'
            set.headers['ETag'] = etag
            set.headers['Content-Length'] = String(bytes.length)

            return new Response(bytes, {
                headers: {
                    'Content-Type': mime,
                    'Cache-Control': 'public, max-age=31536000, immutable',
                    ETag: etag,
                    'Content-Length': String(bytes.length),
                },
            })
        } catch (error: any) {
            set.status = 500
            return errorResponse(formatDbError(error), 500)
        }
    })

    /**
     * POST /books/:id/view — pencatat kunjungan (Quest 28).
     * Response 202 langsung; penulisan DB terjadi di background job, sehingga
     * halaman detail tidak lagi menunggu UPDATE (viewCount dulu bahkan tidak
     * pernah bertambah sama sekali).
     */
    .post('/:id/view', async ({ params, set }) => {
        trackView(params.id)
        set.status = 202
        return successResponse({ queued: true }, 'Kunjungan dicatat')
    })

    // GET /books/:id/chapters/:number
    .get('/:id/chapters/:number', async ({ params, set }) => {
        try {
            const data = await getChapterByNumber(params.id, Number(params.number))
            if (!data) {
                set.status = 404
                return errorResponse('Chapter tidak ditemukan', 404)
            }
            return successResponse(data)
        } catch (error: any) {
            set.status = 500
            return errorResponse(formatDbError(error), 500)
        }
    })

    // ── PROTECTED ROUTES ──────────────────────────────────

    .group('', (app) => app
        .use(authMiddleware)

        // POST /books/:id/like
        .post('/:id/like', async ({ params, set, user }) => {
            try {
                const data = await toggleLike(user.id, params.id)
                return successResponse(data, data.liked ? 'Buku disukai' : 'Batal menyukai')
            } catch (error: any) {
                set.status = 500
                return errorResponse(formatDbError(error), 500)
            }
        })
    )

    // ── ADMIN ROUTES ──────────────────────────────────────

    .group('', (app) => app
        .use(adminOnly)

        // GET /books/admin/stats — statistik agregat buku
        .get('/admin/stats', async ({ set }) => {
            try {
                const { value, hit } = await cached(CACHE_NS, 'admin:stats', TTL.stats, () => getAdminBookStats())
                set.headers['X-Cache'] = hit ? 'HIT' : 'MISS'
                return successResponse(value)
            } catch (error: any) {
                set.status = 500
                return errorResponse(formatDbError(error), 500)
            }
        })

        // GET /books/admin/category/:category — filter buku per kategori
        .get('/admin/category/:category', async ({ params, set }) => {
            try {
                const data = await getBooksByCategory(params.category)
                return successResponse(data)
            } catch (error: any) {
                set.status = 500
                return errorResponse(formatDbError(error), 500)
            }
        })

        .post('/', async ({ body, set }) => {
            try {
                const data = await createBook(body)
                await invalidate(CACHE_NS)
                set.status = 201
                return successResponse(data, 'Buku berhasil ditambahkan')
            } catch (error: any) {
                set.status = 400
                return errorResponse(formatDbError(error), 400)
            }
        }, { body: createBookSchema })

        .put('/:id', async ({ params, body, set }) => {
            try {
                const data = await updateBook(params.id, body as NewBook)
                await invalidate(CACHE_NS)
                return successResponse(data, 'Buku berhasil diupdate')
            } catch (error: any) {
                set.status = 404
                return errorResponse(formatDbError(error), 404)
            }
        }, { body: UpdateBookSchema })

        .delete('/:id', async ({ params, set }) => {
            try {
                const data = await deleteBook(params.id)
                await invalidate(CACHE_NS)
                return successResponse(data, 'Buku berhasil dihapus')
            } catch (error: any) {
                set.status = 404
                return errorResponse(formatDbError(error), 404)
            }
        })
    )
