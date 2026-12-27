// A statement shared to the installed app (Android share sheet) waits for the passcode, opens the import dialog and leaves no copy behind.
// Fictional files only. Run: NODE_PATH=$(npm root -g) node tests/share.js
const http = require('http'), fs = require('fs'), path = require('path');
const { launch, ROOT, ok, done, gate } = require('./lib');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
(async () => {
  const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') u = '/index.html'; const f = path.join(ROOT, u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const h = await launch(), p = h.page; console.log('Share a statement to the app');
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest')));
  ok(m.share_target.action === 'share' && m.share_target.method === 'POST' && m.file_handlers.length === 1, 'the manifest offers sharing and opening files');
  await p.goto(base); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  await p.waitForTimeout(1000); // the passcode is saved
  await p.evaluate(async csv => { const f = new FormData(); f.append('files', new File([csv], 'shared.csv', { type: 'text/csv' })); await fetch('share', { method: 'POST', body: f }); }, fs.readFileSync(path.join(ROOT, 'samples/hdfc-style-statement.csv'), 'utf8'));
  ok(await p.evaluate(() => caches.has('pf-shared')), 'the shared file is parked on the device');
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('#lock:not([hidden])'); await p.waitForTimeout(600);
  ok(!(await p.evaluate(() => caches.has('pf-shared'))), 'the parked copy is deleted as soon as the app opens, before unlocking');
  ok(!(await p.isVisible('#modal')), 'nothing is shown while the app is locked');
  await gate(p); await p.waitForSelector('#modal .prev', { timeout: 15000 });
  ok(/shared\.csv/.test(await p.textContent('#modal')) && /10 payments/.test(await p.textContent('#modal')), 'after unlocking, the import dialog shows it');
  srv.close(); srv.closeAllConnections && srv.closeAllConnections(); await done(h);
})().catch(e => { console.error(e); process.exit(1); });
