<script setup lang="ts">
import { computed } from 'vue'
import { useEdgeStore } from '@/stores/edge'
import { useBiometricsStore } from '@/stores/biometrics'

const edge = useEdgeStore()
const bio  = useBiometricsStore()

const qualityClass = computed(() => {
  const q = edge.quality
  if (q === null) return 'unknown'
  if (q >= 80) return 'good'
  if (q >= 60) return 'fair'
  return 'poor'
})

const fmt = (v: number | null | undefined, digits = 0, unit = '') =>
  v === null || v === undefined || Number.isNaN(v) ? '--' : `${v.toFixed(digits)}${unit}`
</script>

<template>
  <div class="edge">
    <!-- Active on-device alert -->
    <Transition name="alert-slide">
      <div v-if="bio.bleConnected && edge.activeMask" class="alert-banner" :class="edge.activeLevel === 2 ? 'critical' : 'warning'">
        <i class="pi pi-exclamation-triangle" />
        <div>
          <strong>{{ edge.activeLevel === 2 ? 'Critical' : 'Warning' }}: {{ edge.activeAlerts.join(', ') }}</strong>
          <span>Detected on the wearable (edge), relayed over BLE.</span>
        </div>
      </div>
    </Transition>

    <div class="edge-grid">
      <!-- Signal quality -->
      <div class="edge-card">
        <div class="card-title"><i class="pi pi-wave-pulse" /> Signal quality</div>
        <div class="quality" :class="qualityClass">
          <span class="big">{{ fmt(edge.quality) }}</span><span class="unit">/100</span>
        </div>
        <div class="bar"><div class="fill" :class="qualityClass" :style="{ width: `${edge.quality ?? 0}%` }" /></div>
        <dl>
          <dt>Perfusion index</dt><dd>{{ fmt(edge.perfusion, 2, ' %') }}</dd>
          <dt>Artifacts</dt>
          <dd>
            <span v-if="!edge.artifacts.length" class="muted">none</span>
            <span v-for="a in edge.artifacts" :key="a" class="chip">{{ a }}</span>
          </dd>
        </dl>
      </div>

      <!-- BLE link -->
      <div class="edge-card">
        <div class="card-title"><i class="pi pi-bluetooth" /> BLE link</div>
        <dl>
          <dt>Packets received</dt><dd>{{ edge.packetsReceived }}</dd>
          <dt>Packets lost</dt><dd>{{ edge.packetsLost }} ({{ fmt(edge.lossPct, 2, ' %') }})</dd>
          <dt>RTT last</dt><dd>{{ fmt(edge.rttStats.last, 1, ' ms') }}</dd>
          <dt>RTT avg / p95</dt><dd>{{ fmt(edge.rttStats.avg, 1) }} / {{ fmt(edge.rttStats.p95, 1, ' ms') }}</dd>
          <dt>One-way (≈RTT/2)</dt><dd>{{ fmt(edge.rttStats.avg !== null ? edge.rttStats.avg / 2 : null, 1, ' ms') }}</dd>
        </dl>
      </div>

      <!-- Device performance -->
      <div class="edge-card">
        <div class="card-title"><i class="pi pi-microchip" /> Edge node performance</div>
        <dl v-if="edge.deviceStats">
          <dt>Sample rate</dt><dd>{{ fmt(edge.deviceStats.samplesPerSec, 1, ' Hz') }}</dd>
          <dt>DSP per sample</dt><dd>{{ edge.deviceStats.procAvgUs }} µs avg · {{ edge.deviceStats.procMaxUs }} µs max</dd>
          <dt>Main loop</dt><dd>{{ fmt(edge.deviceStats.loopAvgUs / 1000, 1) }} ms avg · {{ fmt(edge.deviceStats.loopMaxUs / 1000, 0) }} ms max</dd>
          <dt>FIFO max depth</dt><dd>{{ edge.deviceStats.fifoMax }} / 32</dd>
          <dt>Free heap (min)</dt><dd>{{ fmt(edge.deviceStats.freeHeap / 1024, 0) }} kB ({{ fmt(edge.deviceStats.minFreeHeap / 1024, 0) }} kB)</dd>
          <dt>Beats ok / rejected</dt><dd>{{ edge.deviceStats.beatsOk }} / {{ edge.deviceStats.beatsRejected }}</dd>
        </dl>
        <p v-else class="muted">Waiting for stats (every 5 s)…</p>
      </div>
    </div>

    <!-- Alert log -->
    <div class="edge-card log-card">
      <div class="card-title">
        <span><i class="pi pi-bell" /> Alert log</span>
        <button class="export-btn" :disabled="!edge.session.length" @click="edge.exportCsv()">
          <i class="pi pi-download" /> Export session CSV
        </button>
      </div>
      <p v-if="!edge.alertLog.length" class="muted">No alerts in this session.</p>
      <table v-else>
        <thead>
          <tr><th>Time</th><th>Alert</th><th>Level</th><th>Value</th><th>Event</th><th>Onset → alert</th></tr>
        </thead>
        <tbody>
          <tr v-for="a in edge.alertLog" :key="`${a.seq}-${a.deviceMs}`">
            <td>{{ a.receivedAt }}</td>
            <td>{{ a.label }}</td>
            <td><span class="lvl" :class="a.raised ? (a.level === 2 ? 'critical' : 'warning') : 'cleared'">
              {{ a.raised ? (a.level === 2 ? 'critical' : 'warning') : 'cleared' }}</span></td>
            <td>{{ a.value || '--' }}</td>
            <td>{{ a.raised ? 'raised' : 'cleared' }}</td>
            <td>{{ a.raised && a.latencyMs ? `${(a.latencyMs / 1000).toFixed(1)} s` : '--' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.edge { display: flex; flex-direction: column; gap: 14px; }

.alert-banner {
  display: flex; gap: 12px; align-items: center;
  padding: 12px 16px; border-radius: 10px; border: 1px solid;
  font-size: 13.5px;
}
.alert-banner .pi { font-size: 20px; }
.alert-banner div { display: flex; flex-direction: column; gap: 2px; }
.alert-banner span { opacity: 0.8; font-size: 12px; }
.alert-banner.warning  { background: #fffbeb; border-color: #fcd34d; color: #92400e; }
.alert-banner.critical { background: #fef2f2; border-color: #fca5a5; color: #991b1b; animation: pulse 1.2s ease-in-out infinite; }
@keyframes pulse { 50% { box-shadow: 0 0 0 4px rgba(239, 68, 68, 0.18); } }

.alert-slide-enter-active, .alert-slide-leave-active { transition: all 0.25s ease; }
.alert-slide-enter-from, .alert-slide-leave-to { opacity: 0; transform: translateY(-6px); }

.edge-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }

.edge-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 12px;
  padding: 14px 16px;
  font-size: 13px;
}
.card-title {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  font-weight: 600; color: var(--color-text-primary); margin-bottom: 10px;
}
.card-title .pi { margin-right: 6px; color: var(--color-primary); }

.quality { display: flex; align-items: baseline; gap: 2px; }
.quality .big { font-size: 28px; font-weight: 700; font-variant-numeric: tabular-nums; }
.quality .unit { color: var(--color-text-secondary); }
.quality.good .big { color: #16a34a; }
.quality.fair .big { color: #d97706; }
.quality.poor .big { color: #dc2626; }

.bar { height: 6px; background: var(--color-border); border-radius: 99px; overflow: hidden; margin: 6px 0 10px; }
.fill { height: 100%; transition: width 0.4s ease; }
.fill.good { background: #16a34a; } .fill.fair { background: #d97706; } .fill.poor { background: #dc2626; }

dl { display: grid; grid-template-columns: auto 1fr; gap: 5px 12px; margin: 0; }
dt { color: var(--color-text-secondary); }
dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; color: var(--color-text-primary); }

.chip { display: inline-block; margin-left: 4px; padding: 1px 8px; border-radius: 99px; background: #fef3c7; color: #92400e; font-size: 11.5px; }
.muted { color: var(--color-text-secondary); margin: 0; }

.export-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 12px; font-size: 12px; font-weight: 500;
  border: 1px solid var(--color-border); border-radius: 8px;
  background: transparent; color: var(--color-text-primary); cursor: pointer;
}
.export-btn:disabled { opacity: 0.5; cursor: not-allowed; }

table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--color-border); }
th { color: var(--color-text-secondary); font-weight: 500; font-size: 12px; }
.lvl { padding: 1px 8px; border-radius: 99px; font-size: 11.5px; }
.lvl.warning  { background: #fef3c7; color: #92400e; }
.lvl.critical { background: #fee2e2; color: #991b1b; }
.lvl.cleared  { background: #dcfce7; color: #166534; }
</style>
