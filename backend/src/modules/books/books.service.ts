import { db } from "../../db";
import { books, library } from "../../db/schema";
import { eq, ilike, or, and, count, sum, sql } from "drizzle-orm";
import type { NewBook } from '../../db/schema'

import { chapters } from "../../db/schema/chapter";

import { checkIsLiked } from './likes.service'
import type { AdminBookStats, ServerBookDetail, ServerBookPage } from '../../../../shared/api-types'
export { toggleLike } from './likes.service'

export const getAllBooks = async () => {
    return await db.select().from(books).orderBy(books.createdAt)
}

export const getBooksPaginated = async (page: number = 1, limit: number = 10): Promise<ServerBookPage> => {
    const offset = (page - 1) * limit

    // Execute count and paginated select concurrently in parallel
    const [countResult, data] = await Promise.all([
        db.select({ total: count() }).from(books),
        db.select()
            .from(books)
            .orderBy(books.createdAt)
            .limit(limit)
            .offset(offset)
    ])

    const total = Number(countResult[0]?.total || 0)

    return {
        books: data,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        }
    }
}

export const getBookById = async (id: string, userId?: string): Promise<ServerBookDetail | null> => {
    const [book] = await db.select().from(books).where(eq(books.id, id))
    if (!book) return null

    const [bookChapters, isLiked, progressRows] = await Promise.all([
        db.select().from(chapters).where(eq(chapters.bookId, id)).orderBy(chapters.number),
        userId ? checkIsLiked(userId, id) : Promise.resolve(false),
        userId
            ? db
                .select({ last: library.lastChapterRead })
                .from(library)
                .where(and(eq(library.userId, userId), eq(library.bookId, id)))
                .limit(1)
            : Promise.resolve([] as { last: number | null }[]),
    ])

    // library.lastChapterRead is the single source of truth for reading progress
    const rawLast = progressRows[0]?.last
    const lastChapterRead = rawLast == null ? null : Number(rawLast)

    return {
        ...book,
        chapters: bookChapters.map((ch) => ({
            ...ch,
            isRead: lastChapterRead !== null && ch.number <= lastChapterRead,
        })),
        isLiked,
        lastChapterRead,
    }
}

export const searchBooks = async (query: string) => {
    return await db
        .select()
        .from(books)
        .where(
            or(
                ilike(books.title, `%${query}%`),
                ilike(books.author, `%${query}%`),
                ilike(books.category, `%${query}%`)
            )
        )
}

export const searchBooksPaginated = async (query: string, page: number = 1, limit: number = 10): Promise<ServerBookPage> => {
    const offset = (page - 1) * limit
    const queryPattern = `%${query}%`

    // Optimize where clause: if search query is a specific category name, search only category to save CPU
    const categoriesList = ["Action", "Adventure", "Fantasy", "Mystery", "Romance", "School", "Guide", "Fiction", "Biography", "History", "Technology", "Sci-fi", "Isekai", "Horror", "Thriller", "Slice of Life", "Drama", "Adult", "Supernatural", "Yuri", "Yaoi", "Martial Arts", "shota", "Loli", "kultivation", "Trasmigration", "Magic", "Reincarnation", "Harem", "Historical"]
    const isCategorySearch = categoriesList.some(cat => cat.toLowerCase() === query.toLowerCase())

    const whereClause = isCategorySearch
        ? ilike(books.category, queryPattern)
        : or(
            ilike(books.title, queryPattern),
            ilike(books.author, queryPattern),
            ilike(books.category, queryPattern)
        )

    // Execute count and search select in parallel concurrently
    const [countResult, data] = await Promise.all([
        db.select({ total: count() }).from(books).where(whereClause),
        db.select()
            .from(books)
            .where(whereClause)
            .orderBy(books.createdAt)
            .limit(limit)
            .offset(offset)
    ])

    const total = Number(countResult[0]?.total || 0)

    return {
        books: data,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        }
    }
}
// tambah buku baru admin only — ID sequential: book-1, book-2, dst
export const createBook = async (data: Omit<NewBook, 'id'>) => {
    // Ambil semua ID yang formatnya book-N untuk cari nomor terbesar
    const allBooks = await db.select({ id: books.id }).from(books)
    const maxNum = allBooks.reduce((max, b) => {
        const match = b.id.match(/^book-(\d+)$/)
        if (match) {
            const num = parseInt(match[1], 10)
            return num > max ? num : max
        }
        return max
    }, 0)

    const newId = `book-${maxNum + 1}`
    const [book] = await db.insert(books).values({ ...data, id: newId }).returning()
    return book
}

// update buku by id admin only
export const updateBook = async (id: string, data: NewBook) => {
    const [book] = await db.update(books).set(data).where(eq(books.id, id)).returning()


    if (!book) {
        throw new Error('Book not found')
    }
    return book
}

//hapus buku admin only
export const deleteBook = async (id: string) => {
    const [book] = await db.delete(books).where(eq(books.id, id)).returning()

    if (!book) {
        throw new Error('Book not found')
    }
    return book
}

export const getChapterByNumber = async (bookId: string, chapterNum: number) => {
    const [chapterData] = await db
        .select()
        .from(chapters)
        .where(and(eq(chapters.bookId, bookId), eq(chapters.number, chapterNum)))

    if (!chapterData) return null

    // Split content into paragraphs for the frontend
    const paragraphs = chapterData.content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== '')
        .map((text, index) => ({ id: index + 1, text }))

    return { ...chapterData, paragraphs }
}

// ── ADMIN ONLY ────────────────────────────────────────────────────────────

// Statistik agregat buku untuk dashboard admin
export const getAdminBookStats = async (): Promise<AdminBookStats> => {
    const [stats] = await db
        .select({
            totalBooks: count(books.id),
            totalViews: sum(books.viewCount),
            totalLikes: sum(books.likeCount),
        })
        .from(books)

    const categoryRows = await db
        .select({
            category: books.category,
            count: count(books.id),
        })
        .from(books)
        .groupBy(books.category)
        .orderBy(sql`count(${books.id}) desc`)

    return {
        totalBooks: Number(stats?.totalBooks ?? 0),
        totalViews: Number(stats?.totalViews ?? 0),
        totalLikes: Number(stats?.totalLikes ?? 0),
        byCategory: categoryRows,
    }
}

// Filter buku berdasarkan kategori (admin)
export const getBooksByCategory = async (category: string) => {
    return await db
        .select()
        .from(books)
        .where(ilike(books.category, category))
        .orderBy(books.createdAt)
}
