import { Elysia } from 'elysia'
import { adminOnly } from '../../middleware/role.middleware'
import { db } from '../../db'
import { users, notifications } from '../../db/schema'
import { and, count, desc, eq, ilike, or } from 'drizzle-orm'
import { successResponse, errorResponse, formatDbError } from '../../utils/response'
import type { AdminNotificationRow, AdminUserPage, Paged, ServerRow } from '../../../../shared/api-types'

/** Batas halaman untuk semua list admin (Quest 08). */
const pageParams = (query: Record<string, unknown>) => {
    const page = Math.max(Number(query.page) || 1, 1)
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100)
    return { page, limit, offset: (page - 1) * limit }
}

export const adminRoute = new Elysia({ prefix: '/admin' })
    .use(adminOnly)

    // GET /admin/users?page&limit&q → daftar user (dipaginasi, Quest 08)
    .get('/users', async ({ query, set }) => {
        try {
            const { page, limit, offset } = pageParams(query)
            const q = String(query.q ?? '').trim()
            const where = q
                ? or(ilike(users.name, `%${q}%`), ilike(users.email, `%${q}%`), ilike(users.username, `%${q}%`))
                : undefined

            const [countResult, roleCounts, items] = await Promise.all([
                db.select({ total: count() }).from(users).where(where),
                db.select({ role: users.role, total: count() }).from(users).groupBy(users.role),
                db
                    .select({
                        id: users.id,
                        name: users.name,
                        username: users.username,
                        email: users.email,
                        role: users.role,
                        createdAt: users.createdAt,
                    })
                    .from(users)
                    .where(where)
                    .orderBy(users.createdAt)
                    .limit(limit)
                    .offset(offset),
            ])

            const total = Number(countResult[0]?.total || 0)
            const byRole = (roleCounts as { role: string; total: number }[]).reduce(
                (acc, r) => ({ ...acc, [r.role]: Number(r.total) }),
                {} as Record<string, number>
            )
            const data = {
                items,
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
                counts: {
                    user: byRole['USER'] ?? 0,
                    admin: byRole['ADMIN'] ?? 0,
                    total: (byRole['USER'] ?? 0) + (byRole['ADMIN'] ?? 0),
                },
            } satisfies AdminUserPage
            return successResponse(data)
        } catch (err: any) {
            set.status = 500
            return errorResponse(formatDbError(err), 500)
        }
    })

    // GET /admin/notifications?page&limit&status → riwayat notifikasi (dipaginasi)
    .get('/notifications', async ({ query, set }) => {
        try {
            const { page, limit, offset } = pageParams(query)
            const status = String(query.status ?? 'all')
            const where =
                status === 'read' ? eq(notifications.isRead, true)
                : status === 'unread' ? eq(notifications.isRead, false)
                : undefined

            const [countResult, items] = await Promise.all([
                db.select({ total: count() }).from(notifications).where(where),
                db
                    .select({
                        id: notifications.id,
                        userId: notifications.userId,
                        title: notifications.title,
                        message: notifications.message,
                        isRead: notifications.isRead,
                        createdAt: notifications.createdAt,
                        user: {
                            name: users.name,
                            username: users.username,
                            email: users.email,
                        }
                    })
                    .from(notifications)
                    .leftJoin(users, eq(notifications.userId, users.id))
                    .where(where)
                    .orderBy(desc(notifications.createdAt))
                    .limit(limit)
                    .offset(offset),
            ])

            const total = Number(countResult[0]?.total || 0)
            const data: Paged<ServerRow<AdminNotificationRow>> = {
                items,
                pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
            }
            return successResponse(data)
        } catch (err: any) {
            set.status = 500
            return errorResponse(formatDbError(err), 500)
        }
    })

    // DELETE /admin/users/:id → hapus user dari DB
    .delete('/users/:id', async ({ params, set }) => {
        try {
            const [deleted] = await db
                .delete(users)
                .where(eq(users.id, params.id))
                .returning()
            if (!deleted) {
                set.status = 404
                return errorResponse('User tidak ditemukan', 404)
            }
            return successResponse(deleted, 'User berhasil dihapus')
        } catch (err: any) {
            set.status = 500
            return errorResponse(formatDbError(err), 500)
        }
    })
