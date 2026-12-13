import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

// Single-user mode: there is no login screen. The app signs in automatically
// as the local device owner (POST /auth/local) before the first page loads.
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: '/dashboard',
    },
    {
      path: '/signin',
      redirect: '/dashboard',
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: () => import('../views/DashboardView.vue'),
    },
    {
      path: '/profile',
      name: 'profile',
      component: () => import('../views/ProfileView.vue'),
    },
    {
      path: '/history',
      name: 'history',
      component: () => import('../views/HistoryView.vue'),
    },
    {
      path: '/reports',
      name: 'reports',
      component: () => import('../views/ReportsView.vue'),
    },
    {
      path: '/journal',
      name: 'journal',
      component: () => import('../views/WellnessJournalView.vue'),
    },
  ],
})

router.beforeEach(async () => {
  try {
    await useAuthStore().ensureSession()
  } catch {
    // Backend unreachable: show the app anyway (BLE, edge panel and the
    // Node-RED relay work without it); API calls fail softly.
  }
})

export default router
