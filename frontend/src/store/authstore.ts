/**
 * Satu-satunya API untuk sesi login di frontend (Quest 09).
 *
 * Sebelumnya ada dua sumber: `localStorage.token`/`localStorage.user` yang
 * ditulis manual oleh halaman, DAN zustand persist di key `elysiaapp-auth`
 * yang hanya dipakai interceptor 401. Sekarang store ini adalah facade tipis
 * di atas key yang sudah dipakai halaman (`token`, `user`) sehingga tidak ada
 * data yang bisa berbeda — tanpa persist middleware, tanpa key kedua.
 */
import { create } from 'zustand'
import type { User } from '../types'

export const AUTH_TOKEN_KEY = 'token'
export const AUTH_USER_KEY = 'user'

const readUser = (): User | null => {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

interface AuthState {
  token: string | null
  user: User | null
  setAuth: (token: string, user: User) => void
  setUser: (user: User) => void
  logout: () => void
}

/** Bersihkan sesi tapi pertahankan preferensi (avatar lokal, bahasa). */
function clearSession() {
  const keep: { key: string; value: string }[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key && (key.startsWith('avatar_') || key === 'elysiaapp_lang')) {
      keep.push({ key, value: localStorage.getItem(key) || '' })
    }
  }
  localStorage.removeItem(AUTH_TOKEN_KEY)
  localStorage.removeItem(AUTH_USER_KEY)
  localStorage.removeItem('elysiaapp-auth') // sisa key zustand lama
  keep.forEach(({ key, value }) => localStorage.setItem(key, value))
}

export const useAuthStore = create<AuthState>()((set) => ({
  token: localStorage.getItem(AUTH_TOKEN_KEY),
  user: readUser(),

  setAuth: (token, user) => {
    localStorage.setItem(AUTH_TOKEN_KEY, token)
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user))
    set({ token, user })
  },

  // Dipakai halaman Profile setelah update data user
  setUser: (user) => {
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user))
    set({ user })
  },

  logout: () => {
    clearSession()
    set({ token: null, user: null })
  },
}))

export { clearSession }
