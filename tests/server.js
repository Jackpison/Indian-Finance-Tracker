// The two PHP helpers as visitors reach them: who may do what. Runs PHP's built-in server. Fictional data only.
// Run: node tests/server.js   (needs php)
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  cp = require('child_process'),
  crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..');
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
};
const site = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-srv-')),
  at = (...x) => path.join(site, ...x),
  port = 8700 + Math.floor(Math.random() * 900);
fs.mkdirSync(at('server'));
fs.writeFileSync(at('index.html'), 'app');
fs.writeFileSync(at('version.json'), '{"version":"0.0.1"}');
for (const f of ['sync.php', 'update.php']) fs.copyFileSync(path.join(ROOT, 'deploy/php', f), at('server', f));
const srv = cp.spawn('php', ['-S', '127.0.0.1:' + port, '-t', site], { stdio: 'ignore' }),
  base = `http://127.0.0.1:${port}/server/`;
const send = async (file, body, headers = {}) => {
  const r = await fetch(base + file, { method: 'POST', body, headers }),
    t = await r.text();
  let j = null;
  try {
    j = JSON.parse(t);
  } catch (e) {}
  return { s: r.status, j, t };
};
const upd = (o, h) => send('update.php', new URLSearchParams({ api: '1', ...o }), h),
  sync = (o, h) => send('sync.php', JSON.stringify(o), h);
const tok = crypto.randomBytes(32).toString('hex'),
  wrong = crypto.randomBytes(32).toString('hex'),
  blob = { ct: 'AAAA', iv: 'AAAA', lock: { salt: 'AAAA', iter: 600000 } },
  asalt = 'abcdefghijklmnopqrstuvwx';
(async () => {
  for (let i = 0; i < 50; i++) {
    if (
      await fetch(base).then(
        () => true,
        () => false
      )
    )
      break;
    await new Promise(r => setTimeout(r, 100));
  }
  console.log('Installing before sync has run');
  for (const act of ['install', 'back', 'tidy'])
    ok((await upd({ do: act, token: tok })).s === 403, `${act} is refused: the server knows no passcode yet`);
  fs.writeFileSync(at('server/update.config.php'), fs.readFileSync(path.join(ROOT, 'deploy/php/update.config.example.php')));
  ok(
    (await upd({ do: 'install', token: 'CHANGE-ME-to-a-long-random-string' })).s === 403,
    'the example password from the project page does not count'
  );
  fs.rmSync(at('server/update.config.php'));
  console.log('Sync');
  ok((await sync({ a: 'info' })).j.exists === false, 'a new server holds nothing');
  ok((await sync({ a: 'push', token: tok, asalt, base: 0, blob })).j.rev === 1, 'the first upload is stored');
  ok((await sync({ a: 'push', token: wrong, asalt, base: 1, blob, force: 1 })).s === 403, 'another passcode cannot replace it');
  ok((await sync({ a: 'pull', token: wrong })).s === 403, 'or read it');
  ok((await sync({ a: 'push', token: tok, base: 0, blob })).s === 409, 'an old revision is a conflict, not an overwrite');
  const cross = { 'Sec-Fetch-Site': 'cross-site' };
  ok(
    (await sync({ a: 'info' }, cross)).s === 403 && (await upd({ do: 'check' }, cross)).s === 403,
    'requests sent by other sites are refused'
  );
  ok(
    (await fetch(base + 'data/blob.php')).status === 404 && (await fetch(base + 'data/meta.php')).status === 404,
    'the stored files answer 404 when opened directly'
  );
  const meta = fs.readFileSync(at('server/data/meta.php'), 'utf8');
  fs.writeFileSync(at('server/data/meta.php'), 'half a fi');
  ok(
    (await sync({ a: 'push', token: wrong, asalt, base: 0, blob })).s === 500,
    'when its record is damaged the server refuses, instead of letting anyone start over'
  );
  fs.writeFileSync(at('server/data/meta.php'), meta);
  ok((await sync({ a: 'pull', token: tok })).j.rev === 1, 'the copy is still there afterwards');
  console.log('Installing with the passcode');
  ok(
    (await upd({ do: 'back', token: tok })).j.error.includes('no saved version'),
    'the right passcode is accepted (there is nothing to go back to yet)'
  );
  ok((await upd({ do: 'delete', token: tok })).s === 400, 'unknown actions are refused');
  let last = 0;
  for (let i = 0; i < 9; i++) last = (await upd({ do: 'install', token: wrong })).s;
  ok(last === 429, 'guessing is stopped after eight wrong passcodes');
  ok((await upd({ do: 'back', token: tok })).s === 429, 'and even the right one has to wait then');
  ok(fs.readFileSync(at('index.html'), 'utf8') === 'app', 'nothing on the site changed');
  srv.kill();
  fs.rmSync(site, { recursive: true, force: true });
  process.exit(fails ? 1 : 0);
})().catch(e => {
  srv.kill();
  console.error(e);
  process.exit(1);
});
