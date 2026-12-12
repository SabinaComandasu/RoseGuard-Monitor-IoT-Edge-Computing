#pragma once
// =====================================================================
//  RoseGuard Edge Node - configuration
//  All tunable thresholds of the on-device alert logic and the
//  artifact-removal stage live here so they can be documented and
//  changed in one place.
// =====================================================================

// ---------- Build options ----------
// 1 = feed the DSP pipeline with a synthetic PPG signal (no MAX30102 needed).
//     Used to measure alert latency and artifact rejection reproducibly.
#ifndef SIMULATE
#define SIMULATE 0
#endif

// ---------- Alert thresholds (rule-based) ----------
#define SPO2_WARN          92     // %  - below -> warning
#define SPO2_CRIT          88     // %  - below -> critical
#define HR_HIGH_WARN       120    // bpm - above -> tachycardia warning
#define HR_HIGH_CRIT       150    // bpm - above -> tachycardia critical
#define HR_LOW_WARN        50     // bpm - below -> bradycardia warning
#define HR_LOW_CRIT        40     // bpm - below -> bradycardia critical

// A condition must hold continuously this long before an alert is raised
#define SPO2_PERSIST_MS    10000UL
#define HR_PERSIST_MS      15000UL

// Hysteresis: an active alert clears only when the value is back
// inside the normal range by this margin
#define SPO2_CLEAR_MARGIN  2
#define HR_CLEAR_MARGIN    5

// Alerts are neither raised nor cleared while signal quality is below this
#define MIN_QUALITY_FOR_ALERT 60

// Repeat the local buzzer pattern while an alert is active
#define ALERT_REPEAT_MS    5000UL

// ---------- Artifact removal ----------
#define ADC_SATURATION      262000UL  // 18-bit ADC full scale is 262143
#define MOTION_DC_JUMP      0.08f     // |raw - baseline| / baseline above this = motion
#define MOTION_HOLD_MS      2000UL    // ignore beats this long after motion
#define IBI_BUFFER          8         // inter-beat intervals kept for the median
#define IBI_MAX_DEVIATION   0.25f     // reject beat if IBI differs >25% from median
#define MIN_PERFUSION_PCT   0.15f     // perfusion index below this = weak signal
#define NO_BEAT_TIMEOUT_MS  3000UL    // no accepted beat for this long = poor signal
#define SPO2_OUTLIER_PCT    6.0f      // single SpO2 estimate further than this is ignored
#define SPO2_OUTLIER_RESEED 5         // ...unless this many in a row disagree (re-seed)

// ---------- Timing ----------
#define BLE_DATA_PERIOD_MS  1000UL
#define BLE_STATS_PERIOD_MS 5000UL
#define OLED_PERIOD_MS      300UL
#define MLX_PERIOD_MS       1000UL
