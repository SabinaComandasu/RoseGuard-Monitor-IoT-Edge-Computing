# Architecture, alert logic and BLE protocol

## 1. System overview

```
 ┌──────────────────────── Wearable edge node (ESP32) ────────────────────────┐
 │ MAX30102 ──I2C──► FIFO drain (25 Hz) ──► Artifact filter ──► DC/AC split   │
 │                                         (saturation,        peak detect    │
 │                                          motion)             │             │
 │                                                              ▼             │
 │                         IBI plausibility (median) ──► HR / SpO2 averaging  │
 │                                                              │             │
 │                   Signal-quality index (0..100) ◄────────────┤             │
 │                                 │                            ▼             │
 │                                 └──────────────► Rule-based alert engine   │
 │                                                    │        │              │
 │ MLX90614 (temp) ──┐                      buzzer + OLED      │              │
 │                   └──────────────► BLE GATT server ◄────────┘              │
 └──────────────────────────────────────┬─────────────────────────────────────┘
                                        │ BLE notifications
                                        ▼
              Phone / browser (Web Bluetooth, Vue 3 app, Capacitor)
                 │  live UI, alert banner + system notification,
                 │  RTT ping, packet-loss tracking, session CSV
                 │
                 ├──► Node-RED gateway (POST /roseguard)
                 │       dashboard, alert log, link watchdog, CSV logging,
                 │       hook for e-mail/Telegram notifications
                 │
                 └──► ASP.NET Core API (PostgreSQL, SignalR, reports)
```

**Where the decisions are made:** every alert is decided on the ESP32. The
phone, Node-RED and the backend only show, log and forward alerts. So the
wearable still warns the user (buzzer + OLED) with no phone or network
connected. The only alert raised outside the device is the gateway's *link
watchdog*, which detects that the edge node went silent.

## 2. On-device signal processing

| Stage | Where | What it does |
|---|---|---|
| Acquisition | `RoseGuardEdgeNode.ino` `readSamples()` | MAX30102 in SpO2 mode, 100 sps with 4-sample averaging gives 25 Hz RED/IR. The FIFO is drained every loop. A *sample clock* advances 40 ms per sample, so beat timing stays exact even when samples arrive in bursts. |
| Saturation check | `ArtifactFilter::checkSample` | RED or IR ≥ 262000 (18-bit full scale) marks the signal saturated for 2 s. |
| Motion check | `ArtifactFilter::checkSample` | A sample more than 8 % away from the tracked DC baseline is treated as motion. Beats and AC amplitude updates are blocked for 2 s. |
| DC/AC separation | `updateVitals` | EMA baseline (α = 0.05). The AC amplitude (EMA of \|AC\|) is updated only from clean samples. |
| Peak detection | `updateVitals` | IR normalised by DC (contact-pressure independent), low-pass filtered. A peak is a derivative sign change above threshold, with a 300 ms refractory period (max 200 bpm). |
| Beat plausibility | `ArtifactFilter::checkBeat` | IBI compared with the median of the last 8 IBIs; a beat more than 25 % off is rejected. Every IBI is still stored, so a real rate change is learned within a few beats. |
| HR | `updateVitals` | EMA over accepted beats (α = 0.1). |
| SpO2 | `updateVitals` | Ratio of ratios R = (AC_red/DC_red)/(AC_ir/DC_ir), calibration curve plus a sensor-specific offset. A single estimate more than 6 % away from the average is ignored; 5 consistent ones in a row re-seed the average (a real change). |
| Perfusion index | `ArtifactFilter::setPerfusion` | PI = AC_ir / DC_ir · 100 %. Below 0.15 % counts as weak. |
| Signal-quality index | `ArtifactFilter::computeQuality` | Starts at 100: −50 motion, −50 saturation, −30 low perfusion, −40 no accepted beat for 3 s, −60 × rejected-beat ratio in the last second. |

## 3. Alert logic (rule-based)

All thresholds are in `firmware/RoseGuardEdgeNode/config.h`.

| Rule | Warning | Critical | Must persist | Clears when |
|---|---|---|---|---|
| SpO2 low | < 92 % | < 88 % | 10 s | ≥ 94 % |
| HR high (tachycardia) | > 120 bpm | > 150 bpm | 15 s | ≤ 115 bpm |
| HR low (bradycardia) | < 50 bpm | < 40 bpm | 15 s | ≥ 55 bpm |

Each rule is a small state machine (`AlertRule` in `AlertEngine.h`):

```
NORMAL ──condition true continuously for PERSIST──► ACTIVE(warning)
ACTIVE(warning) ──critical condition for PERSIST──► ACTIVE(critical)   (escalation)
ACTIVE ──value back past threshold + hysteresis margin──► NORMAL
```

* **Persistence** stops a single noisy estimate from raising an alert.
* **Hysteresis** stops an alert from switching on and off when the value
  hovers around a threshold.
* **Quality gating:** while the quality index is below 60, rules are frozen.
  Nothing is raised, nothing is cleared, and pending timers restart. Motion
  and poor contact therefore cannot cause false alarms.
* **Finger removed** clears every alert.
* **Local action:** an inverted OLED bar with the alert name, and a buzzer
  pattern (critical: 3 × 1.8 kHz, warning: 2-tone) repeated every 5 s while
  active. The regular heartbeat tick is muted while an alarm is active.
* The **onset → alert latency** (time from the condition first holding to
  the alert being raised) is measured on the device and sent with every
  alert.

The rate is evaluated once per second, together with the quality index.

## 4. BLE protocol

Device name `RoseGuard-Edge`, service `12345678-1234-5678-1234-56789abcdef0`.
All payloads are ASCII CSV.

| Characteristic | UUID | Properties | Payload |
|---|---|---|---|
| Data | `abcdef01-1234-5678-1234-56789abcdef0` | read, notify (1 Hz), write-without-response (control) | `2,seq,uptimeMs,bpm,spo2,finger,tempC,quality,perfusionX100,alertMask,alertLevel,artifactFlags` |
| Alert | `abcdef02-1234-5678-1234-56789abcdef0` | read, notify (on event, immediate) | `A,seq,uptimeMs,code,level,raised,value,latencyMs` |
| Stats | `abcdef03-1234-5678-1234-56789abcdef0` | read, notify (every 5 s and on ping) | `S,uptimeMs,samplesPerSec,procAvgUs,procMaxUs,loopAvgUs,loopMaxUs,fifoMax,freeHeap,minFreeHeap,notifies,beatsOk,beatsRejected` or `PONG,id,uptimeMs` |

* `bpm`, `spo2` = −1 when unavailable; `tempC` = −1000 when unavailable.
* `alertMask` / `code`: 1 = SpO2 low, 2 = HR high, 4 = HR low.
* `alertLevel` / `level`: 0 none, 1 warning, 2 critical.
* `artifactFlags`: 1 motion, 2 saturation, 4 low perfusion, 8 no beat.
* `seq` increases by one per packet; gaps are lost notifications.
* Control writes on the data characteristic: `D` (client disconnecting,
  plays a sound), `P<n>` (ping, answered with `PONG,<n>,…` on Stats, used
  to measure the BLE round-trip time).

The ESP32 serial port (115200 baud) prints the same packets, prefixed `D,`
for data, so a USB log can be analysed with `tools/analyze-session.mjs`.

## 5. Gateway (Node-RED)

`nodered/flows.json`, endpoint `POST /roseguard`. The web app relays every
packet as JSON, sent as `text/plain` in a `no-cors` request so no CORS setup
is needed.

| Branch | Nodes | Purpose |
|---|---|---|
| Ingest | `http in` → `parse + enrich` | Parses JSON, adds gateway timestamp, relay latency (phone → gateway) and end-to-end packet loss from the device sequence number. |
| Data | `split vitals` → gauges, state text, trend chart | Live dashboard at `/dashboard/roseguard`. |
| Data | `to CSV` → `roseguard-data.csv` | Raw log for the report. |
| Data | `watchdog 10 s` → `watchdog alert` | Gateway-side alert if no data arrives for 10 s. |
| Alert | `format alert` → popup, alert table, `roseguard-alerts.csv`, external hook | The 4th output is for an e-mail / Telegram / SMS node. |
| Stats | `performance table` | Device + link performance table on the dashboard. |

**Alternative (BLE straight to the gateway):** on a Raspberry Pi or laptop with
Bluetooth, a BLE node such as `node-red-contrib-noble-bluetooth` can subscribe
to the same three characteristics. Its output only needs converting to the
JSON shape above before `parse + enrich`; the rest of the flow stays the same.
