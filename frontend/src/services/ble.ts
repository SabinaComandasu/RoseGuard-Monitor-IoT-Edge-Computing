import { useBiometricsStore } from '@/stores/biometrics'
import { useEdgeStore, type DeviceStats, type AlertLevel } from '@/stores/edge'
import { relayToGateway } from './gateway'
import api from './api'

// Must match firmware/RoseGuardEdgeNode/RoseGuardEdgeNode.ino
const DEVICE_NAME      = 'RoseGuard-Edge'
const SERVICE_UUID     = '12345678-1234-5678-1234-56789abcdef0'
const DATA_CHAR_UUID   = 'abcdef01-1234-5678-1234-56789abcdef0'
const ALERT_CHAR_UUID  = 'abcdef02-1234-5678-1234-56789abcdef0'
const STATS_CHAR_UUID  = 'abcdef03-1234-5678-1234-56789abcdef0'
const PING_PERIOD_MS   = 5000

let device:    BluetoothDevice | null = null
let dataChar:  BluetoothRemoteGATTCharacteristic | null = null
let alertChar: BluetoothRemoteGATTCharacteristic | null = null
let statsChar: BluetoothRemoteGATTCharacteristic | null = null
let pingTimer: ReturnType<typeof setInterval> | null = null
let pingId = 0
const pendingPings = new Map<number, number>()

const decode = (v: DataView) => new TextDecoder().decode(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))
const valueOf = (e: Event) => (e.target as BluetoothRemoteGATTCharacteristic).value!

// "2,seq,uptimeMs,bpm,spo2,finger,tempC,quality,perfusionX100,alertMask,alertLevel,artifactFlags"
function handleData(text: string) {
  const p = text.split(',')
  if (p[0] !== '2' || p.length < 12) return
  const [, seq, deviceMs, bpm, spo2, finger, tempC, quality, perfX100, alertMask, alertLevel, flags] = p.map(Number) as number[]

  const reading = {
    heartRate:      bpm! > 0 ? bpm! : null,
    spo2:           spo2! > 0 ? spo2! : null,
    fingerDetected: finger === 1,
    temperature:    tempC! > -999 ? tempC! : null,
  }
  useBiometricsStore().pushReading(reading)
  useEdgeStore().onData(seq!, quality!, perfX100!, alertMask!, alertLevel!, flags!, text)

  relayToGateway({
    type: 'data', seq, deviceMs, ...reading,
    quality, perfusion: perfX100! / 100, alertMask, alertLevel, artifactFlags: flags,
  })

  if (reading.fingerDetected) {
    api.post('/biometrics', {
      spo2:        reading.spo2        ?? -1,
      heartRate:   reading.heartRate   ?? -1,
      temperature: reading.temperature ?? -1000,
    }).catch(() => {})
  }
}

// "A,seq,uptimeMs,code,level,raised,value,latencyMs"
function handleAlert(text: string) {
  const p = text.split(',')
  if (p[0] !== 'A' || p.length < 8) return
  const [, seq, deviceMs, code, level, raised, value, latencyMs] = p.map(Number) as number[]
  const alert = useEdgeStore().onAlert({
    seq: seq!, deviceMs: deviceMs!, code: code!, level: level! as AlertLevel,
    raised: raised === 1, value: value!, latencyMs: latencyMs!,
  }, text)

  relayToGateway({ type: 'alert', ...alert })

  if (alert.raised && 'Notification' in window && Notification.permission === 'granted') {
    new Notification(`RoseGuard ${alert.level === 2 ? 'CRITICAL' : 'warning'}: ${alert.label}`, {
      body: `Value ${alert.value} - detected on device`,
      tag:  `roseguard-${alert.code}`,
    })
  }
}

// "S,uptimeMs,sps,procAvgUs,procMaxUs,loopAvgUs,loopMaxUs,fifoMax,freeHeap,minFreeHeap,notifies,beatsOk,beatsRej"
// "PONG,id,uptimeMs"
function handleStats(text: string) {
  const p = text.split(',')
  const edge = useEdgeStore()
  if (p[0] === 'PONG') {
    const id = Number(p[1])
    const sentAt = pendingPings.get(id)
    if (sentAt !== undefined) {
      pendingPings.delete(id)
      edge.onRtt(performance.now() - sentAt)
    }
    return
  }
  if (p[0] !== 'S' || p.length < 13) return
  const n = p.slice(1).map(Number)
  const stats: DeviceStats = {
    uptimeMs: n[0]!, samplesPerSec: n[1]!, procAvgUs: n[2]!, procMaxUs: n[3]!,
    loopAvgUs: n[4]!, loopMaxUs: n[5]!, fifoMax: n[6]!, freeHeap: n[7]!, minFreeHeap: n[8]!,
    notifies: n[9]!, beatsOk: n[10]!, beatsRejected: n[11]!,
  }
  edge.onStats(stats, text)
  relayToGateway({
    type: 'stats', ...stats,
    rttAvgMs: edge.rttStats.avg, rttP95Ms: edge.rttStats.p95, packetLossPct: edge.lossPct,
  })
}

async function sendPing() {
  if (!dataChar || !device?.gatt?.connected) return
  const id = ++pingId
  pendingPings.set(id, performance.now())
  // forget pings that never came back
  for (const k of pendingPings.keys()) if (k < id - 10) pendingPings.delete(k)
  try {
    await dataChar.writeValueWithoutResponse(new TextEncoder().encode(`P${id}`))
  } catch {
    pendingPings.delete(id)   // GATT busy - skip this round
  }
}

function cleanup() {
  if (pingTimer) clearInterval(pingTimer)
  pingTimer = null
  pendingPings.clear()
  useBiometricsStore().setBleConnected(false)
}

export async function connectBle(): Promise<void> {
  const store = useBiometricsStore()
  useEdgeStore().reset()

  device = await navigator.bluetooth.requestDevice({
    filters: [{ name: DEVICE_NAME }],
    optionalServices: [SERVICE_UUID],
  })
  device.addEventListener('gattserverdisconnected', cleanup)

  const server  = await device.gatt!.connect()
  const service = await server.getPrimaryService(SERVICE_UUID)
  dataChar  = await service.getCharacteristic(DATA_CHAR_UUID)
  alertChar = await service.getCharacteristic(ALERT_CHAR_UUID)
  statsChar = await service.getCharacteristic(STATS_CHAR_UUID)

  dataChar.addEventListener('characteristicvaluechanged',  (e: Event) => handleData(decode(valueOf(e))))
  alertChar.addEventListener('characteristicvaluechanged', (e: Event) => handleAlert(decode(valueOf(e))))
  statsChar.addEventListener('characteristicvaluechanged', (e: Event) => handleStats(decode(valueOf(e))))

  await dataChar.startNotifications()
  await alertChar.startNotifications()
  await statsChar.startNotifications()
  store.setBleConnected(true)

  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {})
  }
  pingTimer = setInterval(sendPing, PING_PERIOD_MS)
}

export async function disconnectBle(): Promise<void> {
  if (pingTimer) clearInterval(pingTimer)
  pingTimer = null
  if (dataChar && device?.gatt?.connected) {
    try {
      await dataChar.writeValueWithoutResponse(new TextEncoder().encode('D'))
    } catch { /* ignore if write fails */ }
  }
  if (device?.gatt?.connected) device.gatt.disconnect()
  device = null
  dataChar = alertChar = statsChar = null
  cleanup()
}
