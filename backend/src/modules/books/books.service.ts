import { db } from "../../db";
import { books, library } from "../../db/schema";
import { eq, ilike, or, and, count, sum, sql } from "drizzle-orm";
import type { NewBook } from '../../db/schema'

import { chapters } from "../../db/schema/chapter";

import { Likes as likes } from '../../db/schema'
import { checkIsLiked } from './likes.service'
import type { AdminBookStats, BookSummary, ServerBookDetail, ServerBookPage, ServerRow } from '../../../../shared/api-types'
export { toggleLike } from './likes.service'

/**
 * Kolom yang benar-benar dipakai kartu/list buku. `content` chapter dan
 * `fileUrl` sengaja tidak diambil — keduanya tidak dipakai UI list dan
 * membuat payload membengkak (Quest 05).
 */
/**
 * Cover base64 (7 buku, total ~4,75 MB) tidak boleh ikut di JSON list.
 * Untuk nilai `data:` kita kembalikan URL endpoint yang menyajikan byte-nya
 * dengan cache immutable (Quest 20). URL http dibiarkan apa adanya (Q20 akan
 * menambahkan transformasi f_auto/q_auto di sisi frontend).
 */
export const resolveCover = (id: string, cover: string | null): string | null => {
    if (!cover) return null
    return cover.startsWith('data:') ? `/books/${id}/cover` : cover
}

const bookListColumns = {
    id: books.id,
    title: books.title,
    author: books.author,
    description: books.description,
    cover: books.cover,
    category: books.category,
    viewCount: books.viewCount,
    likeCount: books.likeCount,
    createdAt: books.createdAt,
}

export const getAllBooks = async (limit: number = 100): Promise<ServerRow<BookSummary>[]> => {
    const capped = Math.min(Math.max(limit, 1), 200)
    const rows = await db.select(bookListColumns).from(books).orderBy(books.createdAt).limit(capped)
    return rows.map((b) => ({ ...b, cover: resolveCover(b.id, b.cover) }))
}

export const getBooksPaginated = async (page: number = 1, limit: number = 10): Promise<ServerBookPage> => {
    const offset = (page - 1) * limit

    // Execute count and paginated select concurrently in parallel
    const [countResult, data] = await Promise.all([
        db.select({ total: count() }).from(books),
        db.select(bookListColumns)
            .from(books)
            .orderBy(books.createdAt)
            .limit(limit)
            .offset(offset)
    ])

    const total = Number(countResult[0]?.total || 0)

    return {
        items: data.map((b) => ({ ...b, cover: resolveCover(b.id, b.cover) })),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        }
    }
}

export const getBookById = async (id: string, userId?: string): Promise<ServerBookDetail | null> => {
    // Satu round-trip untuk 4 query (Quest 13). Sebelumnya: 1 request untuk
    // buku lalu 3 request paralel — di neon-http setiap query adalah HTTPS
    // call terpisah, jadi batching memangkas satu kali pulang-pergi penuh.
    const likeFilter = userId ? and(eq(likes.userId, userId), eq(likes.bookId, id)) : sql`false`
    const progressFilter = userId ? and(eq(library.userId, userId), eq(library.bookId, id)) : sql`false`

    const [bookRows, chapterRows, likeRows, progressRows] = await db.batch([
        db.select(bookListColumns).from(books).where(eq(books.id, id)).limit(1),
        // Daftar chapter untuk reader: tanpa `content` (content hanya lewat
        // GET /books/:id/chapters/:number)
        db
            .select({
                id: chapters.id,
                bookId: chapters.bookId,
                number: chapters.number,
                title: chapters.title,
                createdAt: chapters.createdAt,
            })
            .from(chapters)
            .where(eq(chapters.bookId, id))
            .orderBy(chapters.number),
        db.select({ id: likes.id }).from(likes).where(likeFilter).limit(1),
        db.select({ last: library.lastChapterRead }).from(library).where(progressFilter).limit(1),
    ]) as [any[], any[], any[], any[]]

    const book = bookRows[0]
    if (!book) return null

    const bookChapters = chapterRows
    const isLiked = likeRows.length > 0

    // library.lastChapterRead is the single source of truth for reading progress
    const rawLast = progressRows[0]?.last
    const lastChapterRead = rawLast == null ? null : Number(rawLast)

    return {
        ...book,
        cover: resolveCover(book.id, book.cover),
        chapters: bookChapters.map((ch) => ({
            ...ch,
            isRead: lastChapterRead !== null && ch.number <= lastChapterRead,
        })),
        isLiked,
        lastChapterRead,
    }
}

export const searchBooks = async (query: string) => {
    const rows = await db
        .select(bookListColumns)
        .from(books)
        .where(
            or(
                ilike(books.title, `%${query}%`),
                ilike(books.author, `%${query}%`),
                ilike(books.category, `%${query}%`)
            )
        )
        .limit(100)
    return rows.map((b) => ({ ...b, cover: resolveCover(b.id, b.cover) }))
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
        db.select(bookListColumns)
            .from(books)
            .where(whereClause)
            .orderBy(books.createdAt)
            .limit(limit)
            .offset(offset)
    ])

    const total = Number(countResult[0]?.total || 0)

    return {
        items: data.map((b) => ({ ...b, cover: resolveCover(b.id, b.cover) })),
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
    // ID dari Postgres sequence: satu round-trip, tanpa scan seluruh tabel,
    // dan tidak balapan kalau dua admin menyimpan bersamaan (Quest 06).
    const result: any = await db.execute(sql`select nextval('books_id_seq')::int as next_id`)
    const nextId = Number(result.rows?.[0]?.next_id ?? result[0]?.next_id)
    if (!Number.isFinite(nextId)) throw new Error('Gagal membuat ID buku')

    const [book] = await db.insert(books).values({ ...data, id: `book-${nextId}` }).returning()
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
        .limit(1)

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
        .select(bookListColumns)
        .from(books)
        .where(ilike(books.category, category))
        .orderBy(books.createdAt)
        .limit(200)
        .then((rows) => rows.map((b) => ({ ...b, cover: resolveCover(b.id, b.cover) })))
}
