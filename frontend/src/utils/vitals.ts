import { onCLS, onFCP, onINP, onLCP, onTTFB, type Metric } from 'web-vitals'

/**
 * RUM — kirim Web Vitals pengguna nyata (Quest 32).
 *
 * Lighthouse mengukur lab; ini mengukur lapangan. `sendBeacon` dipakai supaya
 * pengiriman tidak menahan unload dan tidak ikut gagal kalau halaman ditutup.
 * Kalau endpoint tidak tersedia, kegagalan diabaikan sepenuhnya.
 */
const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:7860').replace(/\/+$/, '')

function report(metric: Metric) {
  const payload = JSON.stringify({
    name: metric.name,
    value: metric.value,
    id: metric.id,
    path: window.location.pathname,
  })

  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' })
      const ok = navigator.sendBeacon(`${API_URL}/metrics`, blob)
      if (ok) return
    }
    void fetch(`${API_URL}/metrics`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {})
  } catch {
    /* metrik tidak boleh pernah merusak aplikasi */
  }
}

/** Pasang listener satu kali saat aplikasi start. */
export function initVitals() {
  try {
    onCLS(report)
    onFCP(report)
    onINP(report)
    onLCP(report)
    onTTFB(report)
  } catch (err) {
    console.warn('Web Vitals tidak aktif', err)
  }
}