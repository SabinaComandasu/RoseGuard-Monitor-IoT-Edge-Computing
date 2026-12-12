# Real-time performance report: RoseGuard Health Monitoring Edge Node

> **Status: template.** The procedure, metrics and tooling are ready. Every
> cell marked _TBD_ must be filled with numbers **measured on the real
> device**. Run each test, then paste the tables printed by
> `node tools/analyze-session.mjs <logs>` into the results sections.

## 1. Setup

| Item | Value |
|---|---|
| MCU | ESP32 (dual-core Xtensa LX6, 240 MHz), Arduino core 3.x |
| Sensors | MAX30102 (RED/IR PPG), MLX90614 (IR temperature) |
| Output | SSD1306 128×64 OLED, speaker (differential drive on GPIO 25/26) |
| Sampling | 100 sps, 4-sample averaging → 25 Hz effective |
| BLE client | _TBD (phone model / browser + version)_ |
| Gateway | Node-RED _TBD version_ + Dashboard 2.0, on _TBD (laptop / Raspberry Pi)_ |
| Reference device | _TBD (commercial fingertip pulse oximeter model)_ |
| Firmware commit | _TBD_ |

## 2. Metrics and how they are measured

| # | Metric | Source | How |
|---|---|---|---|
| M1 | Effective sample rate | Stats packet `samplesPerSec` | Samples processed / window, on device |
| M2 | DSP time per sample (avg, max) | Stats `procAvgUs`, `procMaxUs` | `micros()` around `updateVitals()` |
| M3 | Main-loop period (avg, max) | Stats `loopAvgUs`, `loopMaxUs` | `micros()` between loop iterations. The max includes the blocking buzzer patterns. |
| M4 | FIFO head-room | Stats `fifoMax` | Max unread samples in the 32-deep MAX30102 FIFO. Must stay < 32, or samples are lost. |
| M5 | Memory | Stats `freeHeap`, `minFreeHeap` | `ESP.getFreeHeap()`, `ESP.getMinFreeHeap()` |
| M6 | BLE round-trip time | Web app (ping `P<n>` → `PONG`) | `performance.now()` on the phone, every 5 s. One-way ≈ RTT/2. |
| M7 | BLE packet loss | Data `seq` gaps | Counted by the web app and by the analyzer |
| M8 | Phone → gateway latency, end-to-end loss | Node-RED `roseguard-data.csv` (`relayLatencyMs`, `gatewayLossPct`) | Gateway timestamp − relay timestamp. Valid when phone and gateway share a clock (same machine), otherwise NTP-synced. |
| M9 | Alert detection latency | Alert `latencyMs` (on-device) + analyzer | Condition onset → alert raised (on device). In simulation, also scenario phase start → alert. |
| M10 | Alert sensitivity / false alerts | Analyzer, simulated ground truth | `SIMULATE=1` scenario: desaturation and tachycardia must alert; the motion phase must not. |
| M11 | HR / SpO2 accuracy | Manual paired readings vs. reference oximeter | MAE, bias, limits of agreement (Bland–Altman) |
| M12 | Artifact rejection | Stats `beatsOk` / `beatsRejected`, data `artifactFlags` | Share of beats rejected, time flagged as motion, at rest vs. moving |

## 3. Test procedures

### T1: Simulated scenario (reproducible alert test)
1. In `firmware/RoseGuardEdgeNode/config.h` set `#define SIMULATE 1`, then upload.
2. Open the Serial Monitor at 115200 baud and let it run for at least 2 full
   scenarios (≥ 6 min). Copy the output to `logs/sim-serial.txt`.
3. `node tools/analyze-session.mjs logs/sim-serial.txt`

Scenario (repeats every 160 s): normal 75 bpm / 97 % → **desaturation to 86 %**
(30–70 s) → recovery → **tachycardia 135 bpm** (90–130 s) → **motion artifact**
(130–145 s, ±20 % baseline jumps) → normal.

### T2: Real sensor at rest (accuracy + real-time behaviour)
1. `SIMULATE 0`, upload, connect the web app, start Node-RED.
2. Sit still, with the finger on the sensor and the reference oximeter on the
   other hand. Run for 10 min.
3. Every 30 s, note the device HR/SpO2 and the reference values (20 pairs).
4. Export the session CSV from the dashboard and keep the Node-RED CSV files.

### T3: Motion
As T2, but move the hand / tap the sensor for 10 × 10 s bursts. Report the
time flagged as motion, the rejected beats, and whether any alert was raised
(expected: none).

### T4: Real anomaly (safe protocol)
* **Tachycardia:** light exercise (e.g. 1–2 min stair climbing) until HR > 120.
  Log when the HR reached the threshold and when the alert fired.
* **SpO2:** do **not** induce hypoxia. A short breath-hold of 20–30 s rarely
  goes below 92 % in healthy people. Report honestly if no desaturation
  occurred; the SpO2 rule is then validated by T1.

### T5: Link
Walk away from the phone in 1 m steps and report the RTT and packet loss per
distance. Note the distance at which the gateway watchdog fires.

## 4. Results

### 4.1 Edge node real-time performance (T2)
_Paste the "Edge node real-time performance" table._

| Metric | Mean | Worst |
|---|---|---|
| Sample rate (Hz) | TBD | TBD |
| DSP time per sample (µs) | TBD | TBD |
| Main loop period (ms) | TBD | TBD |
| MAX30102 FIFO depth (of 32) | TBD | TBD |
| Free heap (kB) | TBD | TBD |

Flash / RAM usage from the Arduino IDE build output: _TBD bytes program
storage, TBD bytes dynamic memory_.

### 4.2 BLE link (T2, T5)

**Measured end-to-end chain test, 12 Dec 2026** (firmware `SIMULATE=1`;
ESP32 → BLE → web app in a Chromium browser on a Windows 11 laptop →
Node-RED on the same laptop). The board was USB-powered from the laptop,
so it was within cable length. Logs: `logs/app-session.csv` (web-app export),
`logs/nodered-data.csv`, `logs/nodered-alerts.csv`.

| Hop | Metric | Result |
|---|---|---|
| ESP32 ↔ browser (BLE) | Round-trip time, 68 pings | mean 94.3 ms, SD 20.5, p50 90.2, p95 123.2, max 185.9 ms |
| ESP32 → browser (BLE) | One-way estimate (RTT / 2) | ≈ 47 ms |
| ESP32 → browser (BLE) | Packet loss, 330 data packets over 5.7 min | 0 (0.00 %) |
| Browser → Node-RED (HTTP) | Relay latency, 351 packets | mean 3.1 ms, p50 3, p95 4, max 19 ms |
| ESP32 → Node-RED (end to end) | Packet loss (device seq 841–1191) | 0 (0.00 %) |
| ESP32 → Node-RED (end to end) | Alerts delivered | 10/10 events logged at the gateway (5 raised, 5 cleared) |

The BLE RTT includes the ESP32 main-loop delay before the ping reply is sent
(loop period ≈ 6 ms; longer while an alarm sound plays). This explains the
max of 186 ms.

During the same run, the edge node again detected every scenario anomaly at
the expected latency (SpO2 low: 10.1 s onset → alert, 3×; HR high: 15.2 s,
2× in the app log plus 1 more at the gateway), with no alert during the
motion phases. Device stats: 25.0 Hz mean sample rate (22.0 worst window),
DSP 3 µs / sample (17 µs max), free heap 117 kB (min 115 kB), 3.8 % of
beats rejected.

Range test (T5), still to do:

| Distance | RTT mean (ms) | RTT p95 (ms) | Packet loss (%) |
|---|---|---|---|
| USB cable length (above) | 94.3 | 123.2 | 0.00 |
| 3 m | TBD | TBD | TBD |
| 6 m | TBD | TBD | TBD |

Range test needs the board on battery / power bank.

### 4.3 Alert performance
**Design values** (from the configuration, not measured):
alert latency ≥ persistence window (SpO2 10 s, HR 15 s) plus the smoothing
lag of the HR/SpO2 averages (EMA α = 0.1 per beat ≈ 10 beats), evaluated at
1 Hz.

**Measured (T1, simulation), 12 Dec 2026.** ESP32 Dev Module, Arduino-ESP32
core 3.3.7, firmware `38b98d8` built with `SIMULATE=1`. Serial log of 6.0 min
(349 data packets, 2¼ scenario cycles): `logs/sim-serial.txt`, analysed with
`tools/analyze-session.mjs`.

Alert events:

| Device time (s) | Alert | Event | Level | Value | Onset → alert (s) |
|---|---|---|---|---|---|
| 313.8 | HR high | cleared | - | 110 bpm | - |
| 366.3 | SpO2 low | raised | critical | 86 % | 10.1 |
| 395.9 | SpO2 low | cleared | - | 96 % | - |
| 434.3 | HR high | raised | warning | 135 bpm | 15.2 |
| 473.1 | HR high | cleared | - | 114 bpm | - |
| 526.6 | SpO2 low | raised | critical | 86 % | 10.1 |
| 555.2 | SpO2 low | cleared | - | 96 % | - |
| 593.6 | HR high | raised | warning | 135 bpm | 15.2 |
| 633.4 | HR high | cleared | - | 114 bpm | - |

(The first event clears an HR alert raised in the cycle before the recording
started.)

Detection against the simulated ground truth:

| Phase | Starts at (s) | Expected alert | Detected | Phase start → alert (s) |
|---|---|---|---|---|
| desaturation | 350 | SpO2 low | yes | 16.2 |
| tachycardia | 410 | HR high | yes | 24.2 |
| desaturation | 510 | SpO2 low | yes | 16.2 |
| tachycardia | 570 | HR high | yes | 23.2 |

* **Sensitivity:** 4/4 anomaly episodes detected. **False alerts:** 0.
  **Motion-artifact episodes:** 3, with 0 alerts raised during them.
* **Latency breakdown:** phase start → alert = smoothing lag (≈ 6 s for SpO2,
  ≈ 8–9 s for HR, until the average crosses the threshold) + persistence
  window (10.1 s / 15.2 s measured on the device, against 10 s / 15 s
  configured; the extra ≈ 0.1–0.2 s comes from the 1 Hz evaluation).
* **Repeatability:** the two cycles gave the same latencies to within 1 s.
* **Every alert cleared** once the value was back past the hysteresis margin.
* **HR during motion:** during the motion phase the HR estimate stays frozen
  at its last valid value (135 bpm), because artifact beats are rejected.
  The HR-high alert therefore stays latched through the motion phase and
  clears ≈ 20 s after it, as the average converges back to 75 bpm.

Edge-node performance during the same run (simulation; the MAX30102 FIFO is
not used, so FIFO depth is not meaningful here):

| Metric | Mean | Worst |
|---|---|---|
| Sample rate (Hz) | 25.0 | 23.2 |
| DSP time per sample (µs) | 3 | 13 |
| Main loop period (ms) | 5.95 | 633 |
| Free heap (kB) | 121 | 121 (min ever 121) |

Beats accepted / rejected by the artifact filter: 858 / 33 (3.7 %), mostly
at the 75 → 135 bpm step, until the IBI median adapts. 0 packets lost out of
349. The worst-case loop time (633 ms) is the blocking critical-alarm sound
pattern. It is below the 1.28 s that would overflow the sensor FIFO; this
must be confirmed with the real sensor (T2, metric M4).

**Measured (T4, real):** _TBD._

### 4.4 Accuracy vs. reference (T2)
| Signal | N pairs | MAE | Bias (mean diff) | Limits of agreement (±1.96 SD) |
|---|---|---|---|---|
| HR (bpm) | TBD | TBD | TBD | TBD |
| SpO2 (%) | TBD | TBD | TBD | TBD |

Note: the SpO2 calibration contains an empirical offset (`SPO2_OFFSET = 12`)
for the MAX30102 clone used. Report it, and its effect on the bias, here.

### 4.5 Artifact removal (T2 vs. T3)
| Condition | Beats rejected (%) | Time flagged motion (%) | Mean quality | False alerts |
|---|---|---|---|---|
| At rest | TBD | TBD | TBD | TBD |
| With motion | TBD | TBD | TBD | TBD |

## 5. Discussion (to write)
* Is the DSP well within its real-time budget (40 ms per sample)?
* Do the blocking buzzer patterns endanger the FIFO (M4)?
* Trade-off between alert latency and false alarms (persistence, gating).
* Limits: clone-sensor calibration, finger-clip vs. wrist placement, no
  medical-grade validation.
* Future work: small on-device classifier (normal / artifact / anomaly) on
  the features already computed (HR, IBI variability, PI, quality); a
  power-consumption measurement.
