const pptxgen = require("pptxgenjs");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa");
const path = require("path");

const OUT = process.argv[2] || "RoseGuard-Edge-Node.pptx";
const IMG = (f) => path.join(__dirname, "img", f);

// ---- RoseGuard dashboard palette (frontend/src/assets/base.css) ----
const K = {
  rose: "E91E8C", roseDark: "C2185B", roseLight: "FCE4EC", bg: "FFF5F8",
  night: "120810", night2: "1F0E1A", sideText: "C9B8C3",
  ink: "1A1A2E", sub: "5F7380", muted: "90A4AE", white: "FFFFFF",
  ok: "2E7D32", okBg: "E8F5E9", okBd: "A5D6A7",
  warn: "E65100", warnBg: "FFF3E0", warnBd: "FFCC80",
  crit: "C62828", critBg: "FFEBEE", critBd: "EF9A9A",
  unk: "546E7A", unkBg: "ECEFF1",
};
const THEME = {
  name: "RoseGuard",
  headFontFace: "Segoe UI Semibold",
  bodyFontFace: "Segoe UI",
  colors: {
    dk1: K.ink, lt1: K.white, dk2: K.night, lt2: K.bg,
    accent1: K.rose, accent2: K.roseDark, accent3: K.ok, accent4: K.warn,
    accent5: K.crit, accent6: K.unk, hlink: K.rose, folHlink: K.roseDark,
  },
};

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.author = "Sabina Comandasu";
pres.title = "RoseGuard: Health Monitoring Edge Node";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };

// ---------- icons ----------
const iconCache = {};
async function icon(name, color, size = 256) {
  const key = name + color;
  if (iconCache[key]) return iconCache[key];
  const svg = renderToStaticMarkup(React.createElement(fa[name], { color: "#" + color, size: String(size) }));
  const png = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
  return (iconCache[key] = "image/png;base64," + png.toString("base64"));
}

// ---------- layouts ----------
const FOOT = "RoseGuard  ·  Health Monitoring Edge Node";
pres.defineSlideMaster({
  title: "RG_TITLE",
  background: { path: IMG("bg_dark.png") },
  objects: [
    { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.8, y: 2.35, w: 7.0, h: 1.9, fontSize: 50, bold: true, color: K.white, valign: "top", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", align: "left", x: 0.8, y: 4.35, w: 6.8, h: 1.0, fontSize: 18, color: K.sideText, valign: "top", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "RG_SECTION",
  background: { path: IMG("bg_dark.png") },
  objects: [
    { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.8, y: 3.05, w: 8.5, h: 1.1, fontSize: 46, bold: true, color: K.white, valign: "top", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", align: "left", x: 0.8, y: 4.25, w: 7.6, h: 1.2, fontSize: 18, color: K.sideText, valign: "top", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "RG_CONTENT",
  background: { path: IMG("bg_light.png") },
  objects: [
    { placeholder: { options: { name: "title", type: "title", align: "left", x: 0.6, y: 0.5, w: 12.1, h: 0.75, fontSize: 32, bold: true, color: K.ink, valign: "middle", margin: 0 }, text: "" } },
  ],
  slideNumber: { x: 12.23, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: K.muted, align: "right" },
});

// ---------- helpers ----------
const shadow = () => ({ type: "outer", color: K.rose, blur: 14, offset: 3, angle: 90, opacity: 0.13 });
function card(s, x, y, w, h, o = {}) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: o.r ?? 0.14,
    fill: { color: o.fill || K.white, transparency: o.transparency || 0 },
    line: { color: o.line || K.roseLight, width: o.lineW ?? 0.75 },
    shadow: o.noShadow ? undefined : shadow(), objectName: o.name,
  });
}
async function iconCircle(s, name, x, y, d, bg = K.roseLight, fg = K.rose) {
  s.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: bg }, line: { color: bg } });
  const p = d * 0.27;
  s.addImage({ data: await icon(name, fg), x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p });
}
function T(s, text, o) { s.addText(text, Object.assign({ isTextBox: true, margin: 0, fontFace: "Segoe UI", color: K.ink, valign: "top" }, o)); }
function kicker() {}
function pill(s, x, y, text, kind, w) {
  const m = { ok: [K.okBg, K.ok], warn: [K.warnBg, K.warn], crit: [K.critBg, K.crit], unk: [K.unkBg, K.unk], rose: [K.roseLight, K.roseDark] }[kind];
  const ww = w || 0.16 + text.length * 0.085;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: ww, h: 0.32, rectRadius: 0.16, fill: { color: m[0] }, line: { color: m[0] } });
  T(s, text, { x, y, w: ww, h: 0.32, fontSize: 11, bold: true, color: m[1], align: "center", valign: "middle" });
  return ww;
}
function content(title, kick, section) {
  const s = pres.addSlide({ masterName: "RG_CONTENT", sectionTitle: section });
  s.addText(title, { placeholder: "title" });
  kicker(s, kick);
  return s;
}
async function statTile(s, x, y, w, h, value, label, sub, ic, color = K.rose) {
  card(s, x, y, w, h);
  await iconCircle(s, ic, x + 0.28, y + 0.28, 0.62, color === K.rose ? K.roseLight : ({ [K.ok]: K.okBg, [K.warn]: K.warnBg, [K.crit]: K.critBg })[color] || K.roseLight, color);
  T(s, value, { x: x + 0.28, y: y + 1.0, w: w - 0.5, h: 0.75, fontSize: 36, bold: true, color: K.ink, fontFace: "Segoe UI Semibold", valign: "middle" });
  T(s, label, { x: x + 0.28, y: y + 1.75, w: w - 0.5, h: 0.32, fontSize: 14, bold: true, color: K.ink });
  if (sub) T(s, sub, { x: x + 0.28, y: y + 2.06, w: w - 0.5, h: 0.3, fontSize: 11, color: K.sub });
}
function arrow(s, x1, y1, x2, y2, color = K.rose, w = 1.75) {
  s.addShape(pres.shapes.LINE, { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1) || 0.001, h: Math.abs(y2 - y1) || 0.001, flipH: x2 < x1, flipV: y2 < y1, line: { color, width: w, endArrowType: "triangle" } });
}
const chartText = { catAxisLabelFontFace: "+mn-lt", valAxisLabelFontFace: "+mn-lt", dataLabelFontFace: "+mn-lt", legendFontFace: "+mn-lt", titleFontFace: "+mn-lt", catAxisLabelColor: K.sub, valAxisLabelColor: K.sub, catAxisLabelFontSize: 12, valAxisLabelFontSize: 11, dataLabelFontSize: 12, legendFontSize: 12, dataLabelColor: K.ink };

// ---- injected test slides (data from logs/) ----
const D = require(path.join(__dirname, "data.json"));
const mmss = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); };
const T2 = [["17:43:00",89,85,96,100,100],["17:43:30",92,87,95,100,100],["17:44:00",88,88,98,100,100],["17:44:30",88,84,97,100,100],["17:45:00",86,87,96,100,100],["17:45:30",88,86,97,100,100],["17:46:00",90,88,95,100,70],["17:46:30",90,88,97,100,100],["17:47:00",95,86,96,100,100],["17:47:30",96,89,97,100,40],["17:48:00",89,86,96,100,100],["17:48:30",90,87,97,100,100],["17:49:00",87,87,96,100,100],["17:49:30",97,121,97,100,60],["17:50:00",90,89,96,100,60],["17:50:30",87,86,97,100,100],["17:51:00",88,85,96,100,100],["17:51:30",86,83,97,100,40],["17:52:00",83,102,96,100,60],["17:52:30",90,88,96,100,100],["17:53:00",88,89,96,100,100]];
const T2B = [["10:14:30",100,101,97,98,100],["10:15:00",100,101,96,97,100],["10:15:30",105,102,96,97,100],["10:16:00",105,105,96,97,100],["10:16:30",101,103,96,97,100],["10:17:00",101,102,96,97,100],["10:17:30",105,113,98,97,100],["10:18:00",103,104,97,97,100],["10:18:30",103,103,96,97,60],["10:19:00",102,109,96,97,100],["10:19:30",102,103,96,97,40]];
const T4 = [["10:25:00",148,153,97,91,100],["10:25:30",135,141,99,97,40],["10:26:00",125,129,98,97,40],["10:26:30",123,123,98,97,60],["10:27:00",122,125,98,97,100],["10:27:30",121,119,98,97,100],["10:28:00",117,118,98,97,100],["10:28:30",116,119,98,97,100],["10:29:00",119,121,97,97,60],["10:29:30",115,116,97,97,100],["10:30:00",112,115,97,97,80]];

function samplesTable(s, rows, x, y, w, rowH, fs) {
  const hdr = (t) => ({ text: t, options: { bold: true, color: K.white, fill: { color: K.night }, fontSize: fs, align: "center", valign: "middle" } });
  const c = (t, o = {}) => ({ text: String(t), options: Object.assign({ fontSize: fs, color: K.ink, align: "center", valign: "middle" }, o) });
  const body = rows.map(([t, rh, dh, rs, ds, q]) => {
    const hrOff = Math.abs(dh - rh) > 5, spOff = Math.abs(ds - rs) > 2, lowQ = q < 60;
    return [c(t, { color: K.sub }), c(rh), c(dh, hrOff ? { bold: true, color: K.warn, fill: { color: K.warnBg } } : { bold: true, color: K.roseDark }),
      c(rs), c(ds, spOff ? { bold: true, color: K.crit, fill: { color: K.critBg } } : { bold: true, color: K.roseDark }), c(q, lowQ ? { color: K.muted } : {})];
  });
  s.addTable([[hdr("Time"), hdr("Ref HR"), hdr("Device HR"), hdr("Ref SpO2"), hdr("Device SpO2"), hdr("Quality")], ...body],
    { x, y, w, colW: [w * 0.19, w * 0.14, w * 0.18, w * 0.15, w * 0.2, w * 0.14], rowH, border: { type: "solid", pt: 0.5, color: K.roseLight }, fill: { color: K.white }, fontFace: "Segoe UI", margin: [0.01, 0.04, 0.01, 0.04] });
}
function hrChart(s, rows, x, y, w, h, title, min, max) {
  s.addChart(pres.charts.LINE, [
    { name: "Device", labels: rows.map((r) => r[0].slice(0, 5) + (r[0].endsWith("30") ? ":30" : "")), values: rows.map((r) => r[2]) },
    { name: "CMS50N reference", labels: rows.map((r) => r[0]), values: rows.map((r) => r[1]) },
  ], Object.assign({}, chartText, {
    x, y, w, h, chartColors: [K.rose, K.unk], lineSize: 2.25, lineDataSymbol: "circle", lineDataSymbolSize: 5,
    showTitle: true, title, titleColor: K.ink, titleFontSize: 14, showLegend: true, legendPos: "b", legendColor: K.sub,
    valAxisMinVal: min, valAxisMaxVal: max, valGridLine: { color: "F3D6E3", size: 0.75 }, catGridLine: { style: "none" }, catAxisLabelFontSize: 10, catAxisLabelRotate: -45,
  }));
}
function legendNote(s, x, y, w) {
  T(s, [
    { text: "■ ", options: { color: K.warn } }, { text: "HR > 5 bpm off   ", options: { color: K.sub } },
    { text: "■ ", options: { color: K.crit } }, { text: "SpO2 > 2 % off   ", options: { color: K.sub } },
    { text: "grey: quality < 60", options: { color: K.muted } },
  ], { x, y, w, h: 0.3, fontSize: 11 });
}

async function slidesTestIntro() {
  pres.addSection({ title: "Tests and samples" });
  let s = pres.addSlide({ masterName: "RG_SECTION", sectionTitle: "Tests and samples" });
  T(s, "03", { x: 0.8, y: 1.6, w: 3, h: 1.3, fontSize: 80, bold: true, color: K.rose, fontFace: "Segoe UI Semibold" });
  s.addText("Tests and samples", { placeholder: "title" });
  s.addText("Six test sessions on the real board, with every reference sample", { placeholder: "body" });

  s = content("Six tests, 12–13 December", "", "Tests and samples");
  const tests = [
    ["FaFlask", "T1 Simulation", "12 Dec, 6 min, 349 packets", "Built-in scenario: desaturation, tachycardia, motion", "4/4 detected, 0 false alerts", "ok"],
    ["FaBluetoothB", "Chain test", "12 Dec 17:08–17:14, 330 packets", "ESP32 → BLE → browser → Node-RED", "94 ms round-trip, 0 % loss", "ok"],
    ["FaCouch", "T2 At rest", "12 Dec 17:43–17:53, 21 samples", "Device vs. CMS50N every 30 s", "Found HR −2.9 % and SpO2 +3.6 % bias", "warn"],
    ["FaWrench", "T2b At rest, after fixes", "13 Dec 10:14–10:19, 11 samples", "Same protocol, new session", "HR error 2.3 bpm, SpO2 0.9 %", "ok"],
    ["FaRunning", "T4 Exercise recovery", "13 Dec 10:25–10:30, 11 samples", "Real tachycardia after ~3 min of exercise", "HR alert raised and cleared", "ok"],
    ["FaHandPaper", "T3 Motion", "13 Dec 10:32–10:39, 417 s", "14 bursts of deliberate movement", "All flagged, 0 false alerts", "ok"],
  ];
  for (let i = 0; i < 6; i++) {
    const c = i % 3, r = Math.floor(i / 3), x = 0.6 + c * 4.13, y = 1.5 + r * 2.6, w = 3.83, h = 2.4;
    card(s, x, y, w, h);
    await iconCircle(s, tests[i][0], x + 0.25, y + 0.25, 0.62);
    T(s, tests[i][1], { x: x + 1.02, y: y + 0.24, w: w - 1.2, h: 0.35, fontSize: 16, bold: true });
    T(s, tests[i][2], { x: x + 1.02, y: y + 0.58, w: w - 1.15, h: 0.3, fontSize: 11, color: K.muted });
    T(s, tests[i][3], { x: x + 0.25, y: y + 1.05, w: w - 0.5, h: 0.6, fontSize: 13, color: K.sub });
    pill(s, x + 0.25, y + 1.78, tests[i][4], tests[i][5], w - 0.5);
  }
}

async function slideT1Samples() {
  const s = content("T1 simulation: samples and alert log", "", "Tests and samples");
  const t0 = D.sim[0].t, pts = D.sim.filter((_, i) => i % 2 === 0);
  const lab = pts.map((p) => mmss(p.t - t0));
  card(s, 0.6, 1.45, 7.3, 5.2);
  s.addChart(pres.charts.LINE, [
    { name: "Heart rate", labels: lab, values: pts.map((p) => p.bpm) },
    { name: "HR-high threshold", labels: lab, values: pts.map(() => 120) },
  ], Object.assign({}, chartText, { x: 0.7, y: 1.5, w: 7.1, h: 2.55, chartColors: [K.rose, K.warn], lineSize: 2, lineDataSymbol: "none",
    showTitle: true, title: "Heart rate (bpm), every other packet", titleColor: K.ink, titleFontSize: 12, showLegend: false,
    valAxisMinVal: 60, valAxisMaxVal: 150, valAxisMajorUnit: 30, valGridLine: { color: "F3D6E3", size: 0.75 }, catGridLine: { style: "none" }, catAxisLabelFrequency: 30, catAxisLabelFontSize: 10 }));
  s.addChart(pres.charts.LINE, [
    { name: "SpO2", labels: lab, values: pts.map((p) => p.spo2) },
    { name: "Warning 92", labels: lab, values: pts.map(() => 92) },
    { name: "Critical 88", labels: lab, values: pts.map(() => 88) },
  ], Object.assign({}, chartText, { x: 0.7, y: 4.05, w: 7.1, h: 2.55, chartColors: [K.rose, K.warn, K.crit], lineSize: 2, lineDataSymbol: "none",
    showTitle: true, title: "SpO2 (%), elapsed time m:ss", titleColor: K.ink, titleFontSize: 12, showLegend: false,
    valAxisMinVal: 84, valAxisMaxVal: 100, valAxisMajorUnit: 4, valGridLine: { color: "F3D6E3", size: 0.75 }, catGridLine: { style: "none" }, catAxisLabelFrequency: 30, catAxisLabelFontSize: 10 }));
  const names = { 1: "SpO2 low", 2: "HR high", 4: "HR low" };
  const hdr = (t) => ({ text: t, options: { bold: true, color: K.white, fill: { color: K.night }, fontSize: 11, align: "center", valign: "middle" } });
  const c = (t, o = {}) => ({ text: String(t), options: Object.assign({ fontSize: 11, color: K.ink, align: "center", valign: "middle" }, o) });
  const rows = D.simAlerts.map((a) => [c(mmss(a.t - t0), { color: K.sub }), c(names[a.code], { bold: true }),
    a.raised ? c(a.level === 2 ? "critical" : "warning", { bold: true, color: a.level === 2 ? K.crit : K.warn, fill: { color: a.level === 2 ? K.critBg : K.warnBg } }) : c("cleared", { color: K.ok, fill: { color: K.okBg } }),
    c(a.value + (a.code === 1 ? " %" : " bpm")), c(a.raised ? (a.lat / 1000).toFixed(1) + " s" : "–")]);
  T(s, "Every alert packet in the log", { x: 8.2, y: 1.45, w: 4.5, h: 0.35, fontSize: 15, bold: true });
  s.addTable([[hdr("Time"), hdr("Alert"), hdr("Event"), hdr("Value"), hdr("Onset → alert")], ...rows],
    { x: 8.2, y: 1.9, w: 4.52, colW: [0.7, 0.95, 0.95, 0.82, 1.1], rowH: 0.4, border: { type: "solid", pt: 0.5, color: K.roseLight }, fill: { color: K.white }, fontFace: "Segoe UI", margin: [0.01, 0.03, 0.01, 0.03] });
  T(s, "The first row clears an alert raised before the recording started.", { x: 8.2, y: 6.05, w: 4.5, h: 0.5, fontSize: 11, color: K.sub });
}

async function slideChain() {
  const s = content("Chain test: all 68 BLE round-trip samples", "", "Tests and samples");
  card(s, 0.6, 1.45, 7.6, 5.2);
  const lab = D.rtt.map((_, i) => String(i + 1));
  s.addChart(pres.charts.LINE, [
    { name: "Round-trip", labels: lab, values: D.rtt.map((r) => Math.round(r.ms * 10) / 10) },
    { name: "Mean 94.3 ms", labels: lab, values: D.rtt.map(() => 94.3) },
  ], Object.assign({}, chartText, { x: 0.75, y: 1.55, w: 7.3, h: 5.0, chartColors: [K.rose, K.unk], lineSize: 2, lineDataSymbol: "circle", lineDataSymbolSize: 4,
    showTitle: true, title: "Round-trip time per ping (ms), one ping every 5 s, 17:08–17:14", titleColor: K.ink, titleFontSize: 13, showLegend: true, legendPos: "b", legendColor: K.sub,
    valAxisMinVal: 0, valAxisMaxVal: 200, valGridLine: { color: "F3D6E3", size: 0.75 }, catGridLine: { style: "none" }, catAxisLabelFrequency: 5, catAxisLabelFontSize: 10 }));
  const lk = [["0 / 330", "BLE data packets lost", "seq numbers 841–1191, no gaps", "FaBluetoothB"], ["3.1 ms", "Browser → Node-RED", "mean relay latency, 351 packets", "FaProjectDiagram"], ["10 / 10", "Alert events at the gateway", "5 raised + 5 cleared", "FaBell"]];
  for (let i = 0; i < 3; i++) {
    const y = 1.45 + i * 1.77;
    card(s, 8.5, y, 4.22, 1.6, { r: 0.1 });
    await iconCircle(s, lk[i][3], 8.72, y + 0.45, 0.7);
    T(s, lk[i][0], { x: 9.6, y: y + 0.18, w: 3.0, h: 0.65, fontSize: 28, bold: true, fontFace: "Segoe UI Semibold", valign: "middle" });
    T(s, lk[i][1], { x: 9.6, y: y + 0.83, w: 3.0, h: 0.3, fontSize: 13, bold: true });
    T(s, lk[i][2], { x: 9.6, y: y + 1.12, w: 3.05, h: 0.3, fontSize: 11, color: K.sub });
  }
}

async function slideSamples(title, rows, chartTitle, min, max, stats) {
  const s = content(title, "", "Tests and samples");
  card(s, 0.6, 1.45, 6.0, 4.75);
  hrChart(s, rows, 0.7, 1.55, 5.8, 4.55, chartTitle, min, max);
  const rowH = rows.length > 12 ? 0.218 : 0.36, fs = rows.length > 12 ? 10.5 : 12;
  samplesTable(s, rows, 6.85, 1.45, 5.87, rowH, fs);
  legendNote(s, 6.85, Math.min(1.45 + rowH * (rows.length + 1) + 0.1, 6.42), 5.9);
  let px = 0.6;
  for (const [txt, kind] of stats) px += pill(s, px, 6.35, txt, kind, 0.25 + txt.length * 0.083) + 0.15;
}

async function slideT3Timeline() {
  const s = content("T3 motion test, second by second", "", "Tests and samples");
  const m = D.motion.filter((p) => !Number.isNaN(p.q));
  let last = 75; const hr = m.map((p) => (p.bpm > 0 ? (last = p.bpm) : last));
  const lab = m.map((p) => p.at.slice(3));
  card(s, 0.6, 1.45, 12.12, 5.2);
  s.addChart([
    { type: pres.charts.AREA, data: [{ name: "Motion flagged", labels: lab, values: m.map((p) => (p.motion ? 100 : 0)) }], options: { chartColors: ["CFD8DC"] } },
    { type: pres.charts.LINE, data: [{ name: "Signal quality", labels: lab, values: m.map((p) => p.q) }], options: { chartColors: [K.rose], lineSize: 1.75, lineDataSymbol: "none" } },
  ], Object.assign({}, chartText, { x: 0.7, y: 1.5, w: 11.9, h: 2.6, showTitle: true, title: "Signal quality (0–100), grey = motion flagged", titleColor: K.ink, titleFontSize: 12,
    showLegend: false, valAxisMinVal: 0, valAxisMaxVal: 100, valAxisMajorUnit: 50, valGridLine: { color: "F3D6E3", size: 0.75 }, catGridLine: { style: "none" }, catAxisLabelFrequency: 30, catAxisLabelFontSize: 10 }));
  s.addChart(pres.charts.LINE, [
    { name: "Heart rate", labels: lab, values: hr },
    { name: "HR-high threshold", labels: lab, values: hr.map(() => 120) },
  ], Object.assign({}, chartText, { x: 0.7, y: 4.05, w: 11.9, h: 2.55, chartColors: [K.rose, K.warn], lineSize: 1.75, lineDataSymbol: "none",
    showTitle: true, title: "Heart rate shown (bpm), minute:second after 10:00", titleColor: K.ink, titleFontSize: 12, showLegend: false,
    valAxisMinVal: 60, valAxisMaxVal: 200, valAxisMajorUnit: 40, valGridLine: { color: "F3D6E3", size: 0.75 }, catGridLine: { style: "none" }, catAxisLabelFrequency: 30, catAxisLabelFontSize: 10 }));
}

(async () => {
  // ================= 1. TITLE =================
  pres.addSection({ title: "Introduction" });
  let s = pres.addSlide({ masterName: "RG_TITLE", sectionTitle: "Introduction" });
  s.addImage({ data: await icon("FaHeartbeat", K.rose), x: 0.8, y: 1.25, w: 0.62, h: 0.62 });
  T(s, "RoseGuard", { x: 1.55, y: 1.27, w: 4, h: 0.58, fontSize: 24, bold: true, color: K.white, valign: "middle", fontFace: "Segoe UI Semibold" });
  s.addText("Health Monitoring Edge Node", { placeholder: "title" });
  s.addText("Wearable heart-rate and SpO2 monitoring with on-device anomaly alerts and BLE data relay", { placeholder: "body" });
  let px = 0.8;
  for (const t of ["ESP32", "MAX30102", "BLE", "Node-RED"]) {
    const w = 0.3 + t.length * 0.11;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: px, y: 5.55, w, h: 0.4, rectRadius: 0.2, fill: { color: K.rose, transparency: 80 }, line: { color: K.rose, width: 1 } });
    T(s, t, { x: px, y: 5.55, w, h: 0.4, fontSize: 13, bold: true, color: K.white, align: "center", valign: "middle" });
    px += w + 0.15;
  }
  s.addImage({ path: IMG("board_title.png"), x: 8.85, y: 0.55, w: 3.6, h: 3.6 * 1611 / 900, altText: "RoseGuard edge node prototype on a breadboard: ESP32, MAX30102, MLX90614, OLED and speaker" });

  // ================= 2. BRIEF / DELIVERABLES =================
  s = content("The brief: three deliverables", "Project 2.7 · Health Monitoring Edge Node", "Introduction");
  const del = [
    ["FaMicrochip", "Prototype", "ESP32 + MAX30102 edge node with OLED and local alarm, BLE relay to a web app and a Node-RED gateway.", "Slides 4–9"],
    ["FaBell", "Alert logic", "Rule-based thresholds with persistence, hysteresis and signal-quality gating, plus on-device artifact removal.", "Slides 10–15"],
    ["FaTachometerAlt", "Performance report", "Sample rate, DSP time, FIFO head-room, BLE latency and loss, alert latency and accuracy against a reference oximeter.", "Slides 16–21"],
  ];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 4.13, y = 1.75, w = 3.83, h = 4.0;
    card(s, x, y, w, h);
    await iconCircle(s, del[i][0], x + 0.35, y + 0.4, 0.95);
    T(s, del[i][1], { x: x + 0.35, y: y + 1.55, w: w - 0.7, h: 0.5, fontSize: i === 2 ? 19 : 22, bold: true, fontFace: "Segoe UI Semibold" });
    T(s, del[i][2], { x: x + 0.35, y: y + 2.2, w: w - 0.7, h: 1.25, fontSize: 14, color: K.sub });
  }
  T(s, [
    { text: "Edge/AI component: ", options: { bold: true, color: K.ink } },
    { text: "rule-based thresholds and artifact removal on the ESP32.   ", options: { color: K.sub } },
    { text: "Stack: ", options: { bold: true, color: K.ink } },
    { text: "ESP32 + MAX30102, BLE to a browser gateway, Node-RED.", options: { color: K.sub } },
  ], { x: 0.6, y: 6.1, w: 12.1, h: 0.4, fontSize: 14 });

  // ================= 3. AT A GLANCE =================
  s = content("Results at a glance", "Summary", "Introduction");
  const tiles = [
    ["4 / 4", "Anomalies detected", "0 false alerts in simulation", "FaCheckCircle", K.ok],
    ["2.3 bpm", "Heart-rate error (MAE)", "vs. Contec CMS50N, after fixes", "FaHeartbeat", K.rose],
    ["0.9 %", "SpO2 error (MAE)", "out-of-sample check, at rest", "FaLungs", K.rose],
    ["3 µs", "DSP time per sample", "< 0.1 % of the 39 ms budget", "FaMicrochip", K.rose],
    ["94 ms", "BLE round-trip (mean)", "0 of 330 packets lost", "FaBluetoothB", K.rose],
    ["15 / 32", "Sensor FIFO peak", "while the alarm sounds: no lost samples", "FaShieldAlt", K.ok],
  ];
  for (let i = 0; i < 6; i++) {
    const c = i % 3, r = Math.floor(i / 3);
    await statTile(s, 0.6 + c * 4.13, 1.65 + r * 2.65, 3.83, 2.45, ...tiles[i]);
  }

  // ================= 4. SECTION: PROTOTYPE =================
  pres.addSection({ title: "Prototype" });
  s = pres.addSlide({ masterName: "RG_SECTION", sectionTitle: "Prototype" });
  T(s, "01", { x: 0.8, y: 1.6, w: 3, h: 1.3, fontSize: 80, bold: true, color: K.rose, fontFace: "Segoe UI Semibold" });
  s.addText("Prototype", { placeholder: "title" });
  s.addText("Hardware, edge pipeline, BLE protocol and the Node-RED gateway", { placeholder: "body" });

  // ================= 5. HARDWARE =================
  s = content("The edge node", "01 · Prototype", "Prototype");
  const iw = 2.85, ih = iw * 1600 / 850, ix = 0.75, iy = 1.55;
  s.addImage({ path: IMG("board_hw.png"), x: ix, y: iy, w: iw, h: ih, altText: "Breadboard with ESP32, MAX30102, MLX90614, OLED and speaker" });
  const parts = [
    [470, 380, "FaMicrochip", "ESP32 Dev Module", "Edge compute: DSP, alert engine, BLE GATT server"],
    [387, 873, "FaThermometerHalf", "MLX90614", "Contact-less IR skin temperature"],
    [531, 922, "FaHeartbeat", "MAX30102", "RED + IR PPG sensor for HR and SpO2"],
    [720, 1080, "FaDesktop", "SSD1306 OLED 128×64", "Live vitals, signal quality, alert banner"],
    [756, 1404, "FaVolumeUp", "Speaker 4 Ω 3 W", "Local audible alarm"],
  ];
  for (let i = 0; i < parts.length; i++) {
    const [pxl, pyl, ic, name, desc] = parts[i];
    const cx = ix + (pxl - 150) / 850 * iw, cy = iy + (pyl - 150) / 1600 * ih;
    const cardY = 1.55 + i * 1.04, cardX = 4.55;
    arrow(s, cx, cy, cardX - 0.05, cardY + 0.42, K.rose, 1.25);
    s.addShape(pres.shapes.OVAL, { x: cx - 0.1, y: cy - 0.1, w: 0.2, h: 0.2, fill: { color: K.rose }, line: { color: K.white, width: 2 } });
    card(s, cardX, cardY, 4.35, 0.86, { r: 0.1 });
    await iconCircle(s, ic, cardX + 0.15, cardY + 0.14, 0.58);
    T(s, name, { x: cardX + 0.88, y: cardY + 0.1, w: 3.35, h: 0.32, fontSize: 15, bold: true });
    T(s, desc, { x: cardX + 0.88, y: cardY + 0.43, w: 3.4, h: 0.32, fontSize: 12, color: K.sub });
  }
  card(s, 9.2, 1.55, 3.5, 4.98);
  T(s, "Specs", { x: 9.5, y: 1.8, w: 3, h: 0.35, fontSize: 16, bold: true, color: K.rose });
  const specs = [["CPU", "Dual-core 240 MHz"], ["Sampling", "100 sps, 4× avg → 25.9 Hz"], ["Radio", "BLE GATT, 3 characteristics"], ["Flash", "1.14 MB used (86 %)"], ["RAM", "43 kB static (13 %)"], ["Power", "USB, from the laptop"]];
  specs.forEach(([a, b], i) => {
    T(s, a, { x: 9.5, y: 2.3 + i * 0.68, w: 2.9, h: 0.26, fontSize: 11, color: K.muted, bold: true });
    T(s, b, { x: 9.5, y: 2.55 + i * 0.68, w: 3.0, h: 0.32, fontSize: 14, color: K.ink });
  });

  // ================= 6. ARCHITECTURE =================
  s = content("From fingertip to dashboard", "01 · Prototype · Architecture", "Prototype");
  const nodes = [
    ["FaHeartbeat", "MAX30102", "RED/IR PPG\n100 sps"],
    ["FaMicrochip", "ESP32 edge", "DSP · artifact filter\nalert engine"],
    ["FaBluetoothB", "BLE GATT", "data 1 Hz · alerts\nstats 5 s"],
    ["FaLaptop", "Web app", "Edge · Web Bluetooth\nrelay + RTT ping"],
    ["FaProjectDiagram", "Node-RED", "HTTP in · switch\nwatchdog"],
    ["FaChartLine", "Dashboard", "gauges · alert log\nCSV · notify hook"],
  ];
  const nw = 1.78, ng = 0.284, ny = 2.05, nh = 2.1;
  for (let i = 0; i < nodes.length; i++) {
    const x = 0.6 + i * (nw + ng);
    const edge = i === 1;
    card(s, x, ny, nw, nh, { fill: edge ? K.night : K.white, line: edge ? K.rose : K.roseLight, lineW: edge ? 1.5 : 0.75 });
    await iconCircle(s, nodes[i][0], x + (nw - 0.7) / 2, ny + 0.25, 0.7, edge ? K.rose : K.roseLight, edge ? K.white : K.rose);
    T(s, nodes[i][1], { x: x + 0.08, y: ny + 1.05, w: nw - 0.16, h: 0.35, fontSize: 15, bold: true, align: "center", color: edge ? K.white : K.ink });
    T(s, nodes[i][2], { x: x + 0.08, y: ny + 1.42, w: nw - 0.16, h: 0.6, fontSize: 11, align: "center", color: edge ? K.sideText : K.sub });
    if (i < nodes.length - 1) arrow(s, x + nw + 0.03, ny + nh / 2, x + nw + ng - 0.03, ny + nh / 2);
  }
  const bands = [[0, 2, "EDGE: measures and decides", "rose"], [2, 4, "RELAY: transports", "unk"], [4, 6, "GATEWAY: logs, shows, watches", "ok"]];
  for (const [a, b, t, k] of bands) {
    const x = 0.6 + a * (nw + ng), w = (b - a) * nw + (b - a - 1) * ng;
    pill(s, x, ny + nh + 0.2, t, k, w);
  }
  card(s, 0.6, 4.95, 12.12, 1.6);
  T(s, "BLE protocol: one service, three characteristics", { x: 0.9, y: 5.1, w: 8, h: 0.35, fontSize: 15, bold: true });
  const chars = [["data · notify 1 Hz", "seq, bpm, SpO2, temp, quality, perfusion, alert mask, artifact flags"], ["alert · on event", "code, level, raised/cleared, value, on-device latency"], ["stats · every 5 s", "sample rate, DSP µs, loop µs, FIFO max, heap, beats ok/rejected + PONG"]];
  chars.forEach(([a, b], i) => {
    const x = 0.9 + i * 3.97;
    T(s, a, { x, y: 5.55, w: 3.75, h: 0.3, fontSize: 13, bold: true, color: K.rose });
    T(s, b, { x, y: 5.85, w: 3.75, h: 0.6, fontSize: 12, color: K.sub });
  });

  // ================= 7. EDGE PIPELINE =================
  s = content("On-device signal pipeline", "01 · Prototype · Edge processing", "Prototype");
  const steps = [
    ["1", "FIFO drain", "100 sps, 4× averaging; measured 25.9 Hz sample clock"],
    ["2", "Filter", "DC and AC exponential averages, normalised pulse wave"],
    ["3", "Beat detection", "Peak detection with refractory period"],
    ["4", "IBI check", "Median of last 8 intervals, ±25 % else rejected"],
    ["5", "Vitals", "HR average, SpO2 by ratio-of-ratios, perfusion index"],
    ["6", "Quality 0–100", "Gates the alert rules (≥ 60 required)"],
  ];
  const sw = 1.88, sg = 0.164;
  for (let i = 0; i < steps.length; i++) {
    const x = 0.6 + i * (sw + sg), y = 1.65;
    card(s, x, y, sw, 2.15);
    s.addShape(pres.shapes.OVAL, { x: x + 0.22, y: y + 0.22, w: 0.5, h: 0.5, fill: { color: K.rose }, line: { color: K.rose } });
    T(s, steps[i][0], { x: x + 0.22, y: y + 0.22, w: 0.5, h: 0.5, fontSize: 16, bold: true, color: K.white, align: "center", valign: "middle" });
    T(s, steps[i][1], { x: x + 0.22, y: y + 0.85, w: sw - 0.4, h: 0.35, fontSize: 15, bold: true });
    T(s, steps[i][2], { x: x + 0.22, y: y + 1.2, w: sw - 0.38, h: 0.85, fontSize: 11, color: K.sub });
    if (i < steps.length - 1) arrow(s, x + sw + 0.01, y + 0.47, x + sw + sg - 0.01, y + 0.47, K.rose, 1.5);
  }
  T(s, "Artifact removal: every sample and every beat is checked", { x: 0.6, y: 4.15, w: 9, h: 0.4, fontSize: 18, bold: true, fontFace: "Segoe UI Semibold" });
  const arts = [
    ["FaBolt", "Saturation", "ADC ≥ 262 000 counts", "quality −50"],
    ["FaHandPaper", "Motion", "DC jump > 8 %, held 2 s", "quality −50"],
    ["FaTint", "Low perfusion", "Perfusion index < 0.15 %", "quality −30"],
    ["FaHeartBroken", "No beat", "No valid beat for 3 s", "quality −40"],
  ];
  for (let i = 0; i < 4; i++) {
    const x = 0.6 + i * 3.08, y = 4.7;
    card(s, x, y, 2.86, 1.85);
    await iconCircle(s, arts[i][0], x + 0.22, y + 0.25, 0.6, K.warnBg, K.warn);
    T(s, arts[i][1], { x: x + 0.95, y: y + 0.3, w: 1.85, h: 0.35, fontSize: 15, bold: true });
    T(s, arts[i][2], { x: x + 0.22, y: y + 0.98, w: 2.5, h: 0.3, fontSize: 12, color: K.sub });
    pill(s, x + 0.22, y + 1.35, arts[i][3], "warn", 1.25);
  }

  // ================= 8. NODE-RED =================
  s = content("Node-RED gateway", "01 · Prototype · Gateway", "Prototype");
  const nrW = 7.5, nrH = nrW * 1091 / 1600;
  s.addImage({ path: IMG("nodered.png"), x: 0.6, y: 1.6, w: nrW, h: nrH, altText: "Node-RED flow RoseGuard Gateway: POST /roseguard, parse and enrich, switch by packet type, gauges, CSV files, watchdog, alert popup and log" });
  const nr = [
    ["FaInbox", "POST /roseguard", "Every packet relayed by the web app"],
    ["FaRandom", "Parse + route", "Adds relay latency and loss; splits by type"],
    ["FaChartLine", "Live dashboard", "HR/SpO2 gauges, trend, alert log, perf table"],
    ["FaDatabase", "CSV logging", "roseguard-data.csv · roseguard-alerts.csv"],
    ["FaStopwatch", "10 s watchdog", "Raises an alert if the node goes silent"],
  ];
  for (let i = 0; i < nr.length; i++) {
    const y = 1.6 + i * 1.03;
    card(s, 8.45, y, 4.27, 0.88, { r: 0.1 });
    await iconCircle(s, nr[i][0], 8.6, y + 0.15, 0.58);
    T(s, nr[i][1], { x: 9.33, y: y + 0.1, w: 3.3, h: 0.32, fontSize: 15, bold: true });
    T(s, nr[i][2], { x: 9.33, y: y + 0.44, w: 3.3, h: 0.32, fontSize: 12, color: K.sub });
  }

  s = content("The dashboard", "01 · Prototype · Web app", "Prototype");
  const dbW = 8.55, dbH = dbW * 880 / 1874;
  card(s, 0.6, 1.95, dbW, dbH, { r: 0.12 });
  s.addImage({ path: IMG("dashboard.png"), x: 0.6, y: 1.95, w: dbW, h: dbH, altText: "RoseGuard web dashboard connected over Bluetooth: SpO2 97 %, heart rate 95 bpm, temperature 27.2 °C, signal quality 100, BLE link 0 packets lost and 91 ms average RTT, edge node performance 26 Hz sample rate" });
  const db = [
    ["FaHeartbeat", "Live vitals", "Same values as the OLED"],
    ["FaSignal", "Signal quality", "Score, perfusion index, artifacts"],
    ["FaBluetoothB", "BLE link", "Packet loss and RTT from pings"],
    ["FaMicrochip", "Edge performance", "Reported by the ESP32 itself"],
  ];
  for (let i = 0; i < db.length; i++) {
    const y = 1.95 + i * 1.02;
    card(s, 9.45, y, 3.27, 0.86, { r: 0.1 });
    await iconCircle(s, db[i][0], 9.6, y + 0.14, 0.58);
    T(s, db[i][1], { x: 10.33, y: y + 0.1, w: 2.35, h: 0.32, fontSize: 15, bold: true });
    T(s, db[i][2], { x: 10.33, y: y + 0.44, w: 2.35, h: 0.32, fontSize: 12, color: K.sub });
  }

  // ================= 9. REFERENCE PHOTO =================
  s = content("Checked against a reference oximeter", "01 · Prototype · Validation setup", "Prototype");
  s.addImage({ path: IMG("photo_ref.png"), x: 0.6, y: 1.55, w: 5.05, h: 5.05 * 1191 / 1200, altText: "Finger on the RoseGuard sensor with the OLED showing pulse 87, next to a Contec CMS50N oximeter showing 86 bpm and 96 percent" });
  card(s, 6.1, 1.55, 6.62, 2.6);
  T(s, "Same moment, two devices", { x: 6.45, y: 1.75, w: 6, h: 0.35, fontSize: 16, bold: true });
  const cmp = [["RoseGuard OLED", "87", "bpm", K.rose], ["Contec CMS50N", "86", "bpm", K.ink]];
  cmp.forEach(([lbl, v, u, c], i) => {
    const x = 6.45 + i * 3.1;
    T(s, lbl, { x, y: 2.2, w: 2.9, h: 0.3, fontSize: 12, color: K.muted, bold: true });
    T(s, [{ text: v, options: { fontSize: 54, bold: true, color: c, fontFace: "Segoe UI Semibold" } }, { text: " " + u, options: { fontSize: 18, color: K.sub } }], { x, y: 2.5, w: 2.9, h: 1.0, valign: "middle" });
  });
  pill(s, 6.45, 3.65, "Heart rate agrees within 1 bpm", "ok", 3.0);
  card(s, 6.1, 4.4, 6.62, 1.55, { fill: K.warnBg, line: K.warnBd, noShadow: true });
  await iconCircle(s, "FaWrench", 6.4, 4.65, 0.6, K.white, K.warn);
  T(s, "SpO2 was still 100 % here: fixed", { x: 7.2, y: 4.7, w: 5.3, h: 0.35, fontSize: 15, bold: true, color: K.warn });
  T(s, "Taken before the SpO2 recalibration: the old offset (+12) clamped SpO2 at 100 % while the CMS50N read 96 %. Refitting the offset (−2.3) cut the SpO2 error from 3.6 % to 0.9 %.", { x: 7.2, y: 5.05, w: 5.3, h: 0.85, fontSize: 12, color: K.ink });
  card(s, 6.1, 6.1, 6.62, 0.5, { fill: K.roseLight, line: K.roseLight, noShadow: true, r: 0.1 });
  s.addImage({ data: await icon("FaHandPointUp", K.rose), x: 6.3, y: 6.17, w: 0.36, h: 0.36 });
  T(s, [{ text: "How to measure: ", options: { bold: true, color: K.roseDark } }, { text: "use the pad of the finger on the sensor, not the tip.", options: { color: K.ink } }], { x: 6.8, y: 6.1, w: 5.8, h: 0.5, fontSize: 13, valign: "middle" });

  // ================= 10. SECTION: ALERT LOGIC =================
  pres.addSection({ title: "Alert logic" });
  s = pres.addSlide({ masterName: "RG_SECTION", sectionTitle: "Alert logic" });
  T(s, "02", { x: 0.8, y: 1.6, w: 3, h: 1.3, fontSize: 80, bold: true, color: K.rose, fontFace: "Segoe UI Semibold" });
  s.addText("Alert logic", { placeholder: "title" });
  s.addText("Rule-based thresholds that tolerate noise, and how they behaved in simulation, exercise and motion", { placeholder: "body" });

  // ================= 11. RULES =================
  s = content("Three rules, decided on the device", "02 · Alert logic · Thresholds", "Alert logic");
  const rules = [
    ["FaLungs", "SpO2 low", [["Warning", "< 92 %", "warn"], ["Critical", "< 88 %", "crit"]], "Must hold 10 s", "Clears at threshold + 2 %"],
    ["FaArrowUp", "Heart rate high", [["Warning", "> 120 bpm", "warn"], ["Critical", "> 150 bpm", "crit"]], "Must hold 15 s", "Clears at threshold − 5 bpm"],
    ["FaArrowDown", "Heart rate low", [["Warning", "< 50 bpm", "warn"], ["Critical", "< 40 bpm", "crit"]], "Must hold 15 s", "Clears at threshold + 5 bpm"],
  ];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 4.13, y = 1.65, w = 3.83, h = 3.45;
    card(s, x, y, w, h);
    await iconCircle(s, rules[i][0], x + 0.3, y + 0.3, 0.75);
    T(s, rules[i][1], { x: x + 1.2, y: y + 0.45, w: w - 1.4, h: 0.45, fontSize: 19, bold: true, fontFace: "Segoe UI Semibold" });
    rules[i][2].forEach(([lv, val, k], j) => {
      const yy = y + 1.3 + j * 0.55;
      pill(s, x + 0.3, yy, lv, k, 1.15);
      T(s, val, { x: x + 1.6, y: yy - 0.03, w: 2, h: 0.38, fontSize: 18, bold: true, valign: "middle" });
    });
    T(s, [{ text: rules[i][3], options: { bold: true, breakLine: true } }, { text: rules[i][4], options: { color: K.sub } }], { x: x + 0.3, y: y + 2.5, w: w - 0.6, h: 0.75, fontSize: 13 });
  }
  card(s, 0.6, 5.35, 12.12, 1.25, { fill: K.night, line: K.night });
  const gates = [["FaFilter", "Quality ≥ 60", "rules frozen below it"], ["FaHandPointUp", "Finger detected", "no alerts on an empty sensor"], ["FaRedo", "Reminder every 5 s", "while an alert stays active"], ["FaVolumeUp", "Local first", "speaker + OLED, then BLE"]];
  for (let i = 0; i < 4; i++) {
    const x = 0.9 + i * 3.0;
    await iconCircle(s, gates[i][0], x, 5.58, 0.6, K.rose, K.white);
    T(s, gates[i][1], { x: x + 0.75, y: 5.58, w: 2.2, h: 0.3, fontSize: 14, bold: true, color: K.white });
    T(s, gates[i][2], { x: x + 0.75, y: 5.88, w: 2.2, h: 0.3, fontSize: 11, color: K.sideText });
  }

  // ================= 12. STATE MACHINE =================
  s = content("Each rule is a small state machine", "02 · Alert logic · Behaviour", "Alert logic");
  const st = [["NORMAL", K.ok, K.okBg, "FaCheckCircle"], ["PENDING", K.warn, K.warnBg, "FaHourglassHalf"], ["ALERT", K.crit, K.critBg, "FaBell"]];
  const stX = [1.15, 5.2, 9.25], stY = 2.0, stW = 2.7, stH = 1.45;
  for (let i = 0; i < 3; i++) {
    card(s, stX[i], stY, stW, stH, { fill: st[i][2], line: st[i][1], lineW: 1.5 });
    await iconCircle(s, st[i][3], stX[i] + 0.3, stY + 0.4, 0.65, K.white, st[i][1]);
    T(s, st[i][0], { x: stX[i] + 1.05, y: stY + 0.45, w: 1.6, h: 0.55, fontSize: 22, bold: true, color: st[i][1], valign: "middle", fontFace: "Segoe UI Semibold" });
  }
  arrow(s, stX[0] + stW + 0.05, stY + 0.5, stX[1] - 0.05, stY + 0.5, K.warn, 2);
  T(s, "value past threshold", { x: stX[0] + stW, y: stY + 0.05, w: 1.35, h: 0.4, fontSize: 10, color: K.warn, align: "center" });
  arrow(s, stX[1] - 0.05, stY + 1.0, stX[0] + stW + 0.05, stY + 1.0, K.ok, 2);
  T(s, "goes away", { x: stX[0] + stW, y: stY + 1.05, w: 1.35, h: 0.3, fontSize: 10, color: K.ok, align: "center" });
  arrow(s, stX[1] + stW + 0.05, stY + 0.72, stX[2] - 0.05, stY + 0.72, K.crit, 2);
  T(s, "held 10 s / 15 s", { x: stX[1] + stW, y: stY + 0.3, w: 1.35, h: 0.4, fontSize: 10, color: K.crit, align: "center" });
  // return path ALERT -> NORMAL (below)
  const ry = stY + stH + 0.45;
  s.addShape(pres.shapes.LINE, { x: stX[2] + stW / 2, y: stY + stH, w: 0.001, h: 0.45, line: { color: K.ok, width: 2 } });
  s.addShape(pres.shapes.LINE, { x: stX[0] + stW / 2, y: ry, w: stX[2] - stX[0], h: 0.001, line: { color: K.ok, width: 2 } });
  arrow(s, stX[0] + stW / 2, ry, stX[0] + stW / 2, stY + stH + 0.04, K.ok, 2);
  T(s, "back past threshold ± margin (hysteresis) → \"cleared\" packet", { x: 3.6, y: ry + 0.08, w: 6.2, h: 0.3, fontSize: 12, color: K.ok, align: "center", bold: true });
  const why = [
    ["FaHourglassHalf", "Persistence", "A value must stay out of range for 10 s (SpO2) or 15 s (HR). Single bad beats cannot alarm."],
    ["FaExchangeAlt", "Hysteresis", "Clearing needs a margin (2 % / 5 bpm), so values hovering at the threshold do not flicker."],
    ["FaFilter", "Quality gate", "Below quality 60 the state machine is frozen: motion and poor contact are ignored."],
  ];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 4.13, y = 4.55;
    card(s, x, y, 3.83, 2.0);
    await iconCircle(s, why[i][0], x + 0.25, y + 0.25, 0.6);
    T(s, why[i][1], { x: x + 1.0, y: y + 0.35, w: 2.7, h: 0.4, fontSize: 16, bold: true });
    T(s, why[i][2], { x: x + 0.25, y: y + 1.0, w: 3.35, h: 0.9, fontSize: 12, color: K.sub });
  }

  // ================= 13. ALERTS IN ACTION (video) =================
  s = content("Alerts in action", "02 · Alert logic · Simulation scenario on the real board", "Alert logic");
  const shots = [
    ["oled_20.png", "Normal", "ok", "Pulse 76 bpm · SpO2 97 %"],
    ["oled_55.png", "OXIGEN SCAZUT", "crit", "SpO2 86 % → critical after 10 s"],
    ["oled_120.png", "PULS RIDICAT", "warn", "135 bpm → warning after 15 s"],
    ["oled_133.png", "MISCARE", "unk", "Motion flagged, quality drops"],
  ];
  const shW = 2.85, shG = 0.24;
  for (let i = 0; i < 4; i++) {
    const x = 0.6 + i * (shW + shG), y = 1.55;
    card(s, x, y, shW, 4.05);
    s.addImage({ path: IMG(shots[i][0]), x: x + 0.14, y: y + 0.14, w: shW - 0.28, h: shW - 0.28, altText: "OLED showing " + shots[i][1] });
    pill(s, x + 0.14, y + shW + 0.02, shots[i][1], shots[i][2], shW - 0.28);
    T(s, shots[i][3], { x: x + 0.14, y: y + shW + 0.45, w: shW - 0.28, h: 0.6, fontSize: 12, color: K.sub, align: "center" });
  }
  // scenario timeline
  const tl = [[0, 30, "normal", K.okBd], [30, 70, "desaturation 86 %", K.critBd], [70, 90, "recovery", K.okBd], [90, 130, "tachycardia 135 bpm", K.warnBd], [130, 145, "motion", "B0BEC5"], [145, 160, "", K.okBd]];
  const tx = 0.6, tw = 12.12, ty = 5.95;
  for (const [a, b, lbl, c] of tl) {
    const x = tx + a / 160 * tw, w = (b - a) / 160 * tw;
    s.addShape(pres.shapes.RECTANGLE, { x, y: ty, w, h: 0.38, fill: { color: c }, line: { color: K.white, width: 1.5 } });
    if (lbl) T(s, lbl, { x, y: ty, w, h: 0.38, fontSize: 10, bold: true, color: K.ink, align: "center", valign: "middle" });
  }

  await slidesTestIntro();
  await slideT1Samples();
  // ================= 14. T1 RESULTS =================
  s = content("T1 simulation: every anomaly caught, no false alarms", "", "Tests and samples");
  const t1 = [["4 / 4", "anomaly episodes detected", K.ok], ["0", "false alerts", K.ok], ["0 / 3", "alerts during motion phases", K.ok], ["0 / 349", "packets lost", K.ok]];
  for (let i = 0; i < 4; i++) {
    const y = 1.6 + i * 1.17;
    card(s, 0.6, y, 4.1, 1.0, { r: 0.1 });
    T(s, t1[i][0], { x: 0.85, y: y + 0.06, w: 1.75, h: 0.88, fontSize: 30, bold: true, color: t1[i][2], valign: "middle", fontFace: "Segoe UI Semibold" });
    T(s, t1[i][1], { x: 2.6, y: y + 0.06, w: 2.0, h: 0.88, fontSize: 13, color: K.ink, valign: "middle" });
  }
  card(s, 5.0, 1.6, 7.72, 4.5);
  s.addChart(pres.charts.BAR, [
    { name: "Averaging lag", labels: ["SpO2 low", "HR high"], values: [6.1, 8.5] },
    { name: "Persistence window (measured)", labels: ["SpO2 low", "HR high"], values: [10.1, 15.2] },
  ], Object.assign({}, chartText, {
    x: 5.2, y: 1.72, w: 7.35, h: 4.28, barDir: "bar", barGrouping: "stacked",
    chartColors: ["F8BBD9", K.rose], showValue: true, dataLabelPosition: "ctr", dataLabelFormatCode: "0.0 \"s\"",
    showTitle: true, title: "Anomaly start → alert (s)", titleColor: K.ink, titleFontSize: 15,
    showLegend: true, legendPos: "b", legendColor: K.sub,
    valGridLine: { color: "F3D6E3", size: 0.75 }, catGridLine: { style: "none" }, valAxisMaxVal: 26, valAxisMinVal: 0,
    valAxisLabelFormatCode: "0", barGapWidthPct: 60,
  }));
  T(s, "Totals: SpO2 16.2 s · HR 23–24 s. The persistence part matches config.h to ≤ 0.2 s; the rest is the smoothing of the averages. Two cycles agreed within 1 s.", { x: 0.6, y: 6.32, w: 12.1, h: 0.3, fontSize: 12, color: K.sub });

  await slideChain();
  await slideSamples("T2 at rest: all 21 reference samples", T2, "Heart rate (bpm), 12 Dec, before the fixes", 75, 125, [["HR error 4.6 bpm", "warn"], ["SpO2 read 100 %", "crit"], ["2 outliers, quality 60", "unk"]]);
  await slideSamples("T2b after the fixes: all 11 reference samples", T2B, "Heart rate (bpm), 13 Dec, after the fixes", 95, 115, [["HR error 2.3 bpm", "ok"], ["SpO2 error 0.9 %", "ok"], ["Sample clock 25.85–25.89 Hz", "rose"]]);
  // ================= 15. T4 EXERCISE =================
  s = content("T4 exercise: a real tachycardia alert", "", "Tests and samples");
  card(s, 0.6, 1.55, 7.9, 5.0);
  const times = ["10:25:00", "10:25:30", "10:26:00", "10:26:30", "10:27:00", "10:27:30", "10:28:00", "10:28:30", "10:29:00", "10:29:30", "10:30:00"];
  s.addChart(pres.charts.LINE, [
    { name: "RoseGuard", labels: times, values: [153, 141, 129, 123, 125, 119, 118, 119, 121, 116, 115] },
    { name: "CMS50N reference", labels: times, values: [148, 135, 125, 123, 122, 121, 117, 116, 119, 115, 112] },
    { name: "Alert threshold 120", labels: times, values: Array(11).fill(120) },
  ], Object.assign({}, chartText, {
    x: 0.75, y: 1.7, w: 7.6, h: 4.7, chartColors: [K.rose, K.unk, K.warn], lineSize: 2.5, lineDataSymbol: "circle", lineDataSymbolSize: 6,
    showTitle: true, title: "Heart rate (bpm), seated after ~3 min of exercise", titleColor: K.ink, titleFontSize: 14,
    showLegend: true, legendPos: "b", legendColor: K.sub, valAxisMinVal: 105, valAxisMaxVal: 160, valAxisMajorUnit: 10,
    valGridLine: { color: "F3D6E3", size: 0.75 }, catGridLine: { style: "none" }, catAxisLabelFontSize: 10,
  }));
  const ev = [
    ["10:25:00", "First reading", "152 bpm vs 148 reference", "unk"],
    ["10:25:14", "HR-high alert raised", "15.1 s after onset (config: 15 s)", "warn"],
    ["10:27:28 – 10:29:05", "Hovering at 117–121 bpm", "hysteresis keeps it steady, no flicker", "rose"],
    ["10:29:58", "Alert cleared", "at 115 bpm (120 − 5)", "ok"],
  ];
  for (let i = 0; i < ev.length; i++) {
    const y = 1.55 + i * 1.05;
    card(s, 8.8, y, 3.92, 0.95, { r: 0.1 });
    pill(s, 8.95, y + 0.1, ev[i][0], ev[i][3], ev[i][0].length > 10 ? 1.75 : 0.95);
    T(s, ev[i][1], { x: 8.95, y: y + 0.46, w: 3.7, h: 0.25, fontSize: 13, bold: true });
    T(s, ev[i][2], { x: 8.95, y: y + 0.69, w: 3.7, h: 0.22, fontSize: 11, color: K.sub });
  }
  card(s, 8.8, 5.8, 3.92, 0.8, { fill: K.night, line: K.night });
  T(s, [{ text: "2.7 bpm", options: { fontSize: 24, bold: true, color: K.white, fontFace: "Segoe UI Semibold" } }, { text: "  HR error at 112–148 bpm", options: { fontSize: 12, color: K.sideText } }], { x: 9.0, y: 5.8, w: 3.6, h: 0.8, valign: "middle" });

  await slideSamples("T4 exercise: all 11 reference samples", T4, "Heart rate (bpm), seated after exercise", 105, 160, [["HR error 2.7 bpm", "ok"], ["SpO2 97 % vs 97–99 %", "rose"], ["First SpO2 settling", "unk"]]);
  await slideT3Timeline();
  // ================= 16. T3 MOTION =================
  s = content("T3 motion: detected, ignored, no false alarm", "", "Tests and samples");
  const colX = [0.6, 3.75];
  const cmpRows = [["Mean signal quality", "79.8", "15.0"], ["Time with alerts enabled", "84 %", "0 %"], ["Alerts raised", "0", "0"]];
  [["Still", "238 s", "ok", "FaCouch"], ["Moving", "179 s", "unk", "FaHandPaper"]].forEach(([h, d, k, ic], i) => {
    card(s, colX[i], 1.55, 2.95, 4.25);
  });
  for (let i = 0; i < 2; i++) {
    const [h, d, k, ic] = [["Still", "238 s", "ok", "FaCouch"], ["Moving", "179 s", "unk", "FaHandPaper"]][i];
    await iconCircle(s, ic, colX[i] + 0.25, 1.75, 0.6, i ? K.unkBg : K.okBg, i ? K.unk : K.ok);
    T(s, h, { x: colX[i] + 1.0, y: 1.75, w: 1.8, h: 0.35, fontSize: 18, bold: true });
    T(s, d, { x: colX[i] + 1.0, y: 2.08, w: 1.8, h: 0.3, fontSize: 12, color: K.sub });
    cmpRows.forEach((r, j) => {
      const y = 2.65 + j * 1.0;
      T(s, r[1 + i], { x: colX[i] + 0.25, y, w: 2.5, h: 0.55, fontSize: 28, bold: true, color: i ? K.unk : K.ok, fontFace: "Segoe UI Semibold" });
      T(s, r[0], { x: colX[i] + 0.25, y: y + 0.52, w: 2.6, h: 0.3, fontSize: 11, color: K.sub });
    });
  }
  card(s, 0.6, 6.0, 6.1, 0.6, { fill: K.okBg, line: K.okBd, noShadow: true });
  T(s, "14 / 14 movement bursts flagged from their first second", { x: 0.8, y: 6.0, w: 5.8, h: 0.6, fontSize: 14, bold: true, color: K.ok, valign: "middle" });
  card(s, 7.0, 1.55, 5.72, 5.05, { fill: K.warnBg, line: K.warnBd, noShadow: true });
  await iconCircle(s, "FaSearch", 7.3, 1.8, 0.65, K.white, K.warn);
  T(s, "Weak spot found and documented", { x: 8.1, y: 1.92, w: 4.4, h: 0.4, fontSize: 17, bold: true, color: K.warn });
  T(s, [
    { text: "After a 17 s burst the finger was briefly lost and re-acquired. The first beat seeded the HR average directly, showing ", options: {} },
    { text: "194 bpm", options: { bold: true } },
    { text: " with quality 100 for 11 s.", options: { breakLine: true } },
    { text: " ", options: { breakLine: true, fontSize: 6 } },
    { text: "No alarm: the 15 s persistence window absorbed it, with only 4 s to spare.", options: { bold: true, breakLine: true } },
    { text: " ", options: { breakLine: true, fontSize: 6 } },
    { text: "Proposed fix: a warm-up of ≥ 4 consistent beats after re-acquisition, seeding the average from their median.", options: { color: K.sub } },
  ], { x: 7.3, y: 2.65, w: 5.2, h: 3.7, fontSize: 14 });

  // ================= 17. SECTION: PERFORMANCE =================
  pres.addSection({ title: "Real-time performance" });
  s = pres.addSlide({ masterName: "RG_SECTION", sectionTitle: "Real-time performance" });
  T(s, "04", { x: 0.8, y: 1.6, w: 3, h: 1.3, fontSize: 80, bold: true, color: K.rose, fontFace: "Segoe UI Semibold" });
  s.addText("Real-time performance", { placeholder: "title" });
  s.addText("Timing on the ESP32, the BLE and gateway link, and accuracy against the reference", { placeholder: "body" });

  // ================= 18. EDGE TIMING =================
  s = content("The ESP32 is barely working", "03 · Performance · Edge node", "Real-time performance");
  const kp = [["25.9 Hz", "Sample rate", "measured, 25.85–25.89", "FaWaveSquare"], ["3 µs", "DSP per sample", "24 µs worst", "FaMicrochip"], ["7.2 ms", "Main loop", "mean period, at rest", "FaSyncAlt"], ["121 kB", "Free heap", "stable, no leak", "FaMemory"]];
  for (let i = 0; i < 4; i++) await statTile(s, 0.6 + i * 3.08, 1.55, 2.86, 2.45, ...kp[i]);
  // FIFO card
  card(s, 0.6, 4.25, 6.0, 2.35);
  T(s, "Sensor FIFO while the alarm sounds", { x: 0.9, y: 4.45, w: 5.5, h: 0.35, fontSize: 16, bold: true });
  T(s, "The blocking alarm pattern stalls the loop for up to 584 ms; the 32-sample FIFO absorbs it.", { x: 0.9, y: 4.85, w: 5.5, h: 0.55, fontSize: 12, color: K.sub });
  const bx = 0.9, bw = 5.4, by = 5.55;
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: bx, y: by, w: bw, h: 0.42, rectRadius: 0.21, fill: { color: K.roseLight }, line: { color: K.roseLight } });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: bx, y: by, w: bw * 15 / 32, h: 0.42, rectRadius: 0.21, fill: { color: K.rose }, line: { color: K.rose } });
  T(s, "15 of 32 used", { x: bx + 0.15, y: by, w: 2.4, h: 0.42, fontSize: 12, bold: true, color: K.white, valign: "middle" });
  T(s, "≈ 2× margin, 0 samples lost", { x: bx + 2.7, y: by, w: 2.55, h: 0.42, fontSize: 12, bold: true, color: K.roseDark, valign: "middle", align: "right" });
  // memory card
  card(s, 6.85, 4.25, 5.87, 2.35);
  T(s, "Memory footprint", { x: 7.15, y: 4.45, w: 5.3, h: 0.35, fontSize: 16, bold: true });
  const mem = [["Flash", 86, "1.14 of 1.31 MB"], ["RAM (static)", 13, "43 of 328 kB"]];
  mem.forEach(([l, p, d], i) => {
    const y = 4.95 + i * 0.75;
    T(s, l, { x: 7.15, y, w: 1.5, h: 0.4, fontSize: 13, bold: true, valign: "middle" });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 8.65, y: y + 0.07, w: 2.3, h: 0.26, rectRadius: 0.13, fill: { color: K.roseLight }, line: { color: K.roseLight } });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 8.65, y: y + 0.07, w: Math.max(0.26, 2.3 * p / 100), h: 0.26, rectRadius: 0.13, fill: { color: K.rose }, line: { color: K.rose } });
    T(s, p + " %  ·  " + d, { x: 11.05, y, w: 1.6, h: 0.4, fontSize: 11, color: K.sub, valign: "middle" });
  });

  // ================= 20. ACCURACY =================
  s = content("Accuracy: two fixes, measured twice", "03 · Performance · vs. Contec CMS50N", "Real-time performance");
  card(s, 0.6, 1.55, 6.4, 5.05);
  s.addChart(pres.charts.BAR, [
    { name: "Before fixes (12 Dec)", labels: ["Heart rate (bpm)", "SpO2 (%)"], values: [4.6, 3.6] },
    { name: "After fixes (13 Dec)", labels: ["Heart rate (bpm)", "SpO2 (%)"], values: [2.3, 0.9] },
  ], Object.assign({}, chartText, {
    x: 0.8, y: 1.7, w: 6.0, h: 4.75, barDir: "col", barGrouping: "clustered", chartColors: ["CFD8DC", K.rose], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.0",
    showTitle: true, title: "Mean absolute error vs. reference", titleColor: K.ink, titleFontSize: 14, showLegend: true, legendPos: "b", legendColor: K.sub,
    valGridLine: { color: "F3D6E3", size: 0.75 }, catGridLine: { style: "none" }, valAxisMinVal: 0, valAxisMaxVal: 5.5, valAxisLabelFormatCode: "0", barGapWidthPct: 60,
  }));
  const fixes = [
    ["FaClock", "The sensor's clock", "The MAX30102 runs at 25.9 Hz, not the nominal 25 Hz, so every beat interval was 3.5 % too long and HR read low (−2.9 %). The firmware now measures the real sample period.", "HR bias −2.6 → +1.7 bpm"],
    ["FaSlidersH", "SpO2 calibration", "The old offset (+12) pinned SpO2 at 100 %. The offset was refitted on the 12 Dec readings (−2.3) and checked on a new session the next day.", "SpO2 MAE 3.6 → 0.9 %"],
  ];
  for (let i = 0; i < 2; i++) {
    const y = 1.55 + i * 2.58;
    card(s, 7.3, y, 5.42, 2.42);
    await iconCircle(s, fixes[i][0], 7.55, y + 0.25, 0.62);
    T(s, fixes[i][1], { x: 8.35, y: y + 0.35, w: 4.2, h: 0.4, fontSize: 16, bold: true });
    T(s, fixes[i][2], { x: 7.55, y: y + 0.98, w: 4.95, h: 0.95, fontSize: 12, color: K.sub });
    pill(s, 7.55, y + 1.92, fixes[i][3], "ok", 2.55);
  }

  // ================= 21. ARTIFACT TABLE =================
  s = content("Artifact removal across all real sessions", "03 · Performance · Signal quality", "Real-time performance");
  const hdr = (t) => ({ text: t, options: { bold: true, color: K.white, fill: { color: K.night }, fontSize: 13, valign: "middle" } });
  const cell = (t, o = {}) => ({ text: t, options: Object.assign({ fontSize: 14, color: K.ink, valign: "middle" }, o) });
  const rowsT = [
    [hdr("Session"), hdr("Beats rejected"), hdr("Time flagged motion"), hdr("Time quality ≥ 60"), hdr("Mean quality"), hdr("False alerts")],
    [cell("At rest, 12 Dec", { bold: true }), cell("22.8 %"), cell("1.2 %"), cell("84.2 %"), cell("82.4"), cell("0", { bold: true, color: K.ok })],
    [cell("At rest after fixes, 13 Dec", { bold: true }), cell("17.3 %"), cell("0.0 %"), cell("89.0 %"), cell("87.5"), cell("0", { bold: true, color: K.ok })],
    [cell("Exercise recovery", { bold: true }), cell("20.7 %"), cell("1.0 %"), cell("90 %"), cell("81.6"), cell("0", { bold: true, color: K.ok })],
    [cell("Deliberate motion", { bold: true }), cell("23.6 %"), cell("42.9 %", { bold: true, color: K.unk }), cell("48.0 %"), cell("52.0"), cell("0", { bold: true, color: K.ok })],
  ];
  s.addTable(rowsT, { x: 0.6, y: 1.6, w: 12.12, colW: [3.62, 1.7, 1.75, 1.75, 1.6, 1.7], rowH: 0.62, border: { type: "solid", pt: 0.75, color: K.roseLight }, fill: { color: K.white }, fontFace: "Segoe UI", margin: [0.04, 0.1, 0.04, 0.14] });
  const ins = [["FaFilter", "≈ 1 beat in 5 rejected at rest", "low perfusion (PI 0.3–0.6 %) lets notches and noise reach the peak detector; the IBI check keeps them out of HR"], ["FaShieldAlt", "0 false alerts in every session", "rest, exercise and deliberate motion, ≈ 30 min of real data"]];
  for (let i = 0; i < 2; i++) {
    const x = 0.6 + i * 6.16;
    card(s, x, 5.05, 5.96, 1.55);
    await iconCircle(s, ins[i][0], x + 0.25, 5.3, 0.6);
    T(s, ins[i][1], { x: x + 1.05, y: 5.28, w: 4.7, h: 0.35, fontSize: 15, bold: true });
    T(s, ins[i][2], { x: x + 1.05, y: 5.65, w: 4.7, h: 0.8, fontSize: 12, color: K.sub });
  }

  // ================= 22. DISCUSSION =================
  pres.addSection({ title: "Conclusion" });
  s = content("What the measurements taught", "Discussion", "Conclusion");
  const disc = [
    ["FaTachometerAlt", "Plenty of head-room", "< 0.1 % CPU, stable memory: room for an on-device classifier without new hardware."],
    ["FaHandPaper", "Signal beats algorithms", "Steady finger contact and the right LED/ADC setting did more than any DSP tweak."],
    ["FaBalanceScale", "Latency vs. false alarms", "15–25 s to alert buys zero false alarms; persistence is also the safety net for weak spots."],
    ["FaExclamationTriangle", "Honest limits", "One subject, consumer reference, SpO2 range 95–99 %: a calibration, not a medical validation."],
  ];
  for (let i = 0; i < 4; i++) {
    const c = i % 2, r = Math.floor(i / 2);
    const x = 0.6 + c * 6.16, y = 1.6 + r * 2.55;
    card(s, x, y, 5.96, 2.3);
    await iconCircle(s, disc[i][0], x + 0.35, y + 0.4, 0.85, i === 3 ? K.warnBg : K.roseLight, i === 3 ? K.warn : K.rose);
    T(s, disc[i][1], { x: x + 1.5, y: y + 0.45, w: 4.25, h: 0.45, fontSize: 19, bold: true, fontFace: "Segoe UI Semibold" });
    T(s, disc[i][2], { x: x + 1.5, y: y + 1.0, w: 4.2, h: 1.0, fontSize: 14, color: K.sub });
  }

  // ================= 23. CONCLUSION =================
  s = pres.addSlide({ masterName: "RG_SECTION", sectionTitle: "Conclusion" });
  T(s, "All three deliverables, built and measured", { x: 0.8, y: 0.75, w: 11.7, h: 0.8, fontSize: 34, bold: true, color: K.white, fontFace: "Segoe UI Semibold" });
  const done = [
    ["Prototype", "ESP32 + MAX30102 edge node, OLED and alarm, BLE to the browser, Node-RED gateway with live dashboard and CSV logs"],
    ["Alert logic", "3 rules with persistence, hysteresis and quality gating; artifact removal on the device; 4/4 detected, 0 false alerts"],
    ["Performance report", "25.9 Hz sampling, 3 µs DSP, 94 ms BLE round-trip, 0 % loss, HR error 2.3 bpm, SpO2 error 0.9 %"],
  ];
  for (let i = 0; i < 3; i++) {
    const x = 0.8 + i * 4.0, y = 1.95;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 3.75, h: 2.95, rectRadius: 0.14, fill: { color: K.white, transparency: 92 }, line: { color: K.rose, width: 1 } });
    await iconCircle(s, "FaCheck", x + 0.3, y + 0.3, 0.7, K.rose, K.white);
    T(s, done[i][0], { x: x + 1.15, y: y + 0.4, w: 2.5, h: 0.5, fontSize: 20, bold: true, color: K.white, valign: "middle" });
    T(s, done[i][1], { x: x + 0.3, y: y + 1.25, w: 3.2, h: 1.55, fontSize: 14, color: K.sideText });
  }
  T(s, "Next steps", { x: 0.8, y: 5.3, w: 4, h: 0.4, fontSize: 16, bold: true, color: K.rose });
  T(s, "A warm-up after the finger is re-acquired, a non-blocking alarm tone, a small on-device classifier, battery power with a BLE range test, and an SpO2 slope calibration.", { x: 0.8, y: 5.7, w: 11.7, h: 0.7, fontSize: 14, color: K.white });

  const SCRIPT = require("./script.cjs");
  if (pres._slides.length !== SCRIPT.length) throw new Error(`slides ${pres._slides.length} vs script ${SCRIPT.length}`);
  pres._slides.forEach((sl, i) => sl.addNotes(SCRIPT[i].who.toUpperCase() + ": " + SCRIPT[i].text));
  await pres.writeFile({ fileName: OUT });
  console.log("wrote", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
