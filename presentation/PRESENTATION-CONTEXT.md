# RoseGuard presentation: briefing

Everything needed to answer questions before and during the presentation.
Source of truth for numbers: `docs/performance-report.md` (sections 4 and 5).
Saved 13 Dec 2026.

## The assignment (spec 2.7 "Health Monitoring Edge Node")
Wearable HR/SpO2 monitoring with on-device anomaly alerts and BLE relay.
Edge part: rule-based thresholds + artifact removal. Stack: ESP32 + MAX30102, BLE, Node-RED.
Deliverables: prototype, alert logic, real-time performance report.

## Files
| What | Where |
|---|---|
| Presentation (latest) | `presentation\RoseGuard-Edge-Node-v8.pptx` (31 slides, speaker notes = script) |
| Speaker script, chat-bubble PDF | `presentation\RoseGuard-Speaker-Script-v3.pdf` |
| Script text (edit, then rebuild) | `presentation\script.cjs`; generators `build.cjs` (deck) and `chatpdf.cjs` (PDF) |
| Performance report | `docs\performance-report.md` |
| App package for the colleague | `dist-windows\RoseGuard-Windows.zip` (build: `tools\package-windows.ps1`) |
| Media used | video `Downloads\IMG_5996.MOV`, photo `Downloads\IMG_6001.jpg`, Node-RED screenshot, dashboard screenshot |

Older decks (v2–v7, unnumbered) are superseded. The presentation folder is not in git (personal photos).

## Who says what (about 15:00, plain "simple words" script)
- **Andra:** slides 1–3, the intro (1:33). Ends with "Sabina will now show you the device."
- **Sabina:** slides 4–25: device, alarms, all tests and samples (10:38). Sabina holds the device.
- **Andra:** slides 26–31: speed, accuracy fixes, artifact removal, discussion, conclusion (2:47).

Sections: 01 Prototype (4–10), 02 Alert logic (11–14), 03 Tests and samples (15–25), 04 Real-time performance (26–29), then discussion (30) and conclusion (31).
Measuring tip on slide 10: use the pad of the finger, not the tip.

## Hardware
- ESP32 Dev Module (dual-core 240 MHz), Arduino core 3.3.7.
- MAX30102 (red + IR PPG): 100 samples/s, 4x averaging, so about 25.9 Hz effective (measured; the datasheet says 25).
- MLX90614 (contact-less IR skin temperature), SSD1306 OLED 128x64, 4 Ω 3 W speaker (local alarm).
- USB power from the laptop. No phone in the setup.
- Flash 1,136,659 B (86 %, mostly the Bluetooth stack); RAM 43,080 B static (13 %).
- OLED messages are Romanian: "Puls", "Oxigen", "Stare: normal", "OXIGEN SCAZUT" (low oxygen),
  "PULS RIDICAT" (high pulse), "PULS SCAZUT" (low pulse), "Miscare" (motion), "Deget: nedetectat" (no finger).

## Data path
Finger → MAX30102 → ESP32 (filtering, beat detection, artifact removal, alert rules, OLED + speaker)
→ BLE GATT (1 service, 3 characteristics: data 1/s, alerts immediately, stats every 5 s)
→ web app in Edge (Web Bluetooth, only relays; also saves readings to the backend)
→ Node-RED (`POST /roseguard`): adds relay latency, detects lost packets, routes by type,
gauges + trend chart, alert pop-up + log, CSV logging, 10 s watchdog.

## Alert logic (firmware `config.h`)
| Rule | Warning | Critical | Must persist | Clears when back past |
|---|---|---|---|---|
| SpO2 low | < 92 % | < 88 % | 10 s | threshold + 2 % |
| HR high (tachycardia) | > 120 bpm | > 150 bpm | 15 s | threshold − 5 bpm |
| HR low (bradycardia) | < 50 bpm | < 40 bpm | 15 s | threshold + 5 bpm |

- Gates: signal quality ≥ 60 (below that the state machines freeze, so motion cannot raise alarms);
  a finger must be detected; an active alert repeats every 5 s; local alarm first (OLED + speaker), then BLE.
- State machine per rule: NORMAL → PENDING (crossed) → ALERT (persisted) → back to NORMAL only past the hysteresis margin.
- Artifact removal: a beat is rejected if its interval differs > 25 % from the median of the last 8;
  a single SpO2 estimate > 6 % off is ignored (re-seeded after 5 in a row); flags for saturation,
  motion, low perfusion and missing beats lower the quality score (0–100).
- SpO2 offset −2.3 (was +12 before the recalibration).

## Tests (12–13 Dec 2026)
| Test | What | Key result |
|---|---|---|
| T1 | Built-in simulator, known ground truth | 4/4 anomalies caught, 0 false alerts, 0 alerts during motion phases, 0 lost packets. On-device latency 10.1 s (SpO2) / 15.2 s (HR); total about 16 s / 23–24 s including the time the average needs to cross the threshold. 9 alert packets. |
| Chain | BLE ping every 5 s + relay to Node-RED | 68 RTT samples, average about 94 ms (≈ 47 ms one way), one spike 186 ms while the loop was busy, 0 packets lost, relay 3 ms, all 10 alert events reached Node-RED. |
| T2 | At rest vs Contec CMS50N, 12 Dec, before the fixes | 21 pairs. HR error 4.6 bpm (reading low), 2 outliers at quality 60, SpO2 stuck at 100 % (reference 95–98). |
| T2b | Same, 13 Dec, after the fixes | 11 pairs. HR error 2.3 bpm (9 of 11 within 3 bpm), SpO2 97 vs 96–98, error 0.9 %. Sample clock measured 25.85–25.89 Hz. |
| T4 | Real tachycardia after about 3 min of exercise | Device 152 vs reference 148; alert after 15.1 s (exactly the window); stayed on without flicker around 120; cleared at 115. 11 pairs, HR error 2.7 bpm; first SpO2 still settling. |
| T3 | Motion: 7 min, 20 s still / 10 s moving | Every burst flagged; mean quality about 80, about 15 while moving; 43 % of the time flagged; 0 false alarms. One spike to 194 bpm when the finger came back (first beat seeded the average); no alarm thanks to the 15 s window, but only 4 s of margin. |

Across real sessions about 1 beat in 5 is rejected at rest (weak fingertip signal).

## The two fixes (between T2 and T2b)
1. HR read low: the sensor clock runs at 25.9 Hz, not 25 Hz, so every beat interval was 3.5 % too long.
   The firmware now measures the real sample rate.
2. SpO2 stuck at 100 %: the offset (+12) was wrong; refitted on the T2 data to −2.3, verified on T2b.
Result: HR error 4.6 → 2.3 bpm, SpO2 error 3.6 → 0.9 %.

## Real-time performance
- New sample every 39 ms; DSP per sample about 3 µs (under 0.1 % of the budget); main loop about 7 ms; heap stable.
- Weak spot: the blocking alarm tone stalls the loop up to 584 ms. The sensor FIFO holds 32 samples
  and peaked at 15, so about 2x margin and nothing lost.

## Known weaknesses / next steps (good answers to "what would you improve?")
- Warm-up after finger placement (show "--" until a few consistent beats): fixes the start-up spike (T3's 194 bpm, and similar 180+/30s values at placement).
- Non-blocking alarm tone.
- Small on-device classifier (the ESP32 has plenty of headroom).
- Battery power.
- Better SpO2 calibration: one subject plus a consumer reference, so this is a calibration, not a medical validation.

## Likely questions, short answers
- **Why rules and not ML?** Explainable, easy to verify against ground truth, no training data needed; the ESP32 has room for a classifier later.
- **Why does the alarm wait 10–15 s?** One bad second is not an emergency; the delay buys zero false alarms (T1, T3).
- **How do you handle motion?** Beat-interval check plus quality score; below 60 the alert logic freezes.
- **How accurate is it?** HR within 2.3 bpm at rest, 2.7 bpm at high HR; SpO2 within 0.9 % (vs Contec CMS50N).
- **Is it real time?** 3 µs of work per 39 ms sample; BLE round trip about 94 ms; alerts are raised on the device, not on the laptop.
- **What does Node-RED do?** Gateway: logs to CSV, shows the dashboard, watches the link (10 s watchdog), raises its own alert if the node goes silent.
- **What happens without the laptop?** The device still measures, decides and beeps on its own.

## Web app / package notes
- The dashboard shows exactly what the device sends (the same values as the OLED).
- AI features use Groq, model `openai/gpt-oss-120b` (the older Llama models were retired).
- Single-user mode: no login screen; default profile Sabina Comandasu.
- The exe package bundles the backend + web app (SQLite), Node.js and Node-RED, the profile and the Groq key.
  Do not run it while the development backend or Node-RED is running (same ports, 5032 and 1880).
