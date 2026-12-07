import axios from 'axios'
import { useAuthStore } from '../store/authstore'

const baseURL = (import.meta.env.VITE_API_URL || 'http://localhost:7860').replace(/\/+$/, '')

const api = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
  // Jangan menggantung selamanya kalau jaringan lambat (Quest 11)
  timeout: 15_000,
})

// Token dibaca dari satu sumber (authstore → localStorage 'token')
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token ?? localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// 401 (token expired/invalid) → paksa logout
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout()
      if (!window.location.pathname.startsWith('/login')) {
        window.location.href = '/login'
      }
    }
    return Promise.reject(error)
  }
)

// ── Dedupe GET (Quest 09) ────────────────────────────────────────────────
// Dua komponen yang meminta URL sama pada saat bersamaan (mis. React StrictMode
// atau dua panel yang mount bareng) berbagi satu request. Request dengan
// AbortSignal tidak di-dedupe karena pemiliknya berhak membatalkan sendiri.
const inflightGets = new Map<string, Promise<unknown>>()
const rawGet = api.get.bind(api)

api.get = ((url: string, config?: Parameters<typeof rawGet>[1]) => {
  if (config?.signal) return rawGet(url, config)

  const key = `${url}::${JSON.stringify(config?.params ?? {})}`
  const existing = inflightGets.get(key)
  if (existing) return existing as ReturnType<typeof rawGet>

  const promise = rawGet(url, config).finally(() => inflightGets.delete(key))
  inflightGets.set(key, promise)
  return promise
}) as typeof api.get

export default api
