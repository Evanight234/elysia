/**
 * Titik re-export tipe frontend.
 *
 * Bentuk data asli didefinisikan SEKALI di `shared/api-types.ts` (dipakai juga
 * oleh backend). File ini hanya memberi nama yang enak dipakai di UI.
 * Jangan menambah `interface` baru di sini — kalau perlu tipe baru, tambahkan
 * ke kontrak bersama supaya FE dan BE tidak drift lagi (Quest 04).
 */
export type {
  // amplop & paginasi
  ApiResponse,
  ApiError,
  Pagination,
  Paged,
  BookPage,
  // auth & user
  Role,
  UserDTO as User,
  AuthResult,
  AdminUserRow,
  // buku & chapter
  BookSummary as Book,
  BookDetail,
  ChapterSummary as Chapter,
  ChapterDetail,
  ChapterRecord,
  Paragraph,
  // library
  LibraryStatus,
  LibraryBook,
  LibraryItem,
  // notifikasi
  NotificationDTO as Notification,
  AdminNotificationRow,
  // statistik
  AdminBookStats,
  AdminDashboardStats,
  RecommendationDTO,
  LikeResult,
} from '@shared/api-types'
