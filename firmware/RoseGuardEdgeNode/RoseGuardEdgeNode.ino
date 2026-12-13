// =====================================================================
//  RoseGuard Monitor - Health Monitoring Edge Node
//  ESP32 + MAX30102 (HR/SpO2) + MLX90614 (temperature) + SSD1306 OLED
//
//  Edge pipeline (runs entirely on the ESP32):
//    raw RED/IR samples -> artifact filter (saturation, motion)
//    -> DC/AC separation, peak detection -> beat plausibility (IBI median)
//    -> HR / SpO2 estimation -> signal-quality index
//    -> rule-based alert engine -> local buzzer + OLED alert
//    -> BLE relay (data 1 Hz, alerts immediately, perf stats 0.2 Hz)
// =====================================================================
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Adafruit_MLX90614.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <math.h>

#include "config.h"
#include "ArtifactFilter.h"
#include "AlertEngine.h"
#include "PerfStats.h"
#include "Simulator.h"

// ================= I2C =================
#define SDA_PIN 21
#define SCL_PIN 22
#define I2C_HZ  100000

// MAX30102
#define MAX_ADDR 0x57
#define SAMPLE_PERIOD_MS 40   // 100 sps with 4-sample averaging = 25 Hz

// ================= OLED (SSD1306) =================
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_ADDR 0x3C
#define OLED_RESET -1
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
bool oledOk = false;

// ================= MLX90614 =================
Adafruit_MLX90614 mlx = Adafruit_MLX90614();
bool mlxOk = false;

// ================= Edge modules =================
ArtifactFilter artifact;
AlertEngine    alerts;
PerfStats      perf;
#if SIMULATE
Simulator      sim;
#endif

// ================= BEEP =================
#define BEEP_PIN   25
#define BEEP_PIN_B 26  // differential return - speaker between pin 25 and pin 26

// Push-pull drive: toggles both pins in opposition for 2x voltage swing (3.3V -> 6.6V p-p)
void beepDiff(int freq, int durationMs) {
  unsigned long halfUs = 1000000UL / (2 * (unsigned long)freq);
  unsigned long endUs  = micros() + (unsigned long)durationMs * 1000;
  while ((long)(micros() - endUs) < 0) {
    digitalWrite(BEEP_PIN,   HIGH);
    digitalWrite(BEEP_PIN_B, LOW);
    delayMicroseconds(halfUs);
    digitalWrite(BEEP_PIN,   LOW);
    digitalWrite(BEEP_PIN_B, HIGH);
    delayMicroseconds(halfUs);
  }
  digitalWrite(BEEP_PIN,   LOW);
  digitalWrite(BEEP_PIN_B, LOW);
}

void beep(int freq, int duration) {
  beepDiff(freq, duration);
  delay(50);
}

void successSound()       { beep(600, 100); beep(800, 100); beep(1200, 200); }
void removeSound()        { beep(1000, 100); beep(600, 300); }
void bleConnectSound()    { beep(523, 80); beep(1047, 250); }
void bleDisconnectSound() { beep(880, 80); beep(440, 80); beep(220, 250); }
void heartBeep()          { beepDiff(880, 40); }

void bootSound() {
  beep(330, 100); delay(60);
  beep(330, 100); delay(60);
  beep(494, 150); delay(80);
  beep(392, 100); delay(60);
  beep(523, 400);
}

// Kept under ~700 ms so the 32-sample MAX30102 FIFO (1.28 s) never overflows
void alertSound(AlertLevel level) {
  if (level == LEVEL_CRITICAL) { beep(1800, 150); beep(1800, 150); beep(1800, 150); }
  else                         { beep(1200, 120); beep(1000, 120); }
}
void alertClearSound() { beep(700, 80); beep(1000, 120); }

// ================= BLE =================
#define SERVICE_UUID       "12345678-1234-5678-1234-56789abcdef0"
#define DATA_CHAR_UUID     "abcdef01-1234-5678-1234-56789abcdef0"   // 1 Hz vitals (notify, write: control)
#define ALERT_CHAR_UUID    "abcdef02-1234-5678-1234-56789abcdef0"   // alert events (notify, immediate)
#define STATS_CHAR_UUID    "abcdef03-1234-5678-1234-56789abcdef0"   // perf stats + ping replies (notify)
#define DEVICE_NAME        "RoseGuard-Edge"

BLEServer         *pServer;
BLECharacteristic *dataChar, *alertChar, *statsChar;
volatile bool bleConnected           = false;
volatile bool pendingConnectSound    = false;
volatile bool pendingDisconnectSound = false;
volatile unsigned long disconnectedAt = 0;   // 0 = no pending advertising restart
volatile long pendingPing = -1;              // ping id written by the client, -1 = none

class MyServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *server) override {
    bleConnected = true;
    disconnectedAt = 0;
    pendingConnectSound = true;
    Serial.println("# client connected");
  }
  void onDisconnect(BLEServer *server) override {
    bleConnected = false;
    disconnectedAt = millis();
    Serial.println("# client disconnected");
  }
};

// Control commands written by the client on the data characteristic:
//   "D"    - client is about to disconnect (play sound)
//   "P<n>" - ping; answered with "PONG,<n>,<uptime>" on the stats characteristic
class ControlCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    String val = c->getValue();
    if (val.length() == 0) return;
    if (val[0] == 'D') pendingDisconnectSound = true;
    else if (val[0] == 'P') pendingPing = atol(val.c_str() + 1);
  }
};

void notify(BLECharacteristic *c, const char *msg) {
  c->setValue((uint8_t *)msg, strlen(msg));
  if (bleConnected) { c->notify(); perf.addNotify(); }
}

// ================= MAX30102 registers =================
#define REG_FIFO_WR_PTR 0x04
#define REG_FIFO_RD_PTR 0x06
#define REG_FIFO_DATA   0x07
#define REG_FIFO_CFG    0x08
#define REG_MODE_CFG    0x09
#define REG_SPO2_CFG    0x0A
#define REG_LED1_PA     0x0C
#define REG_LED2_PA     0x0D
#define REG_PART_ID     0xFF

bool max_rN(uint8_t reg, uint8_t *buf, uint8_t n) {
  Wire.beginTransmission(MAX_ADDR);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom((int)MAX_ADDR, (int)n, (int)true) != n) return false;
  for (uint8_t i = 0; i < n; i++) buf[i] = Wire.read();
  return true;
}
bool max_r8(uint8_t reg, uint8_t &v) { return max_rN(reg, &v, 1); }

uint8_t max_w8(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(MAX_ADDR);
  Wire.write(reg);
  Wire.write(val);
  return Wire.endTransmission(true);
}

uint32_t sample18(const uint8_t *p) {
  return (((uint32_t)p[0] << 16) | ((uint32_t)p[1] << 8) | p[2]) & 0x3FFFF;
}

int max_fifoCount() {
  uint8_t wr = 0, rd = 0;
  if (!max_r8(REG_FIFO_WR_PTR, wr)) return -1;
  if (!max_r8(REG_FIFO_RD_PTR, rd)) return -1;
  return (wr - rd) & 0x1F;
}

void max30102Init() {
  max_w8(REG_MODE_CFG, 0x40);
  delay(100);
  max_w8(REG_FIFO_CFG, 0x50);  // SMP_AVE=4 samples + FIFO rollover
  max_w8(REG_SPO2_CFG, (ADC_RANGE << 5) | 0x07);  // ADC range (config.h), 100 sps, 411 us pulse
  max_w8(REG_LED1_PA, LED_CURRENT_RED);   // see config.h
  max_w8(REG_LED2_PA, LED_CURRENT_IR);
  max_w8(REG_MODE_CFG, 0x03);  // SpO2 mode (RED + IR)
  delay(50);
}

// ================= Signal processing =================
float dcIR = 0, dcRed = 0;
float acIR = 0, acRed = 0;
float filtIR = 0, prevFiltIR = 0, prevDiff = 0;
unsigned long lastBeatMs = 0;
float bpmAvg = 0;
float spo2Avg = 0;
uint8_t spo2Outliers = 0;
bool finger = false;
bool prevFinger = false;
uint8_t quality = 0;

// Sample clock: advances one *measured* sample period per sample, so beat
// timing is exact even when samples are drained from the FIFO in bursts and
// even though the sensor oscillator is not exactly 25.0 Hz (see updateRate()).
uint64_t sampleClockUs = 0;
unsigned long sampleClockMs = 0;
float samplePeriodUs = SAMPLE_PERIOD_MS * 1000.0f;   // nominal until first measurement
bool  rateMeasured = false;

const float DC_ALPHA      = 0.05f;
const float AC_ALPHA      = 0.02f;
const float MIN_PEAK      = 1.5f;     // normalized pulsatile fraction (x1000 scale)
const unsigned long REFRACT_MS = 300; // allows up to 200 bpm

uint32_t lastIR = 0, lastRed = 0;

void updateVitals(uint32_t redRaw, uint32_t irRaw) {
  sampleClockUs += (uint64_t)lroundf(samplePeriodUs);
  sampleClockMs = (unsigned long)(sampleClockUs / 1000ULL);
  unsigned long now = sampleClockMs;
  lastRed = redRaw;
  lastIR  = irRaw;

  // Hysteresis: need IR > 30000 to acquire finger, IR < 15000 to lose it
  if (!finger) finger = (irRaw > 30000);
  else         finger = (irRaw > 15000);

  // Artifact check uses the baseline *before* this sample is folded in
  bool usable = artifact.checkSample(redRaw, irRaw, dcIR, now);

  dcIR  = (dcIR  == 0) ? irRaw  : dcIR  + DC_ALPHA * (irRaw  - dcIR);
  dcRed = (dcRed == 0) ? redRaw : dcRed + DC_ALPHA * (redRaw - dcRed);

  float irAC  = irRaw  - dcIR;
  float redAC = redRaw - dcRed;

  // Artifact samples must not inflate the AC amplitudes used for SpO2
  if (usable) {
    acIR  += AC_ALPHA * (fabsf(irAC)  - acIR);
    acRed += AC_ALPHA * (fabsf(redAC) - acRed);
  }
  artifact.setPerfusion(acIR, dcIR);

  // Normalise by DC so peak threshold is contact-pressure independent
  float normIR = (dcIR > 1000.0f) ? (irAC / dcIR) * 1000.0f : 0.0f;
  prevFiltIR = filtIR;
  filtIR = 0.8f * filtIR + 0.2f * normIR;

  float diff = filtIR - prevFiltIR;
  bool peak = (prevDiff > 0 && diff <= 0);

  // Only accept beats once DC has settled to >=80% of the raw signal
  bool dcSettled = dcIR > irRaw * 0.8f;
  if (finger && peak && prevFiltIR > MIN_PEAK && (now - lastBeatMs) > REFRACT_MS && dcSettled) {
    unsigned long ibiMs = now - lastBeatMs;
    bool haveIbi = lastBeatMs != 0;
    lastBeatMs = now;

    if (haveIbi && usable && ibiMs <= 2000 && artifact.checkBeat(ibiMs, now)) {
      float bpm = 60000.0f / ibiMs;
      bpmAvg = bpmAvg == 0 ? bpm : 0.9f * bpmAvg + 0.1f * bpm;

      // SpO2 at beat peak - AC amplitude is maximal here, so R is most reliable
      if (dcRed > 1 && dcIR > 1 && acIR > 1) {
        float R = (acRed / dcRed) / (acIR / dcIR);
        float s = constrain(-45.060f * R * R + 30.354f * R + 94.845f + SPO2_OFFSET, 0.0f, 100.0f);
        if (spo2Avg == 0 || fabsf(s - spo2Avg) <= SPO2_OUTLIER_PCT) {
          spo2Avg = spo2Avg == 0 ? s : 0.9f * spo2Avg + 0.1f * s;
          spo2Outliers = 0;
        } else if (++spo2Outliers >= SPO2_OUTLIER_RESEED) {
          // Several consistent "outliers" in a row = real change, not noise
          spo2Avg = s;
          spo2Outliers = 0;
        }
      }
    }
  }
  prevDiff = diff;

  if (!finger || dcRed <= 1 || dcIR <= 1) {
    bpmAvg  *= 0.95f;
    spo2Avg *= 0.95f;
  }
}

int currentBpm()  { return (finger && bpmAvg  > 0) ? (int)lroundf(bpmAvg)  : -1; }
int currentSpo2() { return (finger && spo2Avg > 0) ? (int)lroundf(spo2Avg) : -1; }

// ================= OLED =================
const char *alertLabel(uint8_t mask) {
  if (mask & ALERT_SPO2_LOW) return "OXIGEN SCAZUT";
  if (mask & ALERT_HR_HIGH)  return "PULS RIDICAT";
  if (mask & ALERT_HR_LOW)   return "PULS SCAZUT";
  return "";
}

void drawScreen(float tempObjC) {
  if (!oledOk) return;
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);

  display.setCursor(0, 0);
  display.print("Puls: ");
  currentBpm() > 0 ? display.print(currentBpm()) : display.print("--");
  display.print(" bpm");

  display.setCursor(0, 11);
  display.print("Oxigen: ");
  currentSpo2() > 0 ? display.print(currentSpo2()) : display.print("--");
  display.print("%");

  display.setCursor(0, 22);
  display.print("Temp: ");
  isfinite(tempObjC) ? display.print(tempObjC, 1) : display.print("--");
  display.print(" C");

  display.setCursor(0, 33);
  if (!finger) {
    display.print("Deget: nedetectat");
  } else {
    display.print("Semnal: ");
    display.print(quality);
    display.print("%");
    if (artifact.lastFlags() & ART_MOTION) display.print(" MISCARE");
  }

  uint8_t mask = alerts.activeMask();
  if (mask) {
    // inverted bar so the alert is visible at a glance
    display.fillRect(0, 46, SCREEN_WIDTH, 18, SSD1306_WHITE);
    display.setTextColor(SSD1306_BLACK);
    display.setCursor(2, 51);
    display.print(alerts.highestLevel() == LEVEL_CRITICAL ? "! " : "");
    display.print(alertLabel(mask));
    display.setTextColor(SSD1306_WHITE);
  } else if (finger) {
    display.setCursor(0, 51);
    display.print("Stare: normal");
  }
  display.display();
}

// ================= BLE packets =================
uint32_t dataSeq = 0, alertSeq = 0;

// "2,seq,uptimeMs,bpm,spo2,finger,tempC,quality,perfusionX100,alertMask,alertLevel,artifactFlags"
void sendData(float tempObjC, unsigned long now) {
  char msg[128];
  snprintf(msg, sizeof(msg), "2,%lu,%lu,%d,%d,%d,%.2f,%u,%d,%u,%u,%u",
    (unsigned long)dataSeq++, now,
    currentBpm(), currentSpo2(), finger ? 1 : 0,
    isfinite(tempObjC) ? tempObjC : -1000.0f,
    quality,
    (int)lroundf(artifact.perfusion() * 100.0f),
    alerts.activeMask(), alerts.highestLevel(), artifact.lastFlags());
  notify(dataChar, msg);
  Serial.print("D,");
  Serial.print(msg);
#if SIMULATE
  Serial.print(",");
  Serial.print(sim.phaseName(now));
#endif
  Serial.println();
}

// "A,seq,uptimeMs,code,level,raised,value,latencyMs"
void sendAlert(const AlertEvent &ev, unsigned long now) {
  char msg[80];
  snprintf(msg, sizeof(msg), "A,%lu,%lu,%u,%u,%d,%d,%lu",
    (unsigned long)alertSeq++, now, ev.code, ev.level, ev.raised ? 1 : 0, ev.value, ev.latencyMs);
  notify(alertChar, msg);
  Serial.println(msg);
}

// ---- 16x16 rose icon ----
const uint8_t PROGMEM rose16[] = {
  0b00000000,0b00000000,
  0b00000111,0b11100000,
  0b00001111,0b11110000,
  0b00011100,0b00111000,
  0b00111011,0b11011100,
  0b00110111,0b11101100,
  0b00110111,0b11101100,
  0b00111011,0b11011100,
  0b00011100,0b00111000,
  0b00001111,0b11110000,
  0b00000111,0b11100000,
  0b00000011,0b11000000,
  0b00000001,0b10000000,
  0b00000001,0b10000000,
  0b00000011,0b11000000,
  0b00000000,0b00000000
};

void showSplash() {
  if (!oledOk) return;
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(2);

  const char *l1 = "RoseGuard";
  const char *l2 = "Edge";
  int16_t x1, y1; uint16_t w1, h1;
  display.getTextBounds(l1, 0, 0, &x1, &y1, &w1, &h1);
  int16_t x2, y2; uint16_t w2, h2;
  display.getTextBounds(l2, 0, 0, &x2, &y2, &w2, &h2);

  display.setCursor((SCREEN_WIDTH - (int)w1) / 2, 6);
  display.print(l1);
  display.setCursor((SCREEN_WIDTH - (int)w2) / 2, 26);
  display.print(l2);
  display.drawBitmap((SCREEN_WIDTH - 16) / 2, 46, rose16, 16, 16, SSD1306_WHITE);
  display.display();
  delay(1500);
}

// ================= Main =================
unsigned long lastOledMs = 0, lastMlxMs = 0, lastBleMs = 0, lastStatsMs = 0;
unsigned long lastBeepMs = 0, lastAlertSoundMs = 0;
unsigned long loopStartUs = 0;
float mlxObjC = NAN;
bool maxOk = false;

void setup() {
  Serial.begin(115200);
  pinMode(BEEP_PIN,   OUTPUT);
  pinMode(BEEP_PIN_B, OUTPUT);
  digitalWrite(BEEP_PIN,   LOW);
  digitalWrite(BEEP_PIN_B, LOW);

  Wire.begin(SDA_PIN, SCL_PIN);
  Wire.setClock(I2C_HZ);
  delay(80);

  oledOk = display.begin(SSD1306_SWITCHCAPVCC, OLED_ADDR);
  if (oledOk) {
    display.ssd1306_command(SSD1306_SETCONTRAST);
    display.ssd1306_command(0xFF);
    display.clearDisplay();
    display.display();
  } else {
    Serial.println("# SSD1306 not found - running without display");
  }

  showSplash();
  bootSound();

  mlxOk = mlx.begin();
  if (!mlxOk) Serial.println("# MLX90614 not found");

#if SIMULATE
  Serial.println("# SIMULATION MODE - synthetic PPG scenario");
#else
  uint8_t id;
  if (max_r8(REG_PART_ID, id)) {
    Serial.printf("# MAX30102 PART ID: 0x%02X\n", id);
    max30102Init();
    maxOk = true;
  } else {
    Serial.println("# MAX30102 not responding at 0x57");
  }
#endif

  BLEDevice::init(DEVICE_NAME);
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new MyServerCallbacks());
  BLEService *svc = pServer->createService(SERVICE_UUID);

  dataChar = svc->createCharacteristic(DATA_CHAR_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY | BLECharacteristic::PROPERTY_WRITE_NR);
  dataChar->addDescriptor(new BLE2902());
  dataChar->setCallbacks(new ControlCallbacks());

  alertChar = svc->createCharacteristic(ALERT_CHAR_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  alertChar->addDescriptor(new BLE2902());

  statsChar = svc->createCharacteristic(STATS_CHAR_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  statsChar->addDescriptor(new BLE2902());

  svc->start();
  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->start();

  if (oledOk) {
    display.clearDisplay();
    display.setCursor(0, 0);
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.println("BLE advertising...");
    display.display();
  }

  sampleClockMs = millis();
  sampleClockUs = (uint64_t)sampleClockMs * 1000ULL;
  perf.reset(millis());
  Serial.println("# packets: D=data A=alert S=stats PONG=ping reply");
}

// Measures the sensor's real output rate: samples drained per wall-clock
// window. Windows containing a loop stall (> 200 ms, e.g. an alarm sound) are
// discarded because the FIFO drain timing would skew them.
unsigned long rateWinStart = 0, lastDrainMs = 0;
uint32_t rateWinSamples = 0;
bool rateWinValid = false;

void updateRate(int drained) {
  unsigned long now = millis();
  if (lastDrainMs && now - lastDrainMs > 200) rateWinValid = false;
  lastDrainMs = now;
  if (rateWinStart == 0) { rateWinStart = now; rateWinSamples = 0; rateWinValid = true; return; }
  rateWinSamples += drained;
  if (now - rateWinStart < RATE_WINDOW_MS) return;
  if (rateWinValid && rateWinSamples > 0) {
    float p = (now - rateWinStart) * 1000.0f / rateWinSamples;
    if (p > 30000.0f && p < 50000.0f) {          // plausibility: 20..33 Hz
      samplePeriodUs = rateMeasured ? 0.7f * samplePeriodUs + 0.3f * p : p;
      rateMeasured = true;
      Serial.printf("# sample rate %.2f Hz\n", 1e6f / samplePeriodUs);
    }
  }
  rateWinStart = now; rateWinSamples = 0; rateWinValid = true;
}

void readSamples() {
  int drained = 0;
#if SIMULATE
  uint32_t red, ir;
  while (sim.next(millis(), red, ir)) {
    uint32_t t0 = micros();
    updateVitals(red, ir);
    perf.addSample(micros() - t0);
    drained++;
  }
#else
  if (!maxOk) return;
  int nSamples = max_fifoCount();
  if (nSamples < 0) return;
  perf.addFifoDepth(nSamples);
  for (int i = 0; i < nSamples; i++) {
    uint8_t d[6];
    if (!max_rN(REG_FIFO_DATA, d, 6)) break;
    uint32_t t0 = micros();
    updateVitals(sample18(d), sample18(d + 3));
    perf.addSample(micros() - t0);
    drained++;
  }
#endif
  updateRate(drained);
  // Keep the sample clock from drifting away from wall time (e.g. FIFO overflow)
  long drift = (long)(millis() - sampleClockMs);
  if (drift > 1000 || drift < -1000) {
    sampleClockMs = millis();
    sampleClockUs = (uint64_t)sampleClockMs * 1000ULL;
  }
}

void loop() {
  unsigned long nowUs = micros();
  if (loopStartUs) perf.addLoop(nowUs - loopStartUs);
  loopStartUs = nowUs;

  if (pendingConnectSound)    { pendingConnectSound = false;    bleConnectSound(); }
  if (pendingDisconnectSound) { pendingDisconnectSound = false; bleDisconnectSound(); }

  // Restart advertising from main loop (safe, with small delay after disconnect)
  if (disconnectedAt > 0 && millis() - disconnectedAt > 300) {
    disconnectedAt = 0;
    BLEDevice::startAdvertising();
    Serial.println("# advertising restarted");
  }

  // Ping reply for BLE round-trip-time measurement
  if (pendingPing >= 0) {
    char msg[48];
    snprintf(msg, sizeof(msg), "PONG,%ld,%lu", (long)pendingPing, millis());
    pendingPing = -1;
    notify(statsChar, msg);
  }

  if (mlxOk && millis() - lastMlxMs > MLX_PERIOD_MS) {
    lastMlxMs = millis();
    float t = mlx.readObjectTempC();
    mlxObjC = isfinite(t) ? t : NAN;
  }

  readSamples();

  if (finger && !prevFinger) {
    bpmAvg = spo2Avg = 0;
    dcIR = dcRed = 0;
    spo2Outliers = 0;
    lastBeatMs = 0;
    artifact.reset();
    successSound();
    lastBeepMs = millis() + 900;  // delay before first beep
  }
  if (!finger && prevFinger) {
    bpmAvg = spo2Avg = 0;
    removeSound();
  }
  // Heartbeat tick only while no alarm is sounding
  if (finger && !alerts.activeMask() && (long)(millis() - lastBeepMs) > 800) {
    heartBeep();
    lastBeepMs = millis();
  }
  prevFinger = finger;

  // 1 Hz: quality index -> alert engine -> BLE data packet
  if (millis() - lastBleMs >= BLE_DATA_PERIOD_MS) {
    unsigned long now = millis();
    lastBleMs = now;
    quality = artifact.computeQuality(finger, sampleClockMs);

    AlertEvent events[AlertEngine::MAX_EVENTS];
    uint8_t n = alerts.update(currentBpm(), currentSpo2(), finger, quality, now, events);
    for (uint8_t i = 0; i < n; i++) sendAlert(events[i], now);
    sendData(mlxObjC, now);
#if DEBUG_RAW
    Serial.printf("R,%lu,%lu,%.0f,%.0f,%.1f,%.1f\n",
      (unsigned long)lastIR, (unsigned long)lastRed, dcIR, dcRed, acIR, acRed);
#endif

    if (n > 0) {
      bool anyRaised = false;
      for (uint8_t i = 0; i < n; i++) anyRaised |= events[i].raised;
      if (anyRaised) { alertSound(alerts.highestLevel()); lastAlertSoundMs = millis(); }
      else if (finger) alertClearSound();
    }
  }

  // Local alarm repeats while an alert is active, even with no phone connected
  if (alerts.activeMask() && millis() - lastAlertSoundMs > ALERT_REPEAT_MS) {
    alertSound(alerts.highestLevel());
    lastAlertSoundMs = millis();
  }

  if (millis() - lastStatsMs >= BLE_STATS_PERIOD_MS) {
    lastStatsMs = millis();
    char msg[160];
    perf.format(msg, sizeof(msg), lastStatsMs, artifact.totalAccepted(), artifact.totalRejected());
    notify(statsChar, msg);
    Serial.println(msg);
  }

  if (millis() - lastOledMs > OLED_PERIOD_MS) {
    lastOledMs = millis();
    drawScreen(mlxObjC);
  }

  delay(5);
}
