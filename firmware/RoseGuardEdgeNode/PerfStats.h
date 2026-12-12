#pragma once
// =====================================================================
//  PerfStats - real-time performance instrumentation
//  Collected over a reporting window (BLE_STATS_PERIOD_MS) and sent on
//  the STATS characteristic + serial, then reset.
// =====================================================================
#include <Arduino.h>

class PerfStats {
public:
  void addSample(uint32_t procUs) {
    samples++;
    procSumUs += procUs;
    if (procUs > procMaxUs) procMaxUs = procUs;
  }
  void addLoop(uint32_t loopUs) {
    loops++;
    loopSumUs += loopUs;
    if (loopUs > loopMaxUs) loopMaxUs = loopUs;
  }
  void addFifoDepth(int depth) { if (depth > fifoMax) fifoMax = depth; }
  void addNotify() { notifies++; }

  // "S,uptimeMs,samplesPerSec,procAvgUs,procMaxUs,loopAvgUs,loopMaxUs,fifoMax,freeHeap,minFreeHeap,notifies,beatsOk,beatsRejected"
  int format(char *buf, size_t len, unsigned long now, uint32_t beatsOk, uint32_t beatsRej) {
    float secs = (now - windowStart) / 1000.0f;
    if (secs <= 0) secs = 1;
    int n = snprintf(buf, len, "S,%lu,%.1f,%lu,%lu,%lu,%lu,%d,%lu,%lu,%lu,%lu,%lu",
      now,
      samples / secs,
      samples ? (unsigned long)(procSumUs / samples) : 0UL,
      (unsigned long)procMaxUs,
      loops ? (unsigned long)(loopSumUs / loops) : 0UL,
      (unsigned long)loopMaxUs,
      fifoMax,
      (unsigned long)ESP.getFreeHeap(),
      (unsigned long)ESP.getMinFreeHeap(),
      (unsigned long)notifies,
      (unsigned long)beatsOk,
      (unsigned long)beatsRej);
    reset(now);
    return n;
  }

  void reset(unsigned long now) {
    windowStart = now;
    samples = loops = notifies = 0;
    procSumUs = loopSumUs = 0;
    procMaxUs = loopMaxUs = 0;
    fifoMax = 0;
  }

private:
  unsigned long windowStart = 0;
  uint32_t samples = 0, loops = 0, notifies = 0;
  uint64_t procSumUs = 0, loopSumUs = 0;
  uint32_t procMaxUs = 0, loopMaxUs = 0;
  int fifoMax = 0;
};
