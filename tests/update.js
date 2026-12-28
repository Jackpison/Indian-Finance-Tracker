/* Update check: served over http, version.json reports a newer release. */
const fs = require('fs'),
  path = require('path');
const { launch, serve, ROOT, ok, done, sec } = require('./lib');
(async () => {
  const srv = await serve(),
    base = srv.base.slice(0, -1);
  const h = await launch({ serviceWorkers: 'block' }),
    p = h.page; // the offline shell's service worker would bypass page.route
  const local = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'))).version;
  let remote = local;
  await p.route('**/version.json*', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify({ version: remote }) }));
  console.log('Update check');
  await p.goto(base + '/');
  await p.waitForTimeout(800);
  ok(local === remote, 'version.json matches the running version (' + local + ')');
  remote = '9.9.9';
  await sec(p, 'updates');
  ok(/v\d+\.\d+\.\d+/.test(await p.textContent('.setp')), 'settings shows the app version');
  await sec(p, 'general');
  ok(!!(await p.$('[data-act=appinstall]')), 'Settings offers Install app');
  await p.click('[data-act=appinstall]');
  await p.waitForSelector('#modal .sheet');
  ok(
    /Install Wealth Ledger/.test(await p.textContent('#modal .sheet')),
    'Install app explains how to install when the browser gives no prompt'
  );
  await p.click('#modal [data-act=close]');
  await sec(p, 'updates');
  await p.waitForSelector('.ver.me .notes', { timeout: 5000 });
  ok(
    (await p.$$('.ver.old')).length > 20 && (await p.$$('.ver.old:visible')).length === 6,
    'the changelog is a timeline, with the oldest versions folded away'
  );
  await p.fill('#logq', 'vault title');
  ok((await p.$$('.ver:visible')).length < 4 && (await p.$$('.ver:visible')).length > 0, 'searching finds versions by what changed');
  await p.fill('#logq', '');
  await p.route('**/update.php', route => route.fulfill({ status: 404, body: '' }));
  await p.click('[data-act=updcheck]');
  await p.waitForSelector('#upd', { timeout: 5000 });
  ok(/9\.9\.9/.test(await p.textContent('#upd')), 'banner offers the newer version');
  await p.click('[data-act=updx]');
  ok(!(await p.$('#upd')), 'banner can be dismissed');
  ok(/One-time setup/.test(await p.textContent('.setp')), 'a site without update.php is told how to add it');
  await p.unroute('**/update.php');
  let installBody = '',
    auth = 'passcode';
  await p.route('**/update.php', route => {
    const b = route.request().postData() || '',
      inst = /do"\r\n\r\ninstall/.test(b);
    if (inst) {
      installBody = b;
      const m = /name="token"\r\n\r\n([^\r]*)/.exec(b);
      if (!m || !/^[0-9a-f]{64}$/.test(m[1]))
        return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'Wrong passcode.' }) });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, version: '9.9.9' }) });
    }
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        installed: local,
        latest: '9.9.9',
        newer: true,
        notes: "## What's new in v9.9.9\n### Added\n- Test note <img src=x>\n\n## Install or update\nSteps",
        previous: { version: '0.9.9', at: 1797700000, size: 3e6 },
        published: '2026-12-28',
        auth,
        asalt: 'dGVzdHNhbHR0ZXN0c2FsdA'
      })
    });
  });
  await p.waitForSelector('[data-act=updcheck]');
  ok(!(await p.$('[data-act=updinstall]')), 'no install button before a new version is found');
  await p.click('[data-act=updcheck]');
  await p.waitForSelector('[data-act=updinstall]');
  ok(
    /9\.9\.9/.test(await p.textContent('.setp')) && /asks for your passcode/.test(await p.textContent('.ver.new')),
    'Check now finds the release and says installing uses the passcode'
  );
  ok(!(await p.$('#utok')), 'there is no separate update password field');
  ok(
    /Test note <img/.test(await p.textContent('.ver.new .notes')) &&
      !/Steps/.test(await p.textContent('.ver.new')) &&
      !(await p.$('.notes img')),
    'release notes are shown as text, without the install steps'
  );
  ok(/New/.test(await p.textContent('#tabs [data-v=updates]')), 'the menu says that a new version is out');
  ok(/0\.9\.9/.test(await p.textContent('.ver.saved')) && !!(await p.$('[data-act=updback]')), 'the saved version offers Go back');
  await p.click('[data-act=updinstall]');
  await p.waitForSelector('#pw');
  await p.fill('#pw', require('./lib').PASS);
  await p.click('[data-act=pwok]');
  await p.waitForSelector('.ver.new:has-text("9.9.9") [data-act=reload]', { timeout: 30000 });
  ok(/name="token"/.test(installBody), 'install sends a passcode-derived token and reports success');
  ok(!installBody.includes(require('./lib').PASS), 'the passcode itself is never sent');
  // Old layout: the Updates page offers Tidy up and sends a passcode-derived token.
  let tidyBody = '';
  await p.unroute('**/update.php');
  await p.route('**/update.php', route => {
    const bd = route.request().postData() || '';
    if (/do"\r\n\r\ntidy/.test(bd)) {
      tidyBody = bd;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, version: local, tidy: true }) });
    }
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        installed: local,
        latest: local,
        newer: false,
        notes: '',
        auth: 'passcode',
        asalt: 'dGVzdHNhbHR0ZXN0c2FsdA',
        layout: 'legacy'
      })
    });
  });
  await p.click('[data-act=updcheck]');
  await p.waitForSelector('[data-act=updtidy]');
  ok(true, 'an old-layout server gets a Tidy up button');
  await p.click('[data-act=updtidy]');
  await p.waitForSelector('#pw');
  await p.fill('#pw', require('./lib').PASS);
  await p.click('[data-act=pwok]');
  await p.waitForSelector('text=Server folder tidied', { timeout: 30000 });
  ok(
    /name="token"/.test(tidyBody) && !tidyBody.includes(require('./lib').PASS) && !(await p.$('[data-act=updtidy]')),
    'Tidy up sends only a token and the button goes away'
  );
  srv.close();
  h.errors = h.errors.filter(e => !/Service Worker registration blocked|status of 40[34]/.test(e));
  await done(h);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
