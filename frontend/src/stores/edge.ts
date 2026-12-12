import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

// Bitmasks must match firmware/RoseGuardEdgeNode/AlertEngine.h and ArtifactFilter.h
export const ALERT_CODES: Record<number, string> = {
  1: 'Low SpO2',
  2: 'High heart rate',
  4: 'Low heart rate',
}
export const ARTIFACT_FLAGS: Record<number, string> = {
  1: 'Motion',
  2: 'Saturation',
  4: 'Low perfusion',
  8: 'No beat',
}
export type AlertLevel = 0 | 1 | 2

export interface EdgeAlert {
  seq:        number
  deviceMs:   number
  receivedAt: string
  code:       number
  label:      string
  level:      AlertLevel
  raised:     boolean
  value:      number
  latencyMs:  number   // on-device: condition onset -> alert raised
}

export interface DeviceStats {
  uptimeMs:      number
  samplesPerSec: number
  procAvgUs:     number
  procMaxUs:     number
  loopAvgUs:     number
  loopMaxUs:     number
  fifoMax:       number
  freeHeap:      number
  minFreeHeap:   number
  notifies:      number
  beatsOk:       number
  beatsRejected: number
}

export interface SessionRow {
  t:        string
  kind:     'data' | 'alert' | 'stats' | 'rtt'
  raw:      string
}

const MAX_LOG     = 50
const MAX_RTT     = 200
const MAX_SESSION = 20000

function decodeMask(mask: number, table: Record<number, string>): string[] {
  return Object.entries(table)
    .filter(([bit]) => (mask & Number(bit)) !== 0)
    .map(([, name]) => name)
}

function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null
  const i = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)
  return sorted[Math.max(0, i)]!
}

export const useEdgeStore = defineStore('edge', () => {
  // ── Signal quality (from data packets) ──
  const quality       = ref<number | null>(null)
  const perfusion     = ref<number | null>(null)   // %
  const artifactMask  = ref(0)
  const artifacts     = computed(() => decodeMask(artifactMask.value, ARTIFACT_FLAGS))

  // ── Alerts ──
  const activeMask  = ref(0)
  const activeLevel = ref<AlertLevel>(0)
  const activeAlerts = computed(() => decodeMask(activeMask.value, ALERT_CODES))
  const alertLog    = ref<EdgeAlert[]>([])

  // ── Link statistics ──
  const packetsReceived = ref(0)
  const packetsLost     = ref(0)
  const lastSeq         = ref<number | null>(null)
  const lossPct = computed(() => {
    const total = packetsReceived.value + packetsLost.value
    return total ? (100 * packetsLost.value) / total : 0
  })
  const rtts = ref<number[]>([])
  const rttStats = computed(() => {
    const s = [...rtts.value].sort((a, b) => a - b)
    return {
      count: s.length,
      last:  rtts.value.length ? rtts.value[rtts.value.length - 1]! : null,
      avg:   s.length ? s.reduce((a, b) => a + b, 0) / s.length : null,
      p95:   percentile(s, 95),
      max:   s.length ? s[s.length - 1]! : null,
    }
  })
  const deviceStats = ref<DeviceStats | null>(null)

  // ── Raw session log for the performance report (CSV export) ──
  const session = ref<SessionRow[]>([])
  function log(kind: SessionRow['kind'], raw: string) {
    session.value.push({ t: new Date().toISOString(), kind, raw })
    if (session.value.length > MAX_SESSION) session.value.shift()
  }

  function onData(seq: number, q: number, perfX100: number, mask: number, level: number, flags: number, raw: string) {
    if (lastSeq.value !== null && seq > lastSeq.value + 1) packetsLost.value += seq - lastSeq.value - 1
    // seq going backwards = device rebooted; start counting again
    lastSeq.value = seq
    packetsReceived.value++
    quality.value      = q
    perfusion.value    = perfX100 / 100
    activeMask.value   = mask
    activeLevel.value  = level as AlertLevel
    artifactMask.value = flags
    log('data', raw)
  }

  function onAlert(a: Omit<EdgeAlert, 'label' | 'receivedAt'>, raw: string): EdgeAlert {
    const alert: EdgeAlert = {
      ...a,
      label: ALERT_CODES[a.code] ?? `Alert ${a.code}`,
      receivedAt: new Date().toLocaleTimeString(),
    }
    alertLog.value.unshift(alert)
    if (alertLog.value.length > MAX_LOG) alertLog.value.pop()
    log('alert', raw)
    return alert
  }

  function onStats(s: DeviceStats, raw: string) {
    deviceStats.value = s
    log('stats', raw)
  }

  function onRtt(ms: number) {
    rtts.value.push(ms)
    if (rtts.value.length > MAX_RTT) rtts.value.shift()
    log('rtt', String(ms))
  }

  function reset() {
    quality.value = perfusion.value = null
    artifactMask.value = activeMask.value = 0
    activeLevel.value = 0
    packetsReceived.value = packetsLost.value = 0
    lastSeq.value = null
    rtts.value = []
    deviceStats.value = null
  }

  function exportCsv() {
    const lines = ['received_at,kind,payload']
    for (const r of session.value) lines.push(`${r.t},${r.kind},"${r.raw.replace(/"/g, '""')}"`)
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url
    a.download = `roseguard-session-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return {
    quality, perfusion, artifactMask, artifacts,
    activeMask, activeLevel, activeAlerts, alertLog,
    packetsReceived, packetsLost, lossPct, rtts, rttStats, deviceStats,
    session,
    onData, onAlert, onStats, onRtt, reset, exportCsv,
  }
})
