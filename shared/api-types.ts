/**
 * Kontrak API ElysiaApp — SATU sumber untuk frontend & backend.
 *
 * Aturan: setiap bentuk response/request yang dikirim API harus didefinisikan di
 * sini, lalu di-import oleh kedua sisi (`frontend` via alias `@shared/*`,
 * `backend` via path relatif). Jangan mendeklarasikan ulang `interface Book`
 * di dalam halaman — itulah sumber drift tipe (Quest 04).
 */

// ── Dasar ────────────────────────────────────────────────────────────────
export type Role = 'USER' | 'ADMIN'
export type LibraryStatus = 'SAVED' | 'FAVORITE' | 'READING'

/** Amplop response standar backend. */
export interface ApiResponse<T> {
  success: true
  message: string
  data: T
}

export interface ApiError {
  success: false
  message: string
  code: number
}

export interface Pagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

/**
 * Bentuk tunggal untuk SEMUA list endpoint (Quest 08).
 * Sebelumnya katalog memakai `books`, endpoint lain memakai `items`.
 */
export interface Paged<T> {
  items: T[]
  pagination: Pagination
}

/** @deprecated gunakan `Paged<BookSummary>`; dipertahankan agar import lama tidak pecah. */
export type BookPage = Paged<BookSummary>

// ── Auth & user ──────────────────────────────────────────────────────────
export interface UserDTO {
  id: string
  name: string
  username: string
  email: string
  avatar: string | null
  role: Role
  createdAt: string
}

export interface AuthResult {
  token: string
  user: UserDTO
}

/** `GET /admin/users` — dipaginasi + jumlah per role (stat card tidak boleh ikut terpotong halaman). */
export type AdminUserPage = Paged<ServerRow<AdminUserRow>> & {
  counts: { user: number; admin: number; total: number }
}

/** Baris user di panel admin (kolom yang benar-benar dipilih route /admin/users). */
export interface AdminUserRow {
  id: string
  name: string
  username?: string
  email: string
  role: Role
  createdAt: string
}

// ── Buku & chapter ───────────────────────────────────────────────────────
/** Ringkasan buku untuk kartu/list (tanpa `content` chapter). */
export interface BookSummary {
  id: string
  title: string
  author: string
  description: string | null
  cover: string | null
  category: string
  viewCount: number
  likeCount: number
  createdAt: string
}

/** Hasil `GET /books/:id` untuk user yang login. */
export interface BookDetail extends BookSummary {
  fileUrl?: string | null
  chapters: ChapterSummary[]
  isLiked: boolean
  /** Sumber tunggal progress baca: `library.lastChapterRead`. */
  lastChapterRead: number | null
}

export interface ChapterSummary {
  id: string
  bookId: string
  number: number
  title: string
  createdAt?: string
  /** Diturunkan backend dari `number <= lastChapterRead`. */
  isRead?: boolean
}

export interface Paragraph {
  id: number
  text: string
}

/** Hasil `GET /books/:id/chapters/:number` — satu-satunya pengangkut `content`. */
export interface ChapterDetail extends ChapterSummary {
  content: string
  paragraphs: Paragraph[]
}

/** Baris tabel chapter di panel admin (`GET /chapters`). */
export interface ChapterRecord extends ChapterSummary {
  content: string
  createdAt: string
}

/**
 * Baris daftar chapter admin: isi chapter dipangkas backend jadi `excerpt`
 * supaya tabel tidak mengangkut seluruh novel (Quest 05).
 */
export interface AdminChapterRow {
  id: string
  bookId: string
  number: number
  title: string
  excerpt: string
  createdAt: string
}

export type ServerAdminChapterRow = Omit<AdminChapterRow, 'createdAt'> & { createdAt: Date }

// ── Library ──────────────────────────────────────────────────────────────
export interface LibraryBook {
  id: string
  title: string
  author: string
  cover: string | null
  category: string
  description: string | null
}

export interface LibraryItem {
  id: string
  status: LibraryStatus
  lastChapterRead: number | null
  addedAt: string
  book: LibraryBook
}

// ── Notifikasi ───────────────────────────────────────────────────────────
export interface NotificationDTO {
  id: string
  userId: string
  title: string
  message: string
  isRead: boolean
  createdAt: string
}

export interface NotificationUserRef {
  name: string
  username: string
  email: string
}

/** Riwayat notifikasi di panel admin (join ke pengirim/penerima). */
export interface AdminNotificationRow extends NotificationDTO {
  user?: NotificationUserRef | null
}

// ── Statistik & recommendation ───────────────────────────────────────────
export interface AdminBookStats {
  totalBooks: number
  totalViews: number
  totalLikes: number
  byCategory: { category: string; count: number }[]
}

export interface AdminDashboardStats {
  totalUsers: number
  totalBooks: number
  totalNotifs: number
  totalRecs: number
}

export interface RecommendationDTO {
  id: string
  bookId: string
  note: string | null
  createdAt: string
}

export interface LikeResult {
  liked: boolean
  likeCount?: number
}

// ── Bentuk server-side (sebelum JSON.stringify) ──────────────────────────
// Postgres `timestamp` keluar dari Drizzle sebagai `Date`, baru jadi string
// setelah di-serialize. Tipe di bawah membuat backend tetap type-checked
// terhadap kontrak yang sama tanpa memaksa konversi manual di setiap service.
export type ServerRow<T> = Omit<T, 'createdAt'> & { createdAt: Date }
export type ServerBookPage = Paged<ServerRow<BookSummary>>
export type ServerChapterRow = Omit<ChapterRecord, 'createdAt'> & { createdAt: Date }
/** Chapter tanpa `content` — dipakai daftar chapter di halaman detail buku. */
export type ServerChapterSummary = Omit<ChapterSummary, 'createdAt'> & { createdAt: Date }
export type ServerBookDetail = Omit<BookDetail, 'createdAt' | 'chapters' | 'fileUrl'> & {
  createdAt: Date
  chapters: ServerChapterSummary[]
}
export type ServerLibraryItem = Omit<LibraryItem, 'addedAt'> & { addedAt: Date }