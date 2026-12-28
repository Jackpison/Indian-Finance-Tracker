// Fund statements, yearly returns, the tax page, the older ICICI layout and backup files opened with the recovery key.
// Fictional data only (tests/make-more-samples.py). Run: NODE_PATH=$(npm root -g) node tests/funds.js
const fs = require('fs'),
  path = require('path');
const { launch, URL, ok, done, loadDemo, sec, ROOT, PASS } = require('./lib');
const S = f => path.join(ROOT, 'samples', f),
  J = f => JSON.parse(fs.readFileSync(S(f)));
(async () => {
  const h = await launch({ noGate: true, acceptDownloads: true }),
    p = h.page,
    W = ms => p.waitForTimeout(ms),
    text = s => p.textContent(s);
  p.setDefaultTimeout(8000);
  await p.clock.setFixedTime(new Date('2026-12-27T10:00:00'));
  await p.goto(URL);
  await p.waitForSelector('#gate:not([hidden])');
  await p.fill('#gpw1', PASS);
  await p.fill('#gpw2', PASS);
  await p.click('#gatego');
  await p.waitForSelector('#reckey', { timeout: 45000 });
  const key = (await text('#reckey')).trim();
  await p.click('[data-act=recdone]');
  await W(300);
  await loadDemo(p);
  const tab = async v => {
    await p.click(`#tabs [data-v=${v}]`);
    await W(200);
  };

  console.log('Fund statement');
  await p.setInputFiles('#file', S('fund-statement-style.pdf'));
  await p.waitForSelector('[data-act=fundgo]', { timeout: 20000 });
  const dlg = await text('#modal');
  ok(
    /2 funds worth/.test(dlg) && /1 sold completely/.test(dlg) && /Units add up on every row/.test(dlg),
    'the file is recognised and its units are proven before anything is saved'
  );
  ok((await p.inputValue('#imem')) === '', 'with several people and an unknown name, it asks who it belongs to');
  await p.click('[data-act=fundgo]');
  ok(await p.isVisible('#modal'), 'and does not import without an answer');
  await p.selectOption('#imem', { label: 'Meera' });
  await W(150);
  await p.click('[data-act=fundgo]');
  await W(400);
  const rows = () => p.$$eval('#main .tbl tbody tr', e => e.map(x => x.textContent));
  let r = await rows();
  const flexi = r.find(x => /Sample Flexi Cap/.test(x));
  ok(flexi && /Meera/.test(flexi) && flexi.includes('1,64,805.05'), 'the fund is worth what the statement says');
  ok(
    /\d+\.\d%since 5 Apr 2024/.test(flexi),
    'and has a yearly return since the first payment (' + (flexi.match(/[−\d.]+%since[^E]*/) || [''])[0] + ')'
  );
  ok(!r.some(x => /Sample Liquid/.test(x)), 'a fund that was sold completely is not listed as a holding');
  ok(/a year/.test(await text('.stat:nth-child(3)')), 'the Gain card shows the yearly return of everything with a history');
  const n0 = r.length;
  await p.setInputFiles('#file', S('fund-statement-style.pdf'));
  await p.waitForSelector('[data-act=fundgo]', { timeout: 20000 });
  await p.selectOption('#imem', { label: 'Meera' });
  await W(150);
  ok(/3 investments you already have are updated/.test(await text('#modal')), 'the same file again says it only updates');
  await p.click('[data-act=fundgo]');
  await W(400);
  r = await rows();
  ok(r.length === n0 && r.find(x => /Sample Flexi Cap/.test(x)).includes('1,64,805.05'), 'and nothing is counted twice');

  console.log('Payments typed in by hand');
  await p.click('[data-act=holdinfo]:has-text("Reliance")');
  await p.waitForSelector('#fla');
  await p.fill('#fld', '2024-12-27');
  await p.fill('#fla', '100000');
  await p.click('[data-act=fladd]');
  await W(150);
  ok(/Add the missing ones/.test(await text('#modal')), 'an incomplete history says what is missing instead of showing a wrong return');
  await p.fill('#fld', '2025-12-27');
  await p.fill('#fla', '42000');
  await p.click('[data-act=fladd]');
  await W(150);
  ok(/history is complete/.test(await text('#modal')) && /%/.test(await text('#modal .kvs')), 'a complete one gives the yearly return');
  await p.click('#modal [data-act=close]');

  console.log('Tax page');
  await tab('ana');
  await p.click('[data-act=anasub][data-v=tax]');
  await W(200);
  let t = await text('#main');
  ok(
    /FY 2026–27/.test(t) && /Salary and pension/.test(t) && /Section 123/.test(t),
    'this year lists salary, and deductions under their new section'
  );
  ok(/Tax saving funds \(ELSS\)/.test(t), 'tax saving funds come from the fund statement');
  await p.selectOption('[data-change=taxfy]', '2024');
  await W(200);
  t = await text('#main');
  ok(
    /Sample Liquid Fund/.test(t) && /Debt bought since April 2023/.test(t) && /Section 80C/.test(t),
    'units sold in an earlier year are shown there, with the rule for debt funds'
  );
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=taxcsv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ok(
    dl.suggestedFilename() === 'tax-2024-25.csv' && /Meera","Fund sold|Fund sold/.test(csv) && csv.includes('Sample Liquid Fund'),
    'it can be saved as a CSV'
  );

  console.log('Taking the statement back out');
  await tab('up');
  await p.click('[data-act=dtab][data-v=files]');
  await W(150);
  ok(/3 updated/.test(await text('#main .tbl')), 'both imports are in the history');
  for (let i = 0; i < 2; i++) {
    await p.click('[data-act=updel]');
    await W(250);
    if (await p.isVisible('#modal')) await p.click('#modal .danger').catch(() => {});
    await W(200);
  }
  await tab('inv');
  ok(!(await rows()).some(x => /Sample (Flexi|ELSS)/.test(x)), 'removing both imports removes the funds they added');

  console.log('The older ICICI "Detailed Statement"');
  const e2 = J('icici-detailed-style.expected.json');
  await p.setInputFiles('#file', S('icici-detailed-style.pdf'));
  await p.waitForSelector('[data-act=stmtgo]', { timeout: 20000 });
  const d = await text('#modal');
  ok(
    /ICICI Account ••4321/.test(d) &&
      new RegExp(e2.rows + ' payments').test(d) &&
      /Every row matches the running balance/.test(d) &&
      d.includes('98,080.50'),
    'two-line headings and newest-first rows are read, and proven by the balance'
  );
  await p.selectOption('#imem', { label: 'Aarav' });
  await p.click('[data-act=stmtgo]');
  await W(500);
  await tab('tx');
  await p.fill('#q', 'landlord');
  await W(250);
  ok(
    (await p.$$eval('.txr', x => x.map(y => y.textContent))).some(x => /18,000/.test(x)),
    'its payments can be found'
  );
  await p.fill('#q', '');

  console.log('Recovery key and backup files');
  const save = async () => {
    await sec(p, 'backup');
    const [f] = await Promise.all([p.waitForEvent('download'), p.click('.bkh [data-act=bkdl]')]);
    return JSON.parse(fs.readFileSync(await f.path(), 'utf8'));
  };
  ok(!(await save()).lock.rec, 'by default a backup file opens with the passcode only');
  await sec(p, 'security');
  await p.click('.sw');
  await W(150);
  const bk = await save();
  ok(
    bk.enc && bk.lock.rec && !JSON.stringify(bk).includes(PASS),
    'when switched on, the file carries the passcode encrypted with the recovery key'
  );
  await h.ctx.clearCookies();
  const c2 = await h.browser.newContext(),
    q = await c2.newPage();
  q.on('pageerror', e => h.errors.push(e.message));
  await q.goto(URL);
  await q.waitForSelector('#gate:not([hidden])');
  await q.fill('#gpw1', 'another long passcode');
  await q.fill('#gpw2', 'another long passcode');
  await q.click('#gatego');
  await q.click('[data-act=recdone]', { timeout: 45000 });
  await sec(q, 'backup');
  await q.click('[data-act=bkshow]');
  await q.fill('#bktxt', JSON.stringify(bk));
  await q.click('[data-act=bkgo]');
  await q.waitForSelector('#pw');
  ok(/or the recovery key/.test(await q.textContent('#modal')), 'a new browser offers both ways in');
  await q.fill('#pw', key);
  await q.click('[data-act=pwok]');
  await q.waitForSelector('#toast.on:has-text("Backup restored")', { timeout: 30000 });
  if (await q.$('[data-act=sback]')) await q.click('[data-act=sback]');
  await q.click('#tabs [data-v=bal]');
  ok(/HDFC Savings/.test(await q.textContent('#main')), 'and the recovery key alone brings everything back');
  await done(h);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
