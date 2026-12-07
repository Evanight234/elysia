/**
 * Helper gambar (Quest 20–22).
 *
 * - Untuk URL Cloudinary: menyisipkan `f_auto,q_auto` (CDN memilih AVIF/WebP
 *   sesuai `Accept` browser) plus lebar/crop sesuai tempat tampil.
 * - Untuk cover lokal (`/books/:id/cover`): URL dibiarkan, karena byte-nya
 *   sudah dilayani endpoint sendiri dengan cache immutable.
 */

const CLOUDINARY_RE = /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload)\/(.+)$/

export function isCloudinary(src: string | null | undefined): boolean {
  return !!src && CLOUDINARY_RE.test(src)
}

interface ImageOptions {
  /** Lebar target dalam px (dipakai untuk `w_`). */
  w?: number
  /** Tinggi target dalam px. */
  h?: number
  /** Crop mode Cloudinary, mis. 'fill' untuk kartu seragam. */
  crop?: 'fill' | 'fit' | 'limit'
}

export function imageUrl(src: string | null | undefined, opts: ImageOptions = {}): string | null {
  if (!src) return null
  const match = CLOUDINARY_RE.exec(src)
  if (!match) return src

  const [, base, rest] = match
  const parts = ['f_auto', 'q_auto']
  if (opts.w) parts.push(`w_${Math.round(opts.w)}`)
  if (opts.h) parts.push(`h_${Math.round(opts.h)}`)
  if (opts.crop) parts.push(`c_${opts.crop}`)
  return `${base}/${parts.join(',')}/${rest}`
}

/** srcset berbasis lebar; `undefined` untuk gambar non-Cloudinary. */
export function imageSrcSet(src: string | null | undefined, widths: number[], opts: ImageOptions = {}): string | undefined {
  if (!src || !isCloudinary(src)) return undefined
  return widths
    .map((w) => `${imageUrl(src, { ...opts, w })} ${w}w`)
    .join(', ')
}

/** Sizes default untuk kartu buku di grid (2 kolom di ponsel, 4–6 di desktop). */
export const BOOK_COVER_SIZES = '(max-width: 480px) 45vw, (max-width: 900px) 22vw, 200px'

/** Dimensi intrinsik kartu cover (2:3) supaya CLS 0. */
export const BOOK_COVER_WIDTH = 200
export const BOOK_COVER_HEIGHT = 300