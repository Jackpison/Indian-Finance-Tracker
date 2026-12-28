// Draws the PNG icons from assets/icon.svg. Run after changing it: NODE_PATH=$(npm root -g) node scripts/make-icons.js
const { chromium } = require('playwright'),
  fs = require('fs'),
  path = require('path');
const root = path.resolve(__dirname, '..'),
  svg = fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8');
/* file, size, share of the square the picture takes, square background to the edges (phones cut their own shape) */
const OUT = [
  ['assets/icon-180.png', 180, 1, true],
  ['assets/icon-192.png', 192, 1, false],
  ['assets/icon-512.png', 512, 1, false],
  ['assets/icon-512-maskable.png', 512, 0.86, true],
  ['desktop/build/icon.png', 1024, 0.9, false]
];
(async () => {
  const b = await chromium.launch(),
    p = await b.newPage();
  for (const [f, n, part, full] of OUT) {
    await p.setViewportSize({ width: n, height: n });
    const art = full ? svg.replace(/<rect width="512"[^>]*>/, '') : svg,
      bg = full ? 'background:linear-gradient(135deg,#4F7DFF,#1C2F9E)' : '';
    await p.setContent(
      `<body style="margin:0;width:${n}px;height:${n}px;display:grid;place-items:center;${bg}"><div style="width:${n * part}px;height:${n * part}px">${art}</div>`
    );
    await p.screenshot({ path: path.join(root, f), omitBackground: true });
  }
  await b.close();
})();
