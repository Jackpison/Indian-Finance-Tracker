// The offline copy: the app opens without a network, never mixes two versions, and does not pile up old files.
// Run: NODE_PATH=$(npm root -g) node tests/offline.js
const fs = require('fs'),
  path = require('path');
const { launch, serve, ROOT, ok, done, gate } = require('./lib');
(async () => {
  let ver = '', // pretend version, '' for the real one
    broken = false,
    slow = 0;
  const srv = await serve((u, q, r) => {
    if (u === '/index.html' && (ver || slow)) {
      setTimeout(() => {
        r.writeHead(200, { 'content-type': 'text/html' });
        r.end(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/\?v=[\d.]+/g, m => (ver ? '?v=' + ver : m)));
      }, slow);
      return true;
    }
    if (broken && /\/charts\.js/.test(u)) return r.writeHead(503).end() || true;
  });
  const h = await launch(),
    p = h.page;
  const kept = () =>
    p.evaluate(async () => {
      const c = await caches.open('app-shell-2');
      const u = (await c.keys()).map(r => new URL(r.url));
      return {
        vs: [...new Set(u.map(x => x.searchParams.get('v')).filter(Boolean))],
        n: u.length,
        page: await (await c.match('index.html')).text()
      };
    });
  const settle = f => p.waitForFunction(f, null, { timeout: 15000 }).then(() => p.waitForTimeout(300));
  await p.goto(srv.base);
  await settle(() => navigator.serviceWorker.controller && caches.match('index.html'));
  console.log('Offline');
  const one = await kept();
  ok(one.vs.length === 1 && one.n > 20, `the page and all its files are kept after the first visit (${one.n} files)`);
  await h.ctx.setOffline(true);
  await p.reload();
  await gate(p);
  ok((await p.textContent('#ptitle')).includes('Overview'), 'the app opens and unlocks without a network');
  await h.ctx.setOffline(false);
  console.log('A new version');
  ver = '99.0.0';
  broken = true;
  await p.reload();
  await p.waitForTimeout(1500);
  const half = await kept();
  ok(!half.page.includes('99.0.0'), 'while one of its files cannot be loaded, the old complete set stays');
  broken = false;
  await p.reload();
  await settle(async () => (await (await (await caches.open('app-shell-2')).match('index.html')).text()).includes('99.0.0'));
  await p.waitForTimeout(500);
  const two = await kept();
  ok(two.vs.join() === '99.0.0' && two.n <= one.n + 6, `then the new set replaces it and the old files are gone (${two.n} files)`);
  await h.ctx.setOffline(true);
  await p.reload();
  await gate(p);
  ok((await p.textContent('#ptitle')).includes('Overview'), 'the new version opens offline too');
  await h.ctx.setOffline(false);
  console.log('A slow connection');
  slow = 15000;
  const t = Date.now();
  await p.goto(srv.base, { waitUntil: 'domcontentloaded' });
  ok(Date.now() - t < 9000, `the kept copy opens when the server takes too long (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  srv.close();
  h.errors = h.errors.filter(
    e => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|is not defined|MIME type|fetching the script/.test(e)
  ); // the outages above
  await done(h);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
