/**
 * Skeleton loading (Quest 14).
 *
 * Aturan: skeleton harus menempati ukuran yang sama dengan konten aslinya
 * supaya tidak ada layout shift saat data datang, dan muncul instan.
 * Variant yang tersedia mengikuti bentuk halaman yang dipakainya.
 */
import './Skeleton.css'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

/** Grid kartu buku — dipakai Home, Search, Library. */
export function BookGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className="book-grid" aria-hidden="true" aria-busy="true">
      {range(count).map((i) => (
        <div className="book-card skel-card" key={i}>
          <div className="skel skel-cover" />
          <div className="skel skel-line" style={{ width: '78%' }} />
          <div className="skel skel-line skel-sm" style={{ width: '48%' }} />
        </div>
      ))}
    </div>
  )
}

/** Daftar notifikasi. */
export function ListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="skel-list" aria-hidden="true" aria-busy="true">
      {range(count).map((i) => (
        <div className="notif-card skel-row" key={i}>
          <div className="skel skel-circle" />
          <div className="skel-row-body">
            <div className="skel skel-line" style={{ width: '35%' }} />
            <div className="skel skel-line skel-sm" style={{ width: '72%' }} />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Tabel admin (user, buku, chapter, riwayat notifikasi). */
export function TableSkeleton({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="skel-table" aria-hidden="true" aria-busy="true">
      {range(rows).map((r) => (
        <div className="skel-table-row" key={r}>
          {range(cols).map((c) => (
            <div className="skel skel-line" key={c} style={{ width: c === 0 ? '80%' : '55%' }} />
          ))}
        </div>
      ))}
    </div>
  )
}

/** Halaman detail buku: cover + judul + tombol + daftar chapter. */
export function BookDetailSkeleton() {
  return (
    <div className="skel-detail" aria-hidden="true" aria-busy="true">
      <div className="skel-detail-top">
        <div className="skel skel-detail-cover" />
        <div className="skel-detail-info">
          <div className="skel skel-line skel-sm" style={{ width: '90px' }} />
          <div className="skel skel-line skel-title" style={{ width: '62%' }} />
          <div className="skel skel-line skel-sm" style={{ width: '38%' }} />
          <div className="skel skel-line" style={{ width: '88%' }} />
          <div className="skel skel-line" style={{ width: '80%' }} />
          <div className="skel-detail-actions">
            <div className="skel skel-btn" />
            <div className="skel skel-btn" />
          </div>
        </div>
      </div>
      <div className="skel-chapters">
        {range(8).map((i) => (
          <div className="skel skel-line" key={i} style={{ width: `${92 - (i % 4) * 7}%` }} />
        ))}
      </div>
    </div>
  )
}

/** Isi chapter: baris paragraf. */
export function ChapterSkeleton({ lines = 14 }: { lines?: number }) {
  return (
    <div className="skel-chapter" aria-hidden="true" aria-busy="true">
      <div className="skel skel-line skel-title" style={{ width: '45%' }} />
      {range(lines).map((i) => (
        <div className="skel skel-line" key={i} style={{ width: `${100 - (i % 5) * 9}%` }} />
      ))}
    </div>
  )
}

/** Kartu statistik admin. */
export function StatCardsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="admin-stats-grid" aria-hidden="true" aria-busy="true">
      {range(count).map((i) => (
        <div className="admin-stat-card skel-stat" key={i}>
          <div className="skel skel-square" />
          <div className="skel skel-line skel-title" style={{ width: '58%' }} />
          <div className="skel skel-line skel-sm" style={{ width: '78%' }} />
        </div>
      ))}
    </div>
  )
}