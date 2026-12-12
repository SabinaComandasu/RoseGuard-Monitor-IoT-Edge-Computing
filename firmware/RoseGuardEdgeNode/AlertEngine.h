#pragma once
// =====================================================================
//  AlertEngine - rule-based on-device anomaly detection
//
//  Each rule is a small state machine:
//    NORMAL --(condition holds for PERSIST ms)--> ACTIVE (warning|critical)
//    ACTIVE --(value back past threshold + hysteresis margin)--> NORMAL
//  While signal quality is below MIN_QUALITY_FOR_ALERT the rules are
//  frozen (no new alert, no clearing, pending timers reset), so motion
//  and poor contact do not produce false alarms. Removing the finger
//  clears everything.
// =====================================================================
#include <Arduino.h>
#include "config.h"

enum AlertCode : uint8_t {
  ALERT_NONE      = 0,
  ALERT_SPO2_LOW  = 1 << 0,
  ALERT_HR_HIGH   = 1 << 1,
  ALERT_HR_LOW    = 1 << 2,
};

enum AlertLevel : uint8_t { LEVEL_NONE = 0, LEVEL_WARNING = 1, LEVEL_CRITICAL = 2 };

struct AlertEvent {
  AlertCode  code;
  AlertLevel level;      // new level (LEVEL_NONE = cleared)
  bool       raised;     // true = raised/escalated, false = cleared
  int        value;      // vital value that triggered the transition
  unsigned long latencyMs; // condition onset -> alert raised (0 for clears)
};

class AlertRule {
public:
  AlertRule(AlertCode c, unsigned long persistMs) : code(c), persist(persistMs) {}

  // levelNow: level the current value maps to (NONE if in range)
  // clearOk : value is back inside the range including hysteresis
  bool update(AlertLevel levelNow, bool clearOk, int value, unsigned long now, AlertEvent &ev) {
    if (levelNow != LEVEL_NONE) {
      if (since == 0) since = now;
      if (now - since >= persist && levelNow > level) {
        unsigned long lat = (level == LEVEL_NONE) ? now - since : 0;
        level = levelNow;
        ev = { code, level, true, value, lat };
        return true;
      }
      return false;
    }
    since = 0;
    if (level != LEVEL_NONE && clearOk) {
      level = LEVEL_NONE;
      ev = { code, LEVEL_NONE, false, value, 0 };
      return true;
    }
    return false;
  }

  void freeze() { since = 0; }
  void reset()  { since = 0; level = LEVEL_NONE; }
  AlertLevel current() const { return level; }
  AlertCode  id() const { return code; }

private:
  AlertCode code;
  unsigned long persist;
  unsigned long since = 0;
  AlertLevel level = LEVEL_NONE;
};

class AlertEngine {
public:
  static const uint8_t MAX_EVENTS = 3;

  // Returns number of events written to `out`.
  uint8_t update(int bpm, int spo2, bool finger, uint8_t quality, unsigned long now,
                 AlertEvent out[MAX_EVENTS]) {
    uint8_t n = 0;
    if (!finger) {
      for (AlertRule *r : rules) {
        if (r->current() != LEVEL_NONE && n < MAX_EVENTS)
          out[n++] = { r->id(), LEVEL_NONE, false, 0, 0 };
        r->reset();
      }
      return n;
    }
    if (quality < MIN_QUALITY_FOR_ALERT || bpm <= 0) {
      for (AlertRule *r : rules) r->freeze();
      return 0;
    }

    AlertEvent ev;
    if (spo2 > 0) {
      AlertLevel l = spo2 < SPO2_CRIT ? LEVEL_CRITICAL : spo2 < SPO2_WARN ? LEVEL_WARNING : LEVEL_NONE;
      if (spo2Rule.update(l, spo2 >= SPO2_WARN + SPO2_CLEAR_MARGIN, spo2, now, ev)) out[n++] = ev;
    }
    {
      AlertLevel l = bpm > HR_HIGH_CRIT ? LEVEL_CRITICAL : bpm > HR_HIGH_WARN ? LEVEL_WARNING : LEVEL_NONE;
      if (hrHighRule.update(l, bpm <= HR_HIGH_WARN - HR_CLEAR_MARGIN, bpm, now, ev)) out[n++] = ev;
    }
    {
      AlertLevel l = bpm < HR_LOW_CRIT ? LEVEL_CRITICAL : bpm < HR_LOW_WARN ? LEVEL_WARNING : LEVEL_NONE;
      if (hrLowRule.update(l, bpm >= HR_LOW_WARN + HR_CLEAR_MARGIN, bpm, now, ev)) out[n++] = ev;
    }
    return n;
  }

  uint8_t activeMask() const {
    uint8_t m = 0;
    for (const AlertRule *r : rules) if (r->current() != LEVEL_NONE) m |= r->id();
    return m;
  }

  AlertLevel highestLevel() const {
    AlertLevel l = LEVEL_NONE;
    for (const AlertRule *r : rules) if (r->current() > l) l = r->current();
    return l;
  }

private:
  AlertRule spo2Rule   { ALERT_SPO2_LOW, SPO2_PERSIST_MS };
  AlertRule hrHighRule { ALERT_HR_HIGH,  HR_PERSIST_MS };
  AlertRule hrLowRule  { ALERT_HR_LOW,   HR_PERSIST_MS };
  AlertRule *rules[3]  { &spo2Rule, &hrHighRule, &hrLowRule };
};
