import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

interface AuthUser {
  email: string
  firstName: string
  lastName: string
}

const API = import.meta.env.VITE_API_URL || 'http://localhost:5032/api'
const LOCAL_USER_EMAIL = 'device-owner@roseguard.local'   // must match AuthController.LocalUserEmail

export const useAuthStore = defineStore('auth', () => {
  const token         = ref<string | null>(localStorage.getItem('token'))
  const user          = ref<AuthUser | null>(JSON.parse(localStorage.getItem('user') || 'null'))
  const justLoggedIn  = ref(false)

  const isAuthenticated = computed(() => !!token.value)

  function persist(t: string, u: AuthUser) {
    token.value       = t
    user.value        = u
    justLoggedIn.value = true
    localStorage.setItem('token', t)
    localStorage.setItem('user', JSON.stringify(u))
  }

  function clear() {
    token.value = null
    user.value  = null
    localStorage.removeItem('token')
    localStorage.removeItem('user')
  }

  async function authFetch(url: string, body: object): Promise<Response> {
    try {
      return await fetch(url, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(body),
      })
    } catch {
      throw new Error('Could not reach the server. Please check your connection.')
    }
  }

  async function login(email: string, password: string) {
    const res  = await authFetch(`${API}/auth/login`, { email, password })
    const data = await res.json()
    if (!res.ok) throw new Error(data.message ?? 'Login failed.')
    persist(data.token, { email: data.email, firstName: data.firstName, lastName: data.lastName })
  }

  async function register(email: string, password: string, firstName: string, lastName: string) {
    const res  = await authFetch(`${API}/auth/register`, { email, password, firstName, lastName })
    const data = await res.json()
    if (!res.ok) throw new Error(data.message ?? 'Registration failed.')
    persist(data.token, { email: data.email, firstName: data.firstName, lastName: data.lastName })
  }

  async function loginWithGoogle(idToken: string) {
    const res  = await authFetch(`${API}/auth/google`, { idToken })
    const data = await res.json()
    if (!res.ok) throw new Error(data.message ?? 'Google sign-in failed.')
    persist(data.token, { email: data.email, firstName: data.firstName, lastName: data.lastName })
  }

  function logout() {
    clear()
  }

  // Single-user mode (no login screen): sign in automatically as the local
  // device owner via POST /auth/local. Shared promise so the router guard and
  // App.vue never request two sessions at once.
  let sessionPromise: Promise<void> | null = null
  function ensureSession(force = false): Promise<void> {
    // A token from an earlier account (e.g. Google sign-in) is replaced, so the
    // app always runs as the local device owner.
    if (!force && token.value && user.value?.email === LOCAL_USER_EMAIL) return Promise.resolve()
    if (!sessionPromise) {
      clear()
      sessionPromise = (async () => {
        const res  = await authFetch(`${API}/auth/local`, {})
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.message ?? 'Could not start a local session.')
        token.value = data.token
        user.value  = { email: data.email, firstName: data.firstName, lastName: data.lastName }
        localStorage.setItem('token', data.token)
        localStorage.setItem('user', JSON.stringify(user.value))
      })().finally(() => { sessionPromise = null })
    }
    return sessionPromise
  }

  return { token, user, isAuthenticated, justLoggedIn, login, register, loginWithGoogle, logout, ensureSession }
})
