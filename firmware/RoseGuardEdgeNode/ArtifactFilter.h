#pragma once
// =====================================================================
//  ArtifactFilter - artifact detection and signal-quality index (SQI)
//
//  Per sample : ADC saturation, motion (sudden baseline jumps)
//  Per beat   : inter-beat-interval (IBI) plausibility vs. running median
//  Per window : perfusion index, beat rejection ratio, beat timeout
//
//  The resulting quality score (0..100) gates both the vital-sign
//  averaging and the alert engine.
// =====================================================================
#include <Arduino.h>
#include <math.h>
#include "config.h"

enum ArtifactFlags : uint8_t {
  ART_MOTION        = 1 << 0,
  ART_SATURATED     = 1 << 1,
  ART_LOW_PERFUSION = 1 << 2,
  ART_NO_BEAT       = 1 << 3,
};

class ArtifactFilter {
public:
  void reset() {
    motionUntil = 0;
    saturatedUntil = 0;
    ibiCount = 0;
    ibiHead = 0;
    beatsAccepted = beatsRejected = 0;
    lastAcceptedBeat = 0;
    perfusionPct = 0;
  }

  // Called for every raw sample. Returns true if the sample is usable.
  bool checkSample(uint32_t redRaw, uint32_t irRaw, float dcIR, unsigned long now) {
    if (redRaw >= ADC_SATURATION || irRaw >= ADC_SATURATION) {
      saturatedUntil = now + MOTION_HOLD_MS;
      return false;
    }
    if (dcIR > 1000.0f) {
      float jump = fabsf((float)irRaw - dcIR) / dcIR;
      if (jump > MOTION_DC_JUMP) {
        motionUntil = now + MOTION_HOLD_MS;
        return false;
      }
    }
    return !inArtifact(now);
  }

  bool inArtifact(unsigned long now) const {
    return (long)(now - motionUntil) < 0 || (long)(now - saturatedUntil) < 0;
  }

  // Called on every detected peak with its inter-beat interval.
  // Returns true if the beat is physiologically plausible.
  bool checkBeat(unsigned long ibiMs, unsigned long now) {
    bool ok = true;
    if (ibiCount >= 4) {
      float med = median();
      if (fabsf((float)ibiMs - med) > IBI_MAX_DEVIATION * med) ok = false;
    }
    // Always store the interval, so a genuine rate change is learned
    // within a few beats instead of being rejected forever.
    ibi[ibiHead] = ibiMs;
    ibiHead = (ibiHead + 1) % IBI_BUFFER;
    if (ibiCount < IBI_BUFFER) ibiCount++;

    if (ok) { beatsAccepted++; acceptedTotal++; lastAcceptedBeat = now; }
    else    { beatsRejected++; rejectedTotal++; }
    return ok;
  }

  void setPerfusion(float acIR, float dcIR) {
    perfusionPct = (dcIR > 1.0f) ? (acIR / dcIR) * 100.0f : 0.0f;
  }

  // Quality 0..100 over the last window; also resets the beat counters.
  uint8_t computeQuality(bool finger, unsigned long now) {
    flags = 0;
    if (!finger) { beatsAccepted = beatsRejected = 0; return 0; }

    int q = 100;
    if ((long)(now - motionUntil) < 0)    { flags |= ART_MOTION;    q -= 50; }
    if ((long)(now - saturatedUntil) < 0) { flags |= ART_SATURATED; q -= 50; }
    if (perfusionPct < MIN_PERFUSION_PCT) { flags |= ART_LOW_PERFUSION; q -= 30; }
    if (lastAcceptedBeat == 0 || now - lastAcceptedBeat > NO_BEAT_TIMEOUT_MS) {
      flags |= ART_NO_BEAT; q -= 40;
    }
    uint16_t total = beatsAccepted + beatsRejected;
    if (total > 0) q -= (int)(60.0f * beatsRejected / total);
    beatsAccepted = beatsRejected = 0;

    if (q < 0) q = 0;
    return (uint8_t)q;
  }

  uint8_t  lastFlags() const   { return flags; }
  float    perfusion() const   { return perfusionPct; }
  uint32_t totalRejected() const { return rejectedTotal; }
  uint32_t totalAccepted() const { return acceptedTotal; }

private:
  float median() const {
    unsigned long tmp[IBI_BUFFER];
    for (uint8_t i = 0; i < ibiCount; i++) tmp[i] = ibi[i];
    for (uint8_t i = 1; i < ibiCount; i++) {           // insertion sort, n <= 8
      unsigned long v = tmp[i]; int j = i - 1;
      while (j >= 0 && tmp[j] > v) { tmp[j + 1] = tmp[j]; j--; }
      tmp[j + 1] = v;
    }
    return (ibiCount % 2) ? tmp[ibiCount / 2]
                          : 0.5f * (tmp[ibiCount / 2 - 1] + tmp[ibiCount / 2]);
  }

  unsigned long ibi[IBI_BUFFER] = {0};
  uint8_t  ibiCount = 0, ibiHead = 0;
  uint16_t beatsAccepted = 0, beatsRejected = 0;
  uint32_t rejectedTotal = 0, acceptedTotal = 0;
  unsigned long motionUntil = 0, saturatedUntil = 0, lastAcceptedBeat = 0;
  float    perfusionPct = 0;
  uint8_t  flags = 0;
};
