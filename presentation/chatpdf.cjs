// Builds the speaker script as a chat-style HTML page (printed to PDF by Edge).
const fs = require("fs");
const S = require("./script.cjs");
const fmt = t => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const SECTIONS = { 1: "Introduction", 4: "01 · Prototype", 11: "02 · Alert logic", 15: "03 · Tests and samples", 26: "04 · Real-time performance", 30: "Wrap-up" };

let t = 0, prev = null, body = "";
S.forEach((s, i) => {
  const n = i + 1;
  if (SECTIONS[n]) body += `<div class="section"><span>${SECTIONS[n]}</span></div>`;
  t += s.sec;
  const me = s.who === "Sabina";
  const first = prev !== s.who;
  if (first && prev) body += `<div class="handover">${s.who} takes over</div>`;
  body += `
  <div class="row ${me ? "left" : "right"}${first ? " first" : ""}">
    ${me ? `<div class="avatar ${first ? "" : "ghost"}">S</div>` : ""}
    <div class="col">
      ${first ? `<div class="name">${s.who}</div>` : ""}
      <div class="bubble">
        <div class="meta"><span class="slide">Slide ${n}</span><span class="title">${esc(s.title)}</span></div>
        <div class="text">${esc(s.text)}</div>
        <div class="time">${s.sec} s · ends at ${fmt(t)}</div>
      </div>
    </div>
    ${me ? "" : `<div class="avatar ${first ? "" : "ghost"}">A</div>`}
  </div>`;
  prev = s.who;
});
const tot = k => S.filter(s => s.who === k).reduce((a, s) => a + s.sec, 0);

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>RoseGuard speaker script</title>
<style>
@page { size: A4; margin: 14mm 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #1A1A2E; background: #FFF5F8;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.header { display: flex; align-items: center; gap: 14px; background: #120810; color: #fff; border-radius: 18px; padding: 16px 20px; margin-bottom: 14px; }
.header .pair { display: flex; }
.header .pair .avatar { border: 2px solid #120810; }
.header .pair .avatar + .avatar { margin-left: -10px; }
.header h1 { font-size: 18px; margin: 0; font-weight: 600; }
.header p { margin: 2px 0 0; font-size: 12px; color: #F8BBD9; }
.legend { display: flex; gap: 10px; margin: 0 0 6px; font-size: 11.5px; }
.legend div { background: #fff; border-radius: 999px; padding: 5px 12px; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
.legend b.s { color: #C2185B; } .legend b.a { color: #5E35B1; }
.section { text-align: center; margin: 18px 0 6px; break-after: avoid; }
.section span { background: #F8BBD9; color: #880E4F; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; padding: 4px 12px; border-radius: 999px; }
.handover { text-align: center; font-size: 11px; color: #8A7A84; margin: 10px 0 2px; font-style: italic; }
.row { display: flex; align-items: flex-end; gap: 8px; margin: 4px 0; break-inside: avoid; }
.row.first { margin-top: 10px; }
.row.right { justify-content: flex-end; }
.col { max-width: 78%; }
.name { font-size: 11px; font-weight: 600; margin: 0 12px 3px; }
.left .name { color: #C2185B; } .right .name { color: #5E35B1; text-align: right; }
.avatar { width: 32px; height: 32px; flex: 0 0 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px; color: #fff; }
.left .avatar, .avatar.s { background: #E91E8C; }
.right .avatar, .avatar.a { background: #7E57C2; }
.avatar.ghost { visibility: hidden; }
.bubble { padding: 10px 14px 8px; border-radius: 18px; font-size: 13px; line-height: 1.45; box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.left .bubble { background: #fff; border-bottom-left-radius: 6px; }
.right .bubble { background: #EDE7F6; border-bottom-right-radius: 6px; }
.meta { display: flex; gap: 8px; align-items: baseline; margin-bottom: 4px; }
.slide { font-size: 10px; font-weight: 700; color: #fff; border-radius: 999px; padding: 1px 8px; }
.left .slide { background: #E91E8C; } .right .slide { background: #7E57C2; }
.title { font-size: 11.5px; font-weight: 600; color: #6B5B66; }
.time { text-align: right; font-size: 10px; color: #9A8A94; margin-top: 4px; }
.footer { text-align: center; font-size: 11px; color: #8A7A84; margin-top: 18px; }
</style></head><body>
<div class="header">
  <div class="pair"><div class="avatar s">S</div><div class="avatar a">A</div></div>
  <div><h1>RoseGuard · speaker script</h1><p>${S.length} slides · target ${fmt(t)} · clock shows where you should be at the end of each slide</p></div>
</div>
<div class="legend"><div><b class="s">Sabina</b> · device, alert logic, tests and samples · ${fmt(tot("Sabina"))}</div><div><b class="a">Andra</b> · intro, performance, wrap-up · ${fmt(tot("Andra"))}</div></div>
${body}
<div class="footer">Behind by more than 30 s at slide 16? Shorten slides 17–25 to their first two sentences.</div>
</body></html>`;
fs.writeFileSync("script.html", html);
console.log("ok", fmt(t));
