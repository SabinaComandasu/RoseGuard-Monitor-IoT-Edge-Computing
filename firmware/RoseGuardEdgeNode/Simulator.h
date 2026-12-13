#pragma once
// =====================================================================
//  Simulator - synthetic MAX30102 RED/IR stream (enabled with SIMULATE=1)
//
//  Produces a 25 Hz PPG-like signal (same effective rate as the real
//  sensor config: 100 sps with 4-sample averaging) following a fixed
//  scenario, so alert latency and artifact rejection can be measured
//  reproducibly. The scenario repeats every SCENARIO_LEN_MS.
//
//   t [s]     phase                    HR   SpO2 target
//   0  - 30   normal                   75   96
//   30 - 70   desaturation             75   86   -> SPO2_LOW critical
//   70 - 90   recovery                 75   96   -> clears
//   90 - 130  tachycardia              135  96   -> HR_HIGH warning
//   130- 145  motion artifact          75   96   (baseline jumps, must NOT alert)
//   145- 160  normal                   75   96
// =====================================================================
#include <Arduino.h>
#include <math.h>
#include "config.h"

class Simulator {
public:
  static const unsigned long SAMPLE_PERIOD_MS = 40;   // 25 Hz
  static const unsigned long SCENARIO_LEN_MS  = 160000;

  // Fills red/ir if a new sample is due; returns false otherwise.
  bool next(unsigned long now, uint32_t &red, uint32_t &ir) {
    if (now - lastSampleMs < SAMPLE_PERIOD_MS) return false;
    lastSampleMs += SAMPLE_PERIOD_MS;
    if (now - lastSampleMs > 1000) lastSampleMs = now;   // resync after long blocking calls

    float t = (lastSampleMs % SCENARIO_LEN_MS) / 1000.0f;
    float bpm = 75, r = R_97;
    bool motion = false;
    if      (t >= 30 && t < 70)  r = R_86;
    else if (t >= 90 && t < 130) bpm = 135;
    else if (t >= 130 && t < 145) motion = true;

    phase += 2.0f * PI * (bpm / 60.0f) * (SAMPLE_PERIOD_MS / 1000.0f);
    if (phase > 2.0f * PI) phase -= 2.0f * PI;
    // fundamental + 2nd harmonic gives a steep systolic upstroke like a real PPG
    float pulse = sinf(phase) + 0.35f * sinf(2.0f * phase);

    float irDC = 110000.0f, redDC = 95000.0f;
    float irAC = IR_AC_FRACTION * irDC;
    float redAC = r * IR_AC_FRACTION * redDC;
    float noise = (random(-100, 101) / 100.0f) * 40.0f;
    float jump = 0;
    if (motion && (random(0, 100) < 12)) jump = (random(0, 2) ? 1 : -1) * 0.2f * irDC;

    ir  = (uint32_t)(irDC  + irAC  * pulse + noise + jump);
    red = (uint32_t)(redDC + redAC * pulse + noise + jump * 0.85f);
    return true;
  }

  // Ground truth for the current scenario phase (for logs / report)
  const char *phaseName(unsigned long now) const {
    float t = (now % SCENARIO_LEN_MS) / 1000.0f;
    if (t < 30)  return "normal";
    if (t < 70)  return "desaturation";
    if (t < 90)  return "recovery";
    if (t < 130) return "tachycardia";
    if (t < 145) return "motion";
    return "normal";
  }

private:
  // R that the firmware's calibration curve (config.h SPO2_OFFSET) maps to
  // the given SpO2: solve -45.06 R^2 + 30.354 R + 94.845 + SPO2_OFFSET = s,
  // descending branch (larger root), the physiological side of the curve.
  static float rForSpo2(float s) {
    float c = 94.845f + SPO2_OFFSET - s;
    return (30.354f + sqrtf(30.354f * 30.354f + 4.0f * 45.06f * c)) / (2.0f * 45.06f);
  }
  const float R_97 = rForSpo2(96.0f);   // curve peaks at ~97.7 % with offset -2.3, so use 96 as "normal"
  const float R_86 = rForSpo2(86.0f);
  static constexpr float IR_AC_FRACTION = 0.01f;   // 1 % perfusion

  unsigned long lastSampleMs = 0;
  float phase = 0;
};
