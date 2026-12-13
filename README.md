# RoseGuard Monitor: IoT & Edge Computing

**Health Monitoring Edge Node.** A wearable that measures heart rate and SpO2
(plus skin temperature). It removes artifacts and detects anomalies **on the
device** (ESP32), raises a local alarm, and relays data and alerts over BLE to
a phone/web app and a Node-RED gateway.

This is the IoT & Edge Computing version of
[RoseGuard Monitor](https://github.com/SabinaComandasu/RoseGuard-Monitor). It
keeps the full web/mobile app and backend, and adds the edge-AI part.

| Requirement | Where |
|---|---|
| Wearable HR + SpO2 monitoring | `firmware/RoseGuardEdgeNode/` (ESP32 + MAX30102) |
| On-device anomaly alerts | `AlertEngine.h`: rule-based thresholds with persistence, hysteresis and quality gating; buzzer + OLED |
| Artifact removal | `ArtifactFilter.h`: saturation, motion, IBI median plausibility, perfusion index, signal-quality index |
| BLE data relay | 3 GATT characteristics: data (1 Hz), alerts (immediate), stats/ping |
| Mobile / gateway | Vue 3 + Capacitor app (Web Bluetooth) → Node-RED (`nodered/flows.json`) |
| Real-time performance report | On-device instrumentation, `tools/analyze-session.mjs`, `docs/performance-report.md` |

Details: [`docs/architecture.md`](docs/architecture.md) (pipeline, alert
rules, BLE protocol, gateway flow).

## Tech stack

| Layer | Technology |
|---|---|
| Edge node | ESP32, MAX30102, MLX90614, SSD1306 OLED, speaker |
| Firmware | Arduino (ESP32 core 3.x), BLE GATT server |
| Gateway | Node-RED + FlowFuse Dashboard 2.0 |
| Web / mobile | Vue 3, Vite, Pinia, ApexCharts, Web Bluetooth, Capacitor |
| Backend | ASP.NET Core (.NET 8), SignalR, PostgreSQL + EF Core |

## Project structure

```
firmware/RoseGuardEdgeNode/   ESP32 sketch
  ├─ RoseGuardEdgeNode.ino    acquisition, DSP, BLE, OLED, sounds
  ├─ config.h                 alert thresholds + artifact parameters
  ├─ ArtifactFilter.h         artifact removal + signal-quality index
  ├─ AlertEngine.h            rule-based alert state machines
  ├─ PerfStats.h              real-time instrumentation
  └─ Simulator.h              synthetic PPG scenario (SIMULATE=1)
nodered/                      gateway flow, settings, package.json
frontend/                     Vue 3 web/mobile app
backend/                      ASP.NET Core Web API
tools/analyze-session.mjs     log analyzer for the performance report
docs/                         architecture + performance report
```

## Getting started

### 1. Firmware
1. Arduino IDE with the **esp32 by Espressif** core (3.x) and the libraries
   *Adafruit SSD1306*, *Adafruit GFX*, *Adafruit MLX90614*.
2. Open `firmware/RoseGuardEdgeNode/RoseGuardEdgeNode.ino`, select your ESP32
   board, and upload.
3. Wiring: I2C SDA = GPIO 21, SCL = GPIO 22 (MAX30102 0x57, MLX90614 0x5A,
   OLED 0x3C); speaker between GPIO 25 and GPIO 26.
4. No sensor at hand? Set `#define SIMULATE 1` in `config.h` to run the
   synthetic scenario (desaturation, tachycardia, motion artifact).

### 2. Gateway (Node-RED)
```bash
cd nodered
npm install
npm start
```
* Dashboard: http://localhost:1880/dashboard/roseguard
* Editor: http://localhost:1880/
* Ingest endpoint: `POST http://localhost:1880/roseguard`. The web app relays
  to it automatically. Override with `VITE_GATEWAY_URL`, or set it to `off`.

### 3. Web / mobile app
```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```
Use Chrome or Edge (Web Bluetooth). On the dashboard, choose **Connect Device**
→ `RoseGuard-Edge`. The **Edge Node** section shows active alerts, signal
quality, BLE RTT / packet loss, and device performance, and can export the
session as CSV.

Optional `.env.local`: `VITE_API_URL`, `VITE_HUB_URL`, `VITE_GATEWAY_URL`,
`VITE_GOOGLE_CLIENT_ID`, `VITE_GROQ_KEY`.

### 4. Backend (optional: profile, history, reports)
```bash
cd backend/RoseGuard.API
dotnet ef database update
dotnet run
```
Requires PostgreSQL. Configure `appsettings.Development.json` (connection
string, JWT key, Google client ID).

There is no login screen: the app runs in single-user mode and signs in
automatically as the local device owner (`POST /api/auth/local`, available
only in the Development environment). The owner's name, email and default profile are read
from a `LocalUser` section in `appsettings.Development.json` (gitignored):
`Email`, `FirstName`, `LastName`, `DateOfBirth`, `Sex`, `HeightCm`,
`WeightKg`, `TargetWeightKg`, `SleepHours`, `FitnessLevel`, `SmokingStatus`,
`AlcoholConsumption`. Empty profile fields are filled from it on sign-in.

## Performance report
Follow [`docs/performance-report.md`](docs/performance-report.md), then:
```bash
node tools/analyze-session.mjs logs/serial.txt logs/roseguard-session.csv
```
It prints Markdown tables (data rate, packet loss, BLE RTT, DSP time, loop
time, FIFO head-room, heap, alert latency, and, in simulation, alert
sensitivity and false alerts).
