import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initialLocaleReady } from './i18n/index.ts'
import { ToastProvider } from './context/ToastContext'
import { initVitals } from './utils/vitals'

// Bahasa non-`en` dimuat dulu supaya layar pertama tidak menampilkan teks
// fallback (locale tidak lagi ikut bundle awal — Quest 19).
initialLocaleReady.finally(() => {
  // RUM: kirim Web Vitals pengguna nyata (Quest 32)
  initVitals()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StrictMode>,
  )
})