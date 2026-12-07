import './App.css'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { lazy, Suspense, useEffect, useState } from 'react'
import axios from 'axios'
import { useAuthStore } from './store/authstore'

// ── Code splitting per halaman (Quest 19) ────────────────────────────────
// Sebelumnya semua halaman ada di satu chunk 800 kB. Sekarang tiap route
// diunduh saat pertama kali dibuka; halaman admin tidak pernah masuk bundle user.
const Register = lazy(() => import('./pages/auth/Register'))
const Login = lazy(() => import('./pages/auth/Login'))
const ForgetPassword = lazy(() => import('./pages/auth/ForgetPassword'))
const Home = lazy(() => import('./pages/users/Home'))
const Library = lazy(() => import('./pages/users/Library'))
const Notifications = lazy(() => import('./pages/users/Notifications'))
const Profile = lazy(() => import('./pages/users/Profile'))
const Search = lazy(() => import('./pages/users/Search'))
const ReadChapter = lazy(() => import('./pages/users/ReadChapter'))
const BookDetail = lazy(() => import('./pages/users/BookDetail'))
const AboutElysia = lazy(() => import('./pages/users/AboutElysia'))
const AdminHome = lazy(() => import('./pages/admin/AdminHome'))
const AdminUserControl = lazy(() => import('./pages/admin/AdminControl'))
const AdminProfile = lazy(() => import('./pages/admin/AdminProfile'))
const AdminNotification = lazy(() => import('./pages/admin/AdminNotification'))
const AdminBooks = lazy(() => import('./pages/admin/AdminBooks'))
const AdminChapters = lazy(() => import('./pages/admin/AdminChapters'))
const AdminAboutElysia = lazy(() => import('./pages/admin/AboutElysia'))


function getUserRole(): 'ADMIN' | 'USER' | null {
  return useAuthStore.getState().user?.role ?? null
}

// ── Verifikasi token: SATU request untuk seluruh aplikasi (Quest 09) ──
// Sebelumnya setiap guard punya hook sendiri sehingga /auth/me dipanggil 4x
// pada satu page load. Sekarang hasilnya di-cache per token (60 detik) dan
// request yang bersamaan digabung jadi satu promise.
const AUTH_TTL_MS = 60_000
let authCache: { token: string; at: number; valid: boolean } | null = null
let authInflight: { token: string; promise: Promise<boolean> } | null = null

async function verifyToken(): Promise<boolean> {
  const token = localStorage.getItem('token')
  if (!token) {
    authCache = null
    return false
  }

  if (authCache && authCache.token === token && Date.now() - authCache.at < AUTH_TTL_MS) {
    return authCache.valid
  }
  if (authInflight && authInflight.token === token) return authInflight.promise

  const promise = (async () => {
    try {
      const apiUrl = (import.meta.env.VITE_API_URL || 'http://localhost:7860').replace(/\/+$/, '')
      const res = await axios.get(`${apiUrl}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (res.data.success) {
        // Simpan versi terbaru user supaya halaman yang membaca localStorage ikut segar
        useAuthStore.getState().setUser(res.data.data)
        authCache = { token, at: Date.now(), valid: true }
        return true
      }
      useAuthStore.getState().logout()
      authCache = { token, at: Date.now(), valid: false }
      return false
    } catch {
      useAuthStore.getState().logout()
      authCache = { token, at: Date.now(), valid: false }
      return false
    } finally {
      authInflight = null
    }
  })()

  authInflight = { token, promise }
  return promise
}

function useAuthCheck() {
  const [state, setState] = useState({ checked: false, valid: false })

  useEffect(() => {
    let alive = true
    verifyToken().then((valid) => {
      if (alive) setState({ checked: true, valid })
    })
    return () => {
      alive = false
    }
  }, [])

  return state
}

// ── Loading screen ────────────────────────────────────────
function AuthChecking() {
  return <div className="auth-checking" />
}

// ── Guards ────────────────────────────────────────────────
function RedirectIfLoggedIn({ children }: { children: React.ReactNode }) {
  const { checked, valid } = useAuthCheck()
  if (!checked) return <AuthChecking />
  if (valid) {
    return <Navigate to={getUserRole() === 'ADMIN' ? '/admin' : '/home'} replace />
  }
  return <>{children}</>
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { checked, valid } = useAuthCheck()
  if (!checked) return <AuthChecking />
  if (!valid) return <Navigate to="/login" replace />
  return <>{children}</>
}

function RequireUser({ children }: { children: React.ReactNode }) {
  const { checked, valid } = useAuthCheck()
  if (!checked) return <AuthChecking />
  if (!valid) return <Navigate to="/login" replace />
  if (getUserRole() !== 'USER') return <Navigate to="/admin" replace />
  return <>{children}</>
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { checked, valid } = useAuthCheck()
  if (!checked) return <AuthChecking />
  if (!valid) return <Navigate to="/login" replace />
  if (getUserRole() !== 'ADMIN') return <Navigate to="/home" replace />
  return <>{children}</>
}

// ── App ───────────────────────────────────────────────────
function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<AuthChecking />}>
      <Routes>
        <Route path="/" element={
          <RedirectIfLoggedIn>
            <Navigate to="/login" replace />
          </RedirectIfLoggedIn>
        } />

        {/* Auth */}
        <Route path="/login" element={<RedirectIfLoggedIn><Login /></RedirectIfLoggedIn>} />
        <Route path="/register" element={<RedirectIfLoggedIn><Register /></RedirectIfLoggedIn>} />
        <Route path="/auth/lupa-kata-sandi" element={<RedirectIfLoggedIn><ForgetPassword /></RedirectIfLoggedIn>} />

        {/* User */}
        <Route path="/home" element={<RequireUser><Home /></RequireUser>} />
        <Route path="/search" element={<RequireUser><Search /></RequireUser>} />
        <Route path="/library" element={<RequireUser><Library /></RequireUser>} />
        <Route path="/notifications" element={<RequireUser><Notifications /></RequireUser>} />
        <Route path="/profile" element={<RequireUser><Profile /></RequireUser>} />
        <Route path="/about" element={<RequireUser><AboutElysia /></RequireUser>} />

        {/* Bisa diakses USER & ADMIN */}
        <Route path="/books/:id" element={<RequireAuth><BookDetail /></RequireAuth>} />
        <Route path="/read/:bookId/chapter/:chapterNumber" element={<RequireAuth><ReadChapter /></RequireAuth>} />

        {/* Admin */}
        <Route path="/admin" element={<RequireAdmin><AdminHome /></RequireAdmin>} />
        <Route path="/admin/users" element={<RequireAdmin><AdminUserControl /></RequireAdmin>} />
        <Route path="/admin/books" element={<RequireAdmin><AdminBooks /></RequireAdmin>} />
        <Route path="/admin/chapters" element={<RequireAdmin><AdminChapters /></RequireAdmin>} />
        <Route path="/admin/notification" element={<RequireAdmin><AdminNotification /></RequireAdmin>} />
        <Route path="/admin/profile" element={<RequireAdmin><AdminProfile /></RequireAdmin>} />
        <Route path="/admin/about" element={<RequireAdmin><AdminAboutElysia /></RequireAdmin>} />

        {/* Catch all */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

export default App