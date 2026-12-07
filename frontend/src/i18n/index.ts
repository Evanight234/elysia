import i18next from "i18next"
import { initReactI18next } from "react-i18next"
import en from "./locales/en.json"

/**
 * Locale dimuat ON-DEMAND (Quest 19).
 *
 * Dulu 31 file JSON di-import statis sehingga semuanya ikut bundle awal.
 * Sekarang hanya `en` yang eager (fallback), sisanya di-`import()` saat bahasa
 * benar-benar dipakai.
 */
const loaders: Record<string, () => Promise<{ default: Record<string, unknown> }>> = {
  en: () => import("./locales/en.json"),
  id: () => import("./locales/id.json"),
  ja: () => import("./locales/ja.json"),
  cn: () => import("./locales/cn.json"),
  ru: () => import("./locales/ru.json"),
  jv: () => import("./locales/jv.json"),
  es: () => import("./locales/es.json"),
  de: () => import("./locales/de.json"),
  ko: () => import("./locales/ko.json"),
  sv: () => import("./locales/sv.json"),
  hi: () => import("./locales/hi.json"),
  ar: () => import("./locales/ar.json"),
  fr: () => import("./locales/fr.json"),
  pt: () => import("./locales/pt.json"),
  tl: () => import("./locales/tl.json"),
  ms: () => import("./locales/ms.json"),
  uk: () => import("./locales/uk.json"),
  pl: () => import("./locales/pl.json"),
  nl: () => import("./locales/nl.json"),
  it: () => import("./locales/it.json"),
  vi: () => import("./locales/vi.json"),
  th: () => import("./locales/th.json"),
  cs: () => import("./locales/cs.json"),
  bg: () => import("./locales/bg.json"),
  hr: () => import("./locales/hr.json"),
  fi: () => import("./locales/fi.json"),
  cy: () => import("./locales/cy.json"),
  ro: () => import("./locales/ro.json"),
  wd: () => import("./locales/wd.json"),
  ga: () => import("./locales/ga.json"),
  da: () => import("./locales/da.json"),
  no: () => import("./locales/no.json"),
}

export const SUPPORTED_LOCALES = Object.keys(loaders)

/** Muat resource satu bahasa kalau belum ada. Aman dipanggil berkali-kali. */
export async function ensureLocale(lng: string): Promise<void> {
  const code = loaders[lng] ? lng : "en"
  if (i18next.hasResourceBundle(code, "translation")) return
  try {
    const mod = await loaders[code]()
    i18next.addResourceBundle(code, "translation", mod.default, true, true)
  } catch (err) {
    console.warn(`Gagal memuat locale "${code}"`, err)
  }
}

// savedLang dipersist di localStorage supaya pilihan bahasa bertahan setelah refresh
const savedLang =
  (typeof localStorage !== "undefined" && localStorage.getItem("elysiaapp_lang")) || "en"

i18next
  .use(initReactI18next)
  .init({
    resources: {
      // Hanya fallback yang ikut bundle awal
      en: { translation: en },
    },
    lng: savedLang,
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  })

// Setelah bahasa berganti, muat file locale-nya lalu picu render ulang.
i18next.on("languageChanged", (lng) => {
  void ensureLocale(lng).then(() => {
    if (lng !== "en") i18next.emit("loaded", true)
  })
})

// Bahasa awal selain `en` dimuat sebelum aplikasi dirender (lihat main.tsx)
export const initialLocaleReady = ensureLocale(savedLang)

export default i18next
