const sharp = require("sharp");
async function rounded(input, rect, outW, r, out, rotate) {
  let img = sharp(input); if (rotate) img = img.rotate();
  if (rect) img = img.extract(rect);
  const buf = await img.resize(outW).toBuffer();
  const m = await sharp(buf).metadata();
  const rad = Math.round(Math.min(m.width, m.height) * r);
  const mask = Buffer.from(`<svg width="${m.width}" height="${m.height}"><rect x="0" y="0" width="${m.width}" height="${m.height}" rx="${rad}" ry="${rad}"/></svg>`);
  await sharp(buf).composite([{ input: mask, blend: "dest-in" }]).png().toFile(out);
  console.log(out, m.width, m.height);
}
(async () => {
  // title + hardware board crops (video frame at 0:20)
  await rounded("frames/hi_20.jpg", { left: 100, top: 150, width: 950, height: 1700 }, 900, 0.06, "img/board_title.png");
  await rounded("frames/hi_20.jpg", { left: 150, top: 150, width: 850, height: 1600 }, 850, 0.05, "img/board_hw.png");
  // OLED states
  for (const t of [20, 55, 120, 133]) await rounded("img/oled_" + t + ".jpg", null, 600, 0.08, "img/oled_" + t + ".png");
  // reference comparison photo
  await rounded("C:/Users/sabin/Downloads/IMG_6001.jpg", { left: 0, top: 900, width: 3023, height: 3000 }, 1200, 0.05, "img/photo_ref.png");
  // Node-RED flow (canvas only)
  await rounded("C:/Users/sabin/Pictures/Screenshots/Screenshot 2026-12-13 105055.png", { left: 236, top: 36, width: 1326, height: 904 }, 1600, 0.025, "img/nodered.png");
  // dark background with rose glow
  const bg = `<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg"><defs>
   <radialGradient id="a" cx="85%" cy="10%" r="75%"><stop offset="0" stop-color="#e91e8c" stop-opacity="0.42"/><stop offset="1" stop-color="#e91e8c" stop-opacity="0"/></radialGradient>
   <radialGradient id="b" cx="5%" cy="100%" r="60%"><stop offset="0" stop-color="#7b1fa2" stop-opacity="0.30"/><stop offset="1" stop-color="#7b1fa2" stop-opacity="0"/></radialGradient></defs>
   <rect width="1920" height="1080" fill="#120810"/><rect width="1920" height="1080" fill="url(#a)"/><rect width="1920" height="1080" fill="url(#b)"/></svg>`;
  await sharp(Buffer.from(bg)).png().toFile("img/bg_dark.png");
  // subtle light background (dashboard bg with faint glow)
  const bgl = `<svg width="1920" height="1080" xmlns="http://www.w3.org/2000/svg"><defs>
   <radialGradient id="a" cx="100%" cy="0%" r="55%"><stop offset="0" stop-color="#fce4ec" stop-opacity="1"/><stop offset="1" stop-color="#fce4ec" stop-opacity="0"/></radialGradient></defs>
   <rect width="1920" height="1080" fill="#fff8fb"/><rect width="1920" height="1080" fill="url(#a)"/></svg>`;
  await sharp(Buffer.from(bgl)).png().toFile("img/bg_light.png");
})();
