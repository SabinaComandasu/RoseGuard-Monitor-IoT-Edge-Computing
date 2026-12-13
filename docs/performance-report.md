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

**Measured, real sensor at rest, 12 Dec 2026, 17:43–17:53** (10.5 min, 626
data packets). Firmware `SIMULATE=0`; LED current 12.6 mA (`0x3F`); ADC range
8192 nA. Finger held on the sensor with an elastic band. Log:
`logs/real-rest-serial.txt`.

| Metric | Mean | Worst |
|---|---|---|
| Sample rate (Hz) | 25.9 | 25.6 |
| DSP time per sample (µs) | 3 | 24 |
| Main loop period (ms) | 7.2 | 76 |
| MAX30102 FIFO depth (of 32) | 2 | 2 |
| Free heap (kB) | 121 | 121 |

* **Real-time budget:** a new sample arrives every ≈ 39 ms; the DSP needs
  3 µs on average (24 µs worst), i.e. < 0.1 % of the budget.
* **FIFO head-room:** at most 2 of 32 slots were used, so no samples were
  lost. No alarm sounded in this session; the worst loop with an alarm
  (634 ms, T1) corresponds to ≈ 16 samples, which still fits the FIFO.
* **Sensor setup findings:**
  - At the original 7.2 mA LED current the pulse signal was weak (quality
    30–40, implausible HR values).
  - At 12.6 mA with the 4096 nA ADC range, the IR channel saturated
    (raw = 262143, correctly flagged as an artifact).
  - The final setting (12.6 mA, 8192 nA range) gives IR ≈ 134 000 and
    RED ≈ 105 000 counts.
  - The largest single improvement came from fixing the finger with an
    elastic band (steady, light pressure).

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
was confirmed with the real sensor in T4 (FIFO peak 15 of 32 while the alarm sounded).

**Measured (T4, real: exercise-induced tachycardia), 13 Dec 2026.**
* **Protocol:** about 3 min of exercise, then seated, finger on the sensor
  (elastic band) at ≈ 10:24:55, reference oximeter on the other hand.
* **Reference readings:** every 30 s, 10:25:00–10:30:00, 11 readings.
* **Firmware:** with the fixes of 4.4b.
* **Logs:** `logs/exercise-serial.txt`, `logs/reference-readings-exercise.csv`.

| Time | Event | Device HR | Reference HR |
|---|---|---|---|
| 10:24:55 | finger placed (first packet with finger detected) | – | – |
| 10:25:00 | first valid HR estimate, already > 120 bpm | 152 | 148 |
| **10:25:13.9** | **HR-high warning raised**, on-device onset → alert 15.1 s | 147 | – |
| 10:28:00 | reference HR first below the 120 bpm threshold | 117 | 117 |
| 10:27:28–10:29:05 | device HR at 117–121 bpm, inside the hysteresis band (116–120): alert kept active | – | 116–121 |
| **10:29:57.6** | **HR-high cleared** at 115 bpm (≤ 120 − 5) | 115 | 115 (10:29:30) |

* **Alert timing:**
  - The alert fired 15.1 s after the condition first held on the device.
    This is the configured 15 s persistence; the HR average was above
    threshold from its first valid value.
  - It fired ≈ 19 s after the finger was placed.
  - The local buzzer and OLED alert worked without a phone.
* **Clearing:**
  - Hysteresis did its job: while HR hovered just under 120 bpm, the alert
    did not toggle on and off.
  - It cleared ≈ 27 s after the reference HR reached 115 bpm. That delay is
    the HR averaging lag plus the 1 Hz rule evaluation.
* **HR accuracy at elevated HR** (112–148 bpm reference, 11 pairs): MAE
  2.7 bpm, bias +2.4 bpm, SD 2.3, 95 % limits −2.1 … +6.9. With quality ≥ 60
  (9 pairs): MAE 2.2, bias +1.8.
* **SpO2 during recovery:**
  - Device 97 % against reference 97–99 % in 10 of 11 pairs.
  - The device never exceeds ≈ 97.7 % with the offset-only calibration (see
    4.4b), so it under-reads when the reference shows 98–99 %.
  - The first reading (91 % at 10:25:00, 5 s after finger placement) is the
    SpO2 average still seeding.
* **Signal:**
  - Quality ≥ 60 for 90 % of the time, mean 81.6.
  - Motion flagged 1 % of the time.
  - 20.7 % of beats rejected (80 of 386).
  - Quality dipped to 40 repeatedly during the first minutes of recovery,
    from heavy breathing and arm movement.
* **Real-time behaviour while the alarm sounds** (the missing measurement
  for M4):
  - Worst main-loop period: 584 ms, the repeating warning pattern.
  - MAX30102 FIFO peaked at **15 of 32** samples, so no samples were lost.
  - This confirms the blocking alarm patterns stay within the sensor's
    buffer.

### 4.4 Accuracy vs. reference (T2)

Same session as 4.1. One subject at rest, seated. Reference: a commercial
fingertip pulse oximeter on the other hand, read every 30 s (21 readings,
17:43:00–17:53:00, `logs/reference-readings.csv`). Each reading is paired with
the device packet closest in time (≤ 2 s). Computed with
`node tools/compare-reference.mjs logs/real-rest-serial.txt logs/reference-readings.csv`.

| Signal | N pairs | MAE | Bias (device − ref) | SD | 95 % limits of agreement | RMSE |
|---|---|---|---|---|---|---|
| HR (bpm), all pairs | 21 | 4.6 | −0.3 | 7.7 | −15.3 … 14.8 | 7.5 |
| HR (bpm), excluding 2 outliers* | 19 | 2.8 | −2.6 | 2.6 | −7.6 … 2.4 | – |
| SpO2 (%), firmware as built (`SPO2_OFFSET = 12`) | 21 | 3.6 | +3.6 | 0.7 | +2.2 … +5.1 | 3.7 |
| SpO2 (%), recalibrated offset, leave-one-out | 21 | 1.2 | 0.0 | 1.4 | −2.8 … 2.8 | 1.4 |

\* Two device readings (121 bpm at 17:49:30, 102 bpm at 17:52:00) were far
from the reference (97 and 83 bpm). Both had quality = 60, exactly at the
gating threshold. The 17:52:00 one also had an unusually high perfusion index
(0.96 %), consistent with a pressure change. They are not removed from the
"all pairs" row.

**HR: systematic −2.9 % bias, explained.**
* The firmware timestamps samples assuming exactly 25.0 Hz (40 ms per sample).
* The MAX30102's internal oscillator was measured at **25.9 Hz** (range
  25.6–26.2, from the on-device sample counter, metric M1).
* Every inter-beat interval is therefore over-estimated by ≈ 3.5 %, and HR
  under-estimated by the same amount.
* The measured bias without outliers is −2.6 bpm (−2.9 %), in line with this.
* Fix: derive the sample period from the measured sample rate instead of a
  constant (implemented and re-checked in 4.4b).

**SpO2: calibration offset.**
* With the original empirical offset (+12) the device read 100 % for the whole
  session (clamped), while the reference read 95–98 %.
* The measured ratio of ratios was R = 0.34–0.63 (mean 0.48).
* Keeping the firmware curve shape and fitting only the offset gives
  **`SPO2_OFFSET = −2.3`**, and a leave-one-out MAE of 1.2 %.
* Limits: one subject, a narrow reference range (95–98 %), and a consumer
  reference device. Only the offset can be identified; the slope cannot. This
  is a sensor-specific calibration, not a clinical validation.

### 4.4b Re-check after the two fixes (T2b)

Both findings of 4.4 were fixed in the firmware:
1. **Measured sample period.** The firmware counts samples drained from the
   FIFO per 10 s wall-clock window, discards windows containing a loop stall
   > 200 ms, and smooths the result (EMA, α = 0.3). The beat timing advances
   by this measured period instead of a fixed 40 ms.
2. **`SPO2_OFFSET = −2.3`**, the value fitted in 4.4.

The same protocol was then repeated on an independent session: same subject
and setup, 13 Dec 2026, 10:14:30–10:19:30, 11 reference readings every 30 s.
Logs: `logs/real-rest-after-serial.txt`, `logs/reference-readings-after.csv`.

**Measured sample rate.** 40 consecutive estimates, all between 25.85 and
25.89 Hz, matching the 25.9 Hz measured on 12 Dec.

| Signal | Session | N | MAE | Bias (device − ref) | SD | 95 % limits of agreement |
|---|---|---|---|---|---|---|
| HR (bpm) | before fixes (12 Dec), all pairs | 21 | 4.6 | −0.3 | 7.7 | −15.3 … 14.8 |
| HR (bpm) | before fixes, without 2 outliers | 19 | 2.8 | −2.6 | 2.6 | −7.6 … 2.4 |
| HR (bpm) | **after fixes (13 Dec), all pairs** | 11 | **2.3** | **+1.7** | 3.1 | −4.4 … 7.9 |
| SpO2 (%) | before fixes (offset +12) | 21 | 3.6 | +3.6 | 0.7 | +2.2 … +5.1 |
| SpO2 (%) | **after fixes (offset −2.3)** | 11 | **0.9** | **+0.7** | 0.6 | −0.5 … +2.0 |

* **SpO2:** the device read 97–98 % against a reference of 96–98 %.
  - The offset was fitted on the 12 Dec data and tested on this new session,
    so this is an out-of-sample check.
  - The remaining +0.7 % bias is within the reference oximeter's own
    resolution (1 %).
  - With offset −2.3 the calibration curve peaks at ≈ 97.7 %, so the device
    cannot report 98–100 %. Fixing this needs a slope calibration over a
    wider SpO2 range (see Discussion).
* **HR:** the systematic −2.9 % under-reading is gone.
  - 9 of 11 pairs agree within ±3 bpm.
  - The two larger differences (+8 and +7 bpm) are single readings during
    a period of higher beat rejection.
  - The subject's HR in this session was 100–105 bpm, against 83–97 on
    12 Dec, so the two sessions are not identical conditions.
* **Signal and real-time behaviour** (same window):
  - Mean quality 87.5; quality ≥ 60 for 89 % of the time; mean PI 0.62 %.
  - 0 % motion, 0 packets lost.
  - 17.3 % of beats rejected (79 of 457).
  - DSP 4 µs per sample (18 µs max), FIFO max 2 of 32, free heap 121 kB.

### 4.5 Artifact removal (T2 vs. T3)

| Condition | Beats rejected (%) | Time flagged motion (%) | Time quality ≥ 60 (%) | Mean quality | False alerts |
|---|---|---|---|---|---|
| At rest (T2, 12 Dec 17:43–17:53) | 22.8 (166 of 728) | 1.2 | 84.2 | 82.4 | 0 |
| At rest (T2b, 13 Dec 10:14–10:19, after fixes) | 17.3 (79 of 457) | 0.0 | 89.0 | 87.5 | 0 |
| With motion (T3, 13 Dec 10:32–10:39, whole session) | 23.6 (72 of 305) | 42.9 | 48.0 | 52.0 | 0 |

At rest, about one beat in five is rejected by the IBI-median check. This is
expected at the low perfusion of this setup (mean PI 0.34 %, a mean-absolute
AC/DC measure), where dicrotic notches and noise sometimes pass the peak
detector. The rejection stops them from entering the HR average.

**T3, motion test (13 Dec 2026, 10:32:30–10:39:30, 417 s, firmware with the
4.4b fixes).**
* **Protocol:** finger fixed with the elastic band; ≈ 15–30 s still
  alternating with 10–20 s of deliberate movement (tapping the sensor,
  wiggling, shaking the hand), 14 movement bursts in total.
* **Log:** `logs/motion-serial.txt`.

| | Still (238 s) | Motion flagged (179 s) |
|---|---|---|
| Mean signal quality | 79.8 | 15.0 |
| Time with quality ≥ 60 (alerts enabled) | 84.0 % | 0 % |
| HR estimate outside 50–120 bpm | 11 s (see below) | 0 s |
| Alerts raised | 0 | 0 |

* **Detection:** every movement burst was detected as motion, from the
  first second of the burst, and cleared 2 s after it ended (the configured
  hold). During motion, quality fell to ≈ 15. That freezes the alert rules
  and keeps the HR average from being updated, so the displayed HR stayed in
  104–116 bpm.
* **No false alerts** were raised during the test.
* **Weakness found:**
  - Right after the longest early burst (17 s, 10:33:08–10:33:24) the HR
    estimate jumped to 194 bpm with quality 100.
  - It then decayed through 182, 168, … to 122 bpm over 11 s.
  - A 596 ms loop stall in the same window (the "finger placed" sound) shows
    the finger detection had dropped out and re-acquired during the burst.
  - On re-acquisition, the HR average and the IBI history are reset. The
    first accepted beat then seeds the average directly, with no median
    check (fewer than 4 IBIs stored), so one short interval at the end of
    the movement became 194 bpm.
  - The alert did **not** fire because the 11 s were shorter than the 15 s
    persistence window. The margin was only 4 s, so the persistence window
    prevented a false alarm here, not the artifact filter.
* **Fix (proposed):**
  - After a finger acquisition, require a warm-up (e.g. ≥ 4 accepted beats
    with a consistent IBI median) before HR is reported and used by the
    alert rules.
  - Seed the HR average from the median of those beats instead of the
    first one.

## 5. Discussion (to write)
* Is the DSP well within its real-time budget (40 ms per sample)?
* Do the blocking buzzer patterns endanger the FIFO (M4)?
* Trade-off between alert latency and false alarms (persistence, gating).
* Limits: clone-sensor calibration, finger-clip vs. wrist placement, no
  medical-grade validation.
* Future work: small on-device classifier (normal / artifact / anomaly) on
  the features already computed (HR, IBI variability, PI, quality); a
  power-consumption measurement.
