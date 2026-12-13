#!/usr/bin/env node
// =====================================================================
//  RoseGuard - accuracy vs. a reference pulse oximeter (test T2)
//
//  Usage:
//    node tools/compare-reference.mjs <serial-log.txt> <reference.csv> [maxGapS]
//
//  serial-log : ESP32 serial output with PC timestamps, lines like
//               "17:43:00.123 -> D,2,..."  and  "17:43:00.456 -> R,..."
//               (R lines need DEBUG_RAW 1 in config.h)
//  reference  : CSV "time,ref_hr,ref_spo2" (HH:MM:SS, PC clock)
//
//  For each reference reading, the device data packet closest in time
//  (within maxGapS, default 2 s) is paired with it. The SpO2 ratio R is
//  averaged over +-5 s around the reading for recalibration.
// =====================================================================
import { readFileSync } from 'node:fs'

const [logFile, refFile, gapArg] = process.argv.slice(2)
if (!logFile || !refFile) {
  console.error('usage: node tools/compare-reference.mjs <serial-log.txt> <reference.csv> [maxGapS]')
  process.exit(1)
}
const MAX_GAP = Number(gapArg ?? 2)
const MIN_QUALITY = 60

const sec = hms => { const [h, m, s] = hms.split(':').map(Number); return h * 3600 + m * 60 + s }

// ---------- parse device log ----------
const D = [], R = []
for (const raw of readFileSync(logFile, 'utf8').split(/\r?\n/)) {
  const m = raw.match(/^(\d\d:\d\d:\d\d(?:\.\d+)?)\s*->\s*(.*)$/)
  if (!m) continue
  const t = sec(m[1]), p = m[2].split(',')
  if (p[0] === 'D' && p[1] === '2' && p.length >= 13) {
    D.push({ t, bpm: +p[4], spo2: +p[5], finger: p[6] === '1', quality: +p[8], pi: +p[9] / 100, flags: +p[12] })
  } else if (p[0] === 'R' && p.length >= 7) {
    const [, , , irDC, redDC, acIR, acRed] = p.map(Number)
    if (irDC > 1 && redDC > 1 && acIR > 0) R.push({ t, R: (acRed / redDC) / (acIR / irDC) })
  }
}

// ---------- parse reference ----------
const refs = readFileSync(refFile, 'utf8').trim().split(/\r?\n/).slice(1)
  .map(l => l.split(',')).filter(c => c[1] !== '' && c[2] !== '')
  .map(c => ({ time: c[0], t: sec(c[0]), hr: +c[1], spo2: +c[2] }))

// ---------- pair ----------
const pairs = refs.map(r => {
  let best = null
  for (const d of D) if (Math.abs(d.t - r.t) <= MAX_GAP && (!best || Math.abs(d.t - r.t) < Math.abs(best.t - r.t))) best = d
  const rs = R.filter(x => Math.abs(x.t - r.t) <= 5).map(x => x.R)
  return { ...r, dev: best, R: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null }
})

// ---------- stats ----------
const mean = a => a.reduce((x, y) => x + y, 0) / a.length
const sd = a => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)) }
const f = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d) : '--')
function agreement(devVals, refVals) {
  const diff = devVals.map((v, i) => v - refVals[i])
  const bias = mean(diff), s = diff.length > 1 ? sd(diff) : NaN
  return { n: diff.length, mae: mean(diff.map(Math.abs)), bias, sd: s, lo: bias - 1.96 * s, hi: bias + 1.96 * s,
           rmse: Math.sqrt(mean(diff.map(d => d * d))) }
}
const row = (name, a) => `| ${name} | ${a.n} | ${f(a.mae)} | ${f(a.bias)} | ${f(a.sd)} | ${f(a.lo)} … ${f(a.hi)} | ${f(a.rmse)} |`
const HEAD = '| Signal | N pairs | MAE | Bias (device − ref) | SD of diff | 95 % limits of agreement | RMSE |\n|---|---|---|---|---|---|---|'

console.log(`# Accuracy vs. reference oximeter\n`)
console.log(`Device log: ${logFile} · Reference: ${refFile} · pairing window ±${MAX_GAP} s · quality threshold ${MIN_QUALITY}\n`)

console.log('## Paired readings\n')
console.log('| Time | Ref HR | Dev HR | Ref SpO2 | Dev SpO2 | Quality | PI (%) | R (±5 s) |')
console.log('|---|---|---|---|---|---|---|---|')
for (const p of pairs) {
  const d = p.dev
  console.log(`| ${p.time} | ${p.hr} | ${d && d.bpm > 0 ? d.bpm : '--'} | ${p.spo2} | ${d && d.spo2 > 0 ? d.spo2 : '--'} | ${d ? d.quality : '--'} | ${d ? f(d.pi, 2) : '--'} | ${f(p.R, 3)} |`)
}
console.log()

const valid = pairs.filter(p => p.dev && p.dev.finger && p.dev.bpm > 0)
const good  = valid.filter(p => p.dev.quality >= MIN_QUALITY)
console.log(`Pairs with a device reading: ${valid.length}/${pairs.length}; with quality ≥ ${MIN_QUALITY}: ${good.length}.\n`)

console.log('## Heart rate\n')
console.log(HEAD)
if (valid.length) console.log(row('HR (bpm), all pairs', agreement(valid.map(p => p.dev.bpm), valid.map(p => p.hr))))
if (good.length)  console.log(row(`HR (bpm), quality ≥ ${MIN_QUALITY}`, agreement(good.map(p => p.dev.bpm), good.map(p => p.hr))))
console.log()

// ---------- SpO2 + recalibration ----------
const curve0 = r => -45.06 * r * r + 30.354 * r + 94.845          // firmware curve without offset
const sp = valid.filter(p => p.dev.spo2 > 0)
console.log('## SpO2\n')
console.log(HEAD)
if (sp.length) console.log(row('SpO2 (%), device as recorded', agreement(sp.map(p => p.dev.spo2), sp.map(p => p.spo2))))

const cal = valid.filter(p => p.R !== null)
if (cal.length >= 3) {
  // single-parameter recalibration: keep the curve shape, fit the offset
  const off = cal.map(p => p.spo2 - curve0(p.R))
  const offset = mean(off)
  // leave-one-out evaluation, so the reported error is not fitted on itself
  const loo = cal.map((p, i) => {
    const o = mean(off.filter((_, j) => j !== i))
    return Math.min(100, curve0(p.R) + o)
  })
  const fitted = cal.map(p => Math.min(100, curve0(p.R) + offset))
  console.log(row('SpO2 (%), recalibrated offset (in-sample)', agreement(fitted, cal.map(p => p.spo2))))
  console.log(row('SpO2 (%), recalibrated offset (leave-one-out)', agreement(loo, cal.map(p => p.spo2))))
  console.log()
  const Rs = cal.map(p => p.R)
  console.log(`Ratio R over the session: mean ${f(mean(Rs), 3)}, range ${f(Math.min(...Rs), 3)} – ${f(Math.max(...Rs), 3)}.`)
  console.log(`Fitted SPO2_OFFSET = ${f(offset, 2)} (compare with SPO2_OFFSET in firmware config.h). Reference SpO2 range in this session: ` +
    `${Math.min(...cal.map(p => p.spo2))} – ${Math.max(...cal.map(p => p.spo2))} %, so only the offset is identifiable, not the slope.`)
}
console.log()
