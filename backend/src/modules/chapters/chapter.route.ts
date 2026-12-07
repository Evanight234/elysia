import { Elysia, t } from 'elysia'
import { authMiddleware } from '../../middleware/auth.middleware'
import { adminOnly } from '../../middleware/role.middleware'
import { db } from '../../db'
import { chapters } from '../../db/schema'
import { count, eq, sql } from 'drizzle-orm'
import type { Paged, ServerAdminChapterRow } from '../../../../shared/api-types'
import { invalidate } from '../../utils/cache'

// Chapter baru/hapus mengubah daftar chapter di detail buku → cache katalog basi
const invalidateCatalog = () => invalidate('books')
import { successResponse, errorResponse, formatDbError } from '../../utils/response'

export const chapterRoute = new Elysia({ prefix: '/chapters' })

    // GET /chapters → daftar chapter untuk tabel admin.
    // `content` dipangkas jadi `excerpt` (120 char) dan hasilnya dipaginasi:
    // sebelumnya endpoint ini mengirim seluruh isi semua novel (Quest 05/06).
    .use(authMiddleware)
    .get('/', async ({ query, set }): Promise<any> => {
        try {
            const page = Math.max(Number(query.page) || 1, 1)
            const limit = Math.min(Math.max(Number(query.limit) || 100, 1), 200)

            const [countResult, items] = await Promise.all([
                db.select({ total: count() }).from(chapters),
                db
                    .select({
                        id: chapters.id,
                        bookId: chapters.bookId,
                        number: chapters.number,
                        title: chapters.title,
                        excerpt: sql<string>`coalesce(left(${chapters.content}, 120), '')`,
                        createdAt: chapters.createdAt,
                    })
                    .from(chapters)
                    .orderBy(chapters.bookId, chapters.number)
                    .limit(limit)
                    .offset((page - 1) * limit),
            ])

            const total = Number(countResult[0]?.total || 0)
            const data: Paged<ServerAdminChapterRow> = {
                items,
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            }
            return successResponse(data)
        } catch (err: any) {
            set.status = 500
            return errorResponse(formatDbError(err), 500)
        }
    })

    // GET /chapters/:id → chapter by id
    .get('/:id', async ({ params, set }) => {
        try {
            const [ch] = await db
                .select()
                .from(chapters)
                .where(eq(chapters.id, params.id))
                .limit(1)
            if (!ch) { set.status = 404; return errorResponse('Chapter tidak ditemukan', 404) }
            return successResponse(ch)
        } catch (err: any) {
            set.status = 500
            return errorResponse(formatDbError(err), 500)
        }
    })

    // POST /chapters → tambah chapter (admin only)
    .use(adminOnly)
    .post(
        '/',
        async ({ body, set }) => {
            try {
                const [ch] = await db
                    .insert(chapters)
                    .values({
                        id: body.id,       // "ch-2-3"
                        bookId: body.bookId,   // "book-2"
                        number: body.number,
                        title: body.title,
                        content: body.content,
                    })
                    .returning()
                await invalidateCatalog()
                set.status = 201
                return successResponse(ch, 'Chapter berhasil ditambahkan')
            } catch (err: any) {
                set.status = 400
                return errorResponse(formatDbError(err), 400)
            }
        },
        {
            body: t.Object({
                id: t.String(),
                bookId: t.String(),
                number: t.Number(),
                title: t.String({ minLength: 1 }),
                content: t.String({ minLength: 1 }),
            })
        }
    )

    // DELETE /chapters/:id → hapus chapter (admin only)
    .delete('/:id', async ({ params, set }) => {
        try {
            const [deleted] = await db
                .delete(chapters)
                .where(eq(chapters.id, params.id))
                .returning()
            if (!deleted) { set.status = 404; return errorResponse('Chapter tidak ditemukan', 404) }
            await invalidateCatalog()
            return successResponse(deleted, 'Chapter berhasil dihapus')
        } catch (err: any) {
            set.status = 500
            return errorResponse(formatDbError(err), 500)
        }
    })
