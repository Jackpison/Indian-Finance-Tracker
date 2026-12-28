// A statement shared to the installed app (Android share sheet) waits for the passcode, opens the import dialog and leaves no copy behind.
// Fictional files only. Run: NODE_PATH=$(npm root -g) node tests/share.js
const fs = require('fs'),
  path = require('path');
const { launch, serve, ROOT, ok, done, gate } = require('./lib');
(async () => {
  const srv = await serve(),
    base = srv.base;
  const h = await launch(),
    p = h.page;
  console.log('Share a statement to the app');
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest')));
  ok(
    m.share_target.action === 'share' && m.share_target.method === 'POST' && m.file_handlers.length === 1,
    'the manifest offers sharing and opening files'
  );
  await p.goto(base);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  await p.waitForTimeout(1000); // the passcode is saved
  await p.evaluate(
    async csv => {
      const f = new FormData();
      f.append('files', new File([csv], 'shared.csv', { type: 'text/csv' }));
      await fetch('share', { method: 'POST', body: f });
    },
    fs.readFileSync(path.join(ROOT, 'samples/hdfc-style-statement.csv'), 'utf8')
  );
  ok(await p.evaluate(() => caches.has('pf-shared')), 'the shared file is parked on the device');
  await p.reload({ waitUntil: 'load' });
  await p.waitForSelector('#lock:not([hidden])');
  await p.waitForTimeout(600);
  ok(!(await p.evaluate(() => caches.has('pf-shared'))), 'the parked copy is deleted as soon as the app opens, before unlocking');
  ok(!(await p.isVisible('#modal')), 'nothing is shown while the app is locked');
  await gate(p);
  await p.waitForSelector('#modal .prev', { timeout: 15000 });
  ok(
    /shared\.csv/.test(await p.textContent('#modal')) && /10 payments/.test(await p.textContent('#modal')),
    'after unlocking, the import dialog shows it'
  );
  srv.close();
  srv.closeAllConnections && srv.closeAllConnections();
  await done(h);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
