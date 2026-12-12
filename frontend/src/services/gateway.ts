// Relays edge-node packets from the phone/browser (BLE central) to the
// Node-RED gateway flow (nodered/flows.json, endpoint POST /roseguard).
// Set VITE_GATEWAY_URL to override; set it to "off" to disable relaying.

const GATEWAY_URL: string = import.meta.env.VITE_GATEWAY_URL || 'http://localhost:1880/roseguard'
const enabled = GATEWAY_URL !== 'off'

let failures = 0
let pausedUntil = 0

export type GatewayMessage =
  | { type: 'data'; [k: string]: unknown }
  | { type: 'alert'; [k: string]: unknown }
  | { type: 'stats'; [k: string]: unknown }

export function relayToGateway(msg: GatewayMessage): void {
  if (!enabled || Date.now() < pausedUntil) return
  // text/plain + no-cors = "simple" request: no CORS preflight, so Node-RED
  // needs no CORS configuration. The flow parses the JSON body itself.
  fetch(GATEWAY_URL, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ ...msg, relayedAt: Date.now() }),
    keepalive: true,
  })
    .then(() => { failures = 0 })
    .catch(() => {
      // Gateway not running: back off so the console is not flooded
      if (++failures >= 3) { pausedUntil = Date.now() + 30_000; failures = 0 }
    })
}
