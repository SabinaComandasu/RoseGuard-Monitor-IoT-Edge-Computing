#!/usr/bin/env node
// =====================================================================
//  RoseGuard - session analyzer for the real-time performance report
//
//  Usage:
//    node tools/analyze-session.mjs <log> [<log> ...]
//
//  Accepted inputs (auto-detected per line):
//    * ESP32 serial log (Arduino IDE Serial Monitor -> copy/paste to .txt)
//        D,2,seq,uptime,...[,phase]   A,...   S,...
//    * Web app export ("Export session CSV" on the dashboard)
//        received_at,kind,"payload"
//
//  Prints Markdown tables that can be pasted into docs/performance-report.md.
//  When the firmware was built with SIMULATE=1 the serial log carries the
//  ground-truth scenario phase, and alert correctness is scored as well.
// =====================================================================
import { readFileSync } from 'node:fs'

const files = process.argv.slice(2)
if (!files.length) {
  console.error('usage: node tools/analyze-session.mjs <serial-log.txt | session.csv> ...')
  process.exit(1)
}

const ALERT = { 1: 'SpO2 low', 2: 'HR high', 4: 'HR low' }
const EXPECTED_ALERT_FOR_PHASE = { desaturation: 1, tachycardia: 2 }

const data = [], alerts = [], stats = [], rtts = []

function ingest(payload) {
  const p = payload.split(',')
  if (p[0] === '2' && p.length >= 12) {
    const n = p.slice(0, 12).map(Number)
    data.push({ seq: n[1], t: n[2], bpm: n[3], spo2: n[4], finger: n[5] === 1, temp: n[6],
      quality: n[7], perf: n[8] / 100, alertMask: n[9], alertLevel: n[10], flags: n[11], phase: p[12] })
  } else if (p[0] === 'A' && p.length >= 8) {
    const n = p.map(Number)
    alerts.push({ seq: n[1], t: n[2], code: n[3], level: n[4], raised: n[5] === 1, value: n[6], latencyMs: n[7] })
  } else if (p[0] === 'S' && p.length >= 13) {
    const n = p.slice(1).map(Number)
    stats.push({ t: n[0], sps: n[1], procAvg: n[2], procMax: n[3], loopAvg: n[4], loopMax: n[5],
      fifoMax: n[6], heap: n[7], minHeap: n[8], notifies: n[9], beatsOk: n[10], beatsRej: n[11] })
  }
}

for (const f of files) {
  for (const raw of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#') || line.startsWith('received_at')) continue
    const csv = line.match(/^[^,]+,(data|alert|stats|rtt),"?(.*?)"?$/)
    if (csv) {
      if (csv[1] === 'rtt') rtts.push(Number(csv[2]))
      else ingest(csv[2].replace(/""/g, '"'))
      continue
    }
    // serial monitor lines may carry a timestamp prefix ("12:00:01.123 -> D,2,...")
    const s = line.replace(/^.*?->\s*/, '')
    if (s.startsWith('D,')) ingest(s.slice(2))
    else ingest(s)
  }
}

// ---------- helpers ----------
const sum = a => a.reduce((x, y) => x + y, 0)
const mean = a => (a.length ? sum(a) / a.length : NaN)
const pct = (a, q) => {
  if (!a.length) return NaN
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]
}
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))) }
const f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '--')
const table = (head, rows) => {
  console.log(`| ${head.join(' | ')} |`)
  console.log(`|${head.map(() => '---').join('|')}|`)
  for (const r of rows) console.log(`| ${r.join(' | ')} |`)
  console.log()
}

console.log(`# RoseGuard session analysis\n`)
console.log(`Inputs: ${files.join(', ')}\n`)

// ---------- BLE / data path ----------
if (data.length) {
  data.sort((a, b) => a.t - b.t)
  let lost = 0
  for (let i = 1; i < data.length; i++) {
    const gap = data[i].seq - data[i - 1].seq
    if (gap > 1) lost += gap - 1
  }
  const durS = (data.at(-1).t - data[0].t) / 1000
  const withFinger = data.filter(d => d.finger)
  console.log('## Data stream\n')
  table(['Metric', 'Value'], [
    ['Duration', `${f(durS / 60, 1)} min`],
    ['Data packets received', data.length],
    ['Packets lost (sequence gaps)', `${lost} (${f((100 * lost) / (lost + data.length), 2)} %)`],
    ['Effective data rate', `${f(data.length / Math.max(durS, 1), 2)} Hz`],
    ['Finger on sensor', `${f((100 * withFinger.length) / data.length, 1)} % of time`],
    ['Signal quality mean (finger on)', f(mean(withFinger.map(d => d.quality)), 1)],
    ['Time with quality >= 60 (alerts enabled)', `${f((100 * withFinger.filter(d => d.quality >= 60).length) / Math.max(withFinger.length, 1), 1)} %`],
    ['Perfusion index mean', `${f(mean(withFinger.map(d => d.perf)), 2)} %`],
    ['Motion flagged', `${f((100 * withFinger.filter(d => d.flags & 1).length) / Math.max(withFinger.length, 1), 1)} % of time`],
    ['Saturation flagged', `${f((100 * withFinger.filter(d => d.flags & 2).length) / Math.max(withFinger.length, 1), 1)} % of time`],
  ])
}

// ---------- BLE RTT (from web app export) ----------
if (rtts.length) {
  console.log('## BLE round-trip time (phone ping -> ESP32 -> notify)\n')
  table(['Samples', 'Mean (ms)', 'SD', 'p50', 'p95', 'Max', 'One-way est. (RTT/2)'], [[
    rtts.length, f(mean(rtts)), f(sd(rtts)), f(pct(rtts, 0.5)), f(pct(rtts, 0.95)), f(Math.max(...rtts)), f(mean(rtts) / 2),
  ]])
}

// ---------- on-device performance ----------
if (stats.length) {
  console.log('## Edge node real-time performance\n')
  table(['Metric', 'Mean', 'Worst'], [
    ['Sample rate (Hz)', f(mean(stats.map(s => s.sps)), 1), f(Math.min(...stats.map(s => s.sps)), 1)],
    ['DSP time per sample (µs)', f(mean(stats.map(s => s.procAvg)), 0), f(Math.max(...stats.map(s => s.procMax)), 0)],
    ['Main loop period (ms)', f(mean(stats.map(s => s.loopAvg)) / 1000, 2), f(Math.max(...stats.map(s => s.loopMax)) / 1000, 0)],
    ['MAX30102 FIFO depth (of 32)', f(mean(stats.map(s => s.fifoMax)), 1), Math.max(...stats.map(s => s.fifoMax))],
    ['Free heap (kB)', f(mean(stats.map(s => s.heap)) / 1024, 0), f(Math.min(...stats.map(s => s.minHeap)) / 1024, 0)],
  ])
  const last = stats.at(-1)
  const tot = last.beatsOk + last.beatsRej
  console.log(`Beats accepted / rejected by the artifact filter: ${last.beatsOk} / ${last.beatsRej}` +
    (tot ? ` (${f((100 * last.beatsRej) / tot, 1)} % rejected)` : '') + '\n')
  console.log(`DSP budget: ${f(mean(stats.map(s => s.procAvg)), 0)} µs per 40 ms sample period = ` +
    `${f(mean(stats.map(s => s.procAvg)) / 400, 3)} % CPU of one core for signal processing.\n`)
}

// ---------- alerts ----------
if (alerts.length) {
  console.log('## Alerts\n')
  table(['Device time (s)', 'Alert', 'Event', 'Level', 'Value', 'Onset -> alert (s)'],
    alerts.map(a => [f(a.t / 1000, 1), ALERT[a.code] ?? a.code, a.raised ? 'raised' : 'cleared',
      a.raised ? (a.level === 2 ? 'critical' : 'warning') : '-', a.value || '-', a.raised && a.latencyMs ? f(a.latencyMs / 1000, 1) : '-']))
}

// ---------- ground truth scoring (SIMULATE=1 serial logs) ----------
const phased = data.filter(d => d.phase)
if (phased.length && alerts.length) {
  console.log('## Alert correctness vs. simulated ground truth\n')
  // phase segments
  const segs = []
  for (const d of phased) {
    const cur = segs.at(-1)
    if (!cur || cur.phase !== d.phase) segs.push({ phase: d.phase, start: d.t, end: d.t })
    else cur.end = d.t
  }
  const phaseAt = t => segs.find(s => t >= s.start && t <= s.end + 1000)?.phase ?? 'unknown'
  const raised = alerts.filter(a => a.raised && a.latencyMs > 0)

  const rows = []
  let tp = 0, fn = 0
  for (const s of segs.filter(s => EXPECTED_ALERT_FOR_PHASE[s.phase])) {
    const code = EXPECTED_ALERT_FOR_PHASE[s.phase]
    const hit = raised.find(a => a.code === code && a.t >= s.start && a.t <= s.end + 1000)
    if (hit) tp++; else fn++
    rows.push([s.phase, f(s.start / 1000, 0), ALERT[code], hit ? 'yes' : 'MISSED', hit ? f((hit.t - s.start) / 1000, 1) : '-'])
  }
  table(['Phase', 'Starts at (s)', 'Expected alert', 'Detected', 'Phase start -> alert (s)'], rows)

  const fp = raised.filter(a => EXPECTED_ALERT_FOR_PHASE[phaseAt(a.t)] !== a.code)
  const motionSegs = segs.filter(s => s.phase === 'motion')
  console.log(`Sensitivity: ${tp}/${tp + fn} anomaly episodes detected.`)
  console.log(`False alerts: ${fp.length}` + (fp.length ? ` (${fp.map(a => `${ALERT[a.code]} during ${phaseAt(a.t)}`).join(', ')})` : '') + '.')
  console.log(`Motion-artifact episodes: ${motionSegs.length}, alerts raised during them: ` +
    `${raised.filter(a => phaseAt(a.t) === 'motion').length}.\n`)
}

if (!data.length && !alerts.length && !stats.length && !rtts.length) {
  console.log('No RoseGuard packets found in the given files.')
}
