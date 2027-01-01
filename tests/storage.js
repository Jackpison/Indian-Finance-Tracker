// Saving, copies, newer or damaged data, and errors on a page. Fictional data only.
const { launch, URL, ok, done, PASS, sec, gate, loadDemo } = require('./lib');
const rows = [
  { id: 't1', d: '2026-10-01', desc: 'CORNER CAFE', amt: -120, acct: 'a1', m: 'm1', cat: 'Dining' },
  { id: 't2', d: '2026-10-02', desc: 'BOOK SHOP', amt: -450, acct: 'a1', m: 'm1', cat: 'Shopping' }
];
const data = o => ({
  tx: rows,
  hold: [],
  uploads: [],
  vault: [],
  members: [{ id: 'm1', name: 'Asha', color: '#3B5BFF' }],
  accts: [{ id: 'a1', name: 'HDFC Savings', type: 'bank', member: 'm1', bank: 'HDFC', no: '1234' }],
  rules: {},
  cur: 'INR',
  v: 2,
  ...o
});
const restore = async (p, j) => {
  await sec(p, 'backup');
  await p.click('[data-act=bkshow]');
  await p.fill('#bktxt', JSON.stringify(j));
  await p.click('[data-act=bkgo]');
  await p.waitForTimeout(500);
};
const toast = p => p.textContent('#toast');
const count = p => p.evaluate(() => S.tx.length);
const saved = p => p.waitForFunction(() => S._rv === savedRv);
(async () => {
  const h = await launch(),
    p = h.page;
  await p.goto(URL);
  console.log('Data that does not fit');
  await restore(p, data());
  ok((await count(p)) === 2, 'a backup is restored');
  await restore(p, data({ v: 99, tx: [] }));
  ok(/newer version/.test(await toast(p)) && (await count(p)) === 2, 'data from a newer version is refused and nothing changes');
  await restore(
    p,
    data({ tx: [...rows, { id: 't3', d: 'soon', desc: 'X', amt: -1 }, { id: 't4', d: '2026-10-03', desc: 'Y', amt: 'lots' }, null] })
  );
  ok((await count(p)) === 2 && /2 damaged/.test(await toast(p)), 'damaged payments are left out and counted');
  await restore(
    p,
    data({
      members: [{ id: 'm1"><img src=x onerror=alert(1)>', name: '<b>Asha</b>', color: 'red;background:url(x)' }],
      tx: rows.map(t => ({ ...t, id: t.id + '"><i class=evil>', m: 'm1"><img src=x onerror=alert(1)>', cat: '<i class=evil>' })),
      future: { kept: 1 }
    })
  );
  for (const v of ['tx', 'bal', 'overview']) await p.click('#tabs [data-v=' + v + ']');
  await sec(p, 'family');
  ok(
    !(await p.$('.evil, #main img')) && (await p.$eval('.setp input[data-change=mname]', e => e.value)) === '<b>Asha</b>',
    'ids, colours and names from a file cannot carry markup'
  );
  ok(/"future":\{"kept":1\}/.test(await p.evaluate(() => snapshot())), 'parts this version does not know are kept, not dropped');

  console.log('Automatic copies');
  await restore(p, data());
  await saved(p);
  await p.evaluate(() => kvTx(t => t.get('state', r => t.set('state.prev', { ...r, ts: r.ts - 9e6 }))));
  await p.evaluate(() => {
    S.tx.pop();
    save();
  });
  await saved(p);
  await p.click('[data-act=copies]');
  await p.click('[data-act=copyuse][data-v="state.prev"]');
  await p.waitForTimeout(400);
  ok((await count(p)) === 2, 'an earlier copy can be opened from Settings');
  await p.evaluate(() => undo());
  ok((await count(p)) === 1, 'and that can be undone');
  await p.evaluate(() => {
    applyState(JSON.parse(snapshot()));
    save();
  });

  console.log('A browser that refuses to save');
  await saved(p);
  await p.evaluate(() => {
    window.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      try {
        this.transaction.abort();
      } catch (e) {} // already stopped by the write before it
    };
    S.pf.per = 25;
    save();
  });
  await p.waitForSelector('.banner.bad');
  ok(true, 'the page says that saving does not work');
  await p.click('#lockbtn');
  await p.waitForSelector('#modal .sheet');
  ok(/not saved/.test(await p.textContent('#modal')), 'locking warns first, because it would lose the changes');
  await p.click('#modal .sheet h2');
  await p.keyboard.press('Escape');
  const form = async np => {
    await p.evaluate(() => secForm());
    await p.fill('#pwc', PASS);
    await p.fill('#pw1', np);
    await p.fill('#pw2', np);
    await p.click('#secgo');
  };
  await form('another good passcode');
  await p.waitForFunction(() => /could not store/.test(document.querySelector('#secerr').textContent), null, { timeout: 20000 });
  ok(true, 'a passcode change that cannot be stored is taken back');
  await p.keyboard.press('Escape');
  await p.evaluate(() => {
    IDBObjectStore.prototype.put = window.__put;
    save();
  });
  await saved(p);
  await p.waitForSelector('.banner.bad', { state: 'detached' });
  await p.reload();
  await gate(p);
  ok((await p.evaluate(() => S.pf.per)) === 25, 'when saving works again everything is stored, and the old passcode opens it');

  console.log('Two tabs and a new passcode');
  const q = await h.ctx.newPage();
  await q.goto(URL);
  await gate(q);
  await q.evaluate(() => {
    S.pf.per = 100;
    save();
  });
  await saved(q);
  await form('another good passcode');
  await p.waitForSelector('text=Changed in another tab', { timeout: 20000 });
  await q.reload();
  await gate(q);
  ok(
    (await q.evaluate(() => S.pf.per)) === 100,
    'a passcode change in a tab with old data changes nothing: the old passcode still opens the newer data'
  );
  await q.close();
  await p.reload();
  await gate(p);
  await form('another good passcode');
  await p.waitForSelector('#reckey', { timeout: 20000 });
  await p.click('[data-act=recdone]');
  const left = await p.evaluate(async () => (await copies()).map(c => c.k));
  ok(left.join() === 'state.bak', 'after a passcode change no copy made with the old one stays (' + left + ')');
  await p.evaluate(() => kvTx(t => t.get('state', r => t.set('state', { ...r, ct: 'AAAA' }))));
  await p.reload();
  await gate(p, 'another good passcode');
  ok((await count(p)) === 1, 'when the main copy is damaged the automatic copy opens');

  console.log('Older data');
  await p.evaluate(async () => {
    S.tx.push({ id: 'old1', d: '2026-09-09', desc: 'UPI/NOBODY KNOWN/1', amt: 700, acct: 'a1', m: 'm1', src: 'u', cat: 'Income' });
    // a choice saved under the one-word name of before
    S.tx.push({ id: 'old2', d: '2026-09-10', desc: 'UPI/CHOSEN PAYER/1', amt: 900, acct: 'a1', m: 'm1', src: 'u', cat: 'Income' });
    S.rules.CHOSEN = 'Income';
    const j = { ...JSON.parse(snapshot()), v: 1 };
    await kvSet('state', { enc: true, ...(await encStr(lockKey, JSON.stringify(j))), ts: Date.now() + 5, n: j.tx.length });
  });
  await p.reload();
  await gate(p, 'another good passcode');
  await p.waitForTimeout(500);
  const mig = await p.evaluate(async () => [
    S.v,
    S.tx.find(t => t.id === 'old1').cat,
    (await kvGet('state.before')).v,
    S.rules,
    S.tx.find(t => t.id === 'old2').cat
  ]);
  ok(
    mig[3]['CHOSEN PAYER'] === 'Income' && !mig[3].CHOSEN && mig[4] === 'Income',
    'a choice saved under a cut payee name moves to the full one'
  );
  ok(
    mig[0] === 3 && mig[1] !== 'Income' && mig[2] === 1,
    'data from an older version is brought up to date, and a copy from before is kept'
  );

  console.log('An error on one page');
  await loadDemo(p);
  await p.evaluate(() => {
    console.error = () => {};
    E.sprees = () => {
      throw new Error('test failure');
    };
  });
  await p.click('#tabs [data-v=overview]');
  ok(!!(await p.$('.oops')) && /test failure/.test(await p.textContent('.oops')), 'the page says it could not be shown');
  await p.click('#tabs [data-v=tx]');
  ok((await p.$$('.txr')).length > 0, 'the other pages keep working');
  h.errors = h.errors.filter(e => !/AbortError|TransactionInactiveError|The browser stopped the save|Could not save meta/.test(e)); // the refused saves above
  await done(h);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
