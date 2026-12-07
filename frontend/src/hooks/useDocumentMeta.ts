import { useEffect } from 'react'

/**
 * Meta dokumen per halaman (Quest 27 — tahap A).
 *
 * SPA tidak punya SSR, jadi `<title>`/OG tags awalnya sama untuk semua route.
 * Hook ini mengisi judul, deskripsi, OG/Twitter card, dan canonical saat halaman
 * dibuka, sehingga crawler yang mengeksekusi JS (Google) dan saat share link
 * mendapat metadata yang benar.
 *
 * Tahap B (edge function yang menyuntikkan meta untuk bot tanpa JS) dan tahap C
 * (SSR penuh) masih terbuka — lihat docs/ARCHITECTURE.md.
 */
export interface DocumentMeta {
  title?: string
  description?: string
  image?: string | null
  type?: 'website' | 'article' | 'book'
  url?: string
  noindex?: boolean
}

const APP_NAME = 'ElysiaApp'
const DEFAULT_DESCRIPTION = 'ElysiaApp — baca web novel dan manga dengan pengalaman membaca yang imersif.'

function upsertMeta(attr: 'name' | 'property', key: string, content: string | null | undefined) {
  if (!content) return
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

function upsertCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!el) {
    el = document.createElement('link')
    el.rel = 'canonical'
    document.head.appendChild(el)
  }
  el.href = href
}

export function useDocumentMeta(meta: DocumentMeta) {
  const { title, description, image, type = 'website', url, noindex } = meta

  useEffect(() => {
    const fullTitle = title ? `${title} — ${APP_NAME}` : `${APP_NAME} — ElysiaRealm`
    const desc = description || DEFAULT_DESCRIPTION
    const canonical = url || `${window.location.origin}${window.location.pathname}`

    document.title = fullTitle
    upsertMeta('name', 'description', desc.slice(0, 200))
    upsertMeta('property', 'og:title', fullTitle)
    upsertMeta('property', 'og:description', desc.slice(0, 200))
    upsertMeta('property', 'og:type', type)
    upsertMeta('property', 'og:url', canonical)
    upsertMeta('property', 'og:site_name', APP_NAME)
    upsertMeta('name', 'twitter:card', 'summary_large_image')
    upsertMeta('name', 'twitter:title', fullTitle)
    upsertMeta('name', 'twitter:description', desc.slice(0, 200))
    upsertMeta('name', 'robots', noindex ? 'noindex,nofollow' : 'index,follow')
    if (image) {
      // OG butuh URL absolut; cover bisa berupa path relatif (/books/:id/cover)
      const absolute = image.startsWith('/') ? `${window.location.origin}${image}` : image
      upsertMeta('property', 'og:image', absolute)
      upsertMeta('name', 'twitter:image', absolute)
    }
    upsertCanonical(canonical)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, description, image, type, url, noindex])
}