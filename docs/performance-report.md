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
| Distance | RTT mean (ms) | RTT p95 (ms) | Packet loss (%) |
|---|---|---|---|
| 0.5 m | TBD | TBD | TBD |
| 3 m | TBD | TBD | TBD |
| 6 m | TBD | TBD | TBD |

Phone → Node-RED latency p50 / p95: _TBD / TBD ms_.

### 4.3 Alert performance
**Design values** (from the configuration, not measured):
alert latency ≥ persistence window (SpO2 10 s, HR 15 s) plus the smoothing
lag of the HR/SpO2 averages (EMA α = 0.1 per beat ≈ 10 beats), evaluated at
1 Hz.

**Measured (T1, simulation):** _paste the "Alerts" and "Alert correctness"
tables._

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
