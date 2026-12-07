import { db } from '../../db'
import { notifications } from '../../db/schema/notifications'
import { users } from '../../db/schema/users'
import { eq, and, count } from 'drizzle-orm'
import type { NotificationDTO, Paged, ServerRow } from '../../../../shared/api-types'

//ambil notifikasi user dengan pagination
export const getUserNotificationsPaginated = async (userId: string, page: number = 1, limit: number = 5): Promise<Paged<ServerRow<NotificationDTO>>> => {
    const offset = (page - 1) * limit

    const [countResult, data] = await Promise.all([
        db.select({ total: count() }).from(notifications).where(eq(notifications.userId, userId)),
        db
            .select()
            .from(notifications)
            .where(eq(notifications.userId, userId))
            .orderBy(notifications.createdAt)
            .limit(limit)
            .offset(offset)
    ])

    const total = Number(countResult[0]?.total || 0)

    return {
        items: data,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        }
    }
}

//kirim notifikasi ke user tertentu (khusus role admin)
export const sendNotification = async (data: {
    userId: string;
    title: string;
    message: string;
}) => {
    const [notif] = await db.insert(notifications).values({
        userId: data.userId,
        title: data.title,
        message: data.message,
        isRead: false
    }).returning()
    return notif
}

/**
 * Broadcast: satu baris per user (Quest 28).
 *
 * Versi lama menyisipkan `userId: 'all'` yang melanggar FK `users.id` dan tidak
 * pernah terlihat user mana pun karena `markAsRead` memfilter `userId = user.id`.
 * Sekarang job fan-out yang mengerjakannya (idempoten per user).
 */
export const broadcastToAllUsers = async (data: { title: string; message: string }) => {
    const recipients = await db.select({ id: users.id }).from(users).where(eq(users.role, 'USER'))
    if (recipients.length === 0) return { sent: 0 }

    const rows = recipients.map((r) => ({
        userId: r.id,
        title: data.title,
        message: data.message,
        isRead: false,
    }))

    const CHUNK = 200
    for (let i = 0; i < rows.length; i += CHUNK) {
        await db.insert(notifications).values(rows.slice(i, i + CHUNK))
    }
    return { sent: rows.length }
}

// Tandai notifikasi sudah dibaca
export const markAsRead = async (userId: string, notifId: string) => {
    const [notif] = await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, notifId), eq(notifications.userId, userId)))
        .returning()

    if (!notif) throw new Error('Notifikasi tidak ditemukan')
    return notif
}

// Tandai semua notifikasi sudah dibaca
export const markAllAsRead = async (userId: string) => {
    const updated = await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, userId))
        .returning()

    return updated
}

