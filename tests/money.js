// Everyday use on fictional data: add a payment for a person and a card, pay in another currency, find one payment,
// sort unknown payees, undo, take an import back out, change the home currency. Run: NODE_PATH=$(npm root -g) node tests/money.js
const fs = require('fs'),
  os = require('os'),
  path = require('path');
const { launch, URL, ok, done, csv, loadDemo, sec, pickAcct } = require('./lib');
(async () => {
  const h = await launch(),
    p = h.page,
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-money-')),
    W = ms => p.waitForTimeout(ms);
  const text = s => p.textContent(s),
    tab = async v => {
      await p.click(`#tabs [data-v=${v}]`);
      await W(200);
    };
  const rows = () => p.$$eval('.txr', e => e.map(x => x.textContent)),
    find = async q => {
      await tab('tx');
      await p.fill('#q', q);
      await W(250);
      return rows();
    };
  const nw = async () => {
    await tab('bal');
    return +(await text('.stat .sv')).replace(/[^\d.-]/g, '');
  };
  p.setDefaultTimeout(8000);
  await p.clock.setFixedTime(new Date('2026-12-27T10:00:00')); // the demo data ends in November 2026, so the checks must not depend on the day they run
  await p.goto(URL);
  await loadDemo(p);

  console.log('Add a payment for a person and a card');
  await tab('overview');
  await p.keyboard.press('n');
  await p.waitForSelector('#tamt');
  await p.click('#modal [data-act=axm]:has-text("Meera")');
  const chips = await p.$$eval('#modal [data-act=axa]', e => e.map(x => x.textContent.trim()));
  ok(
    chips.includes('SBI Savings') && chips.includes('Axis Flipkart') && !chips.includes('HDFC Savings'),
    'choosing Meera offers only the accounts and cards of Meera (' + chips.join(', ') + ')'
  );
  await p.click('#modal [data-act=axa]:has-text("Axis Flipkart")');
  await p.fill('#tamt', '1234.5');
  await p.fill('#tdesc', 'Swiggy team lunch');
  ok(/Dining/.test(await text('#axc [aria-pressed=true]')), 'the category is suggested while typing');
  await p.fill('#tnote', 'office treat');
  await p.click('#modal [data-act=txsave]:not([data-v])');
  await W(300);
  let r = await find('1,234.50');
  ok(
    r.length === 1 && /Swiggy team lunch/.test(r[0]) && /Meera/.test(r[0]) && /Axis Flipkart/.test(r[0]),
    'it is found by its amount, with the right person and card'
  );
  ok((await find('office treat')).length === 1, 'and by its note');

  console.log('Edit, delete and undo');
  await p.click('.txr .tx');
  await p.click('.txr.open [data-act=txedit]');
  await p.waitForSelector('#tamt');
  await p.fill('#tamt', '1300');
  await p.click('#modal [data-act=txsave]');
  await W(300);
  ok(/1,300\.00/.test((await find('office treat'))[0]), 'the amount can be corrected');
  if (!(await p.$('.txr.open'))) await p.click('.txr .tx');
  await p.click('.txr.open [data-act=txedit]');
  await p.click('[data-act=txdel]');
  await W(200);
  ok((await find('office treat')).length === 0, 'a payment can be deleted');
  await p.click('#toast [data-act=undo]');
  await W(300);
  ok((await find('office treat')).length === 1, 'and Undo brings it back');

  console.log('Search in plain words');
  r = await find('swiggy over 500 nov');
  ok(r.length > 1 && r.every(x => /swiggy/i.test(x)), 'a name, an amount and a month together find ' + r.length + ' payments');
  ok(/contains .swiggy.*over ₹500.*Nov 2026/.test(await text('#qsay')), 'the page says how it read the search');
  await tab('overview');
  await p.keyboard.press('/');
  await p.fill('#cmdq', '450 chai meera axis');
  await W(150);
  ok(/Add ₹450 for .chai/.test(await text('#cmdl')), 'typing an amount and a name in the search box offers to add it');
  await p.click('#cmdl .ci:has-text("Add ₹450")');
  await p.waitForSelector('#tamt');
  ok(
    (await p.inputValue('#tamt')) === '450' &&
      /Meera/.test(await text('#modal [data-act=axm][aria-pressed=true]')) &&
      /Axis/.test(await text('#modal [data-act=axa][aria-pressed=true]')),
    'the form is filled in with the person and the card'
  );
  await p.click('[data-act=close]');

  console.log('More than one currency');
  await p.click('.top [data-act=add]');
  await p.waitForSelector('#tamt');
  await p.selectOption('#tcur', 'USD');
  await p.waitForSelector('#tchg');
  await p.fill('#tamt', '20');
  await p.fill('#tchg', '1700');
  await p.fill('#tdesc', 'Cloud hosting');
  await p.click('#modal [data-act=txsave]:not([data-v])');
  await W(300);
  r = await find('cloud hosting');
  ok(/1,700\.00/.test(r[0]) && /\$20/.test(r[0]), 'a purchase abroad keeps both amounts');
  const n0 = await nw();
  await p.click('#main [data-act=acctnew]');
  await p.waitForSelector('#sbt');
  await p.selectOption('#sbc2', 'USD');
  await p.waitForSelector('#sbr');
  ok(+(await p.inputValue('#sbr')) === 85, 'the rate from that purchase is already known');
  await p.fill('#sbn', 'Dollar account');
  await p.fill('#sbv', '100');
  await p.click('[data-act=sbsave]');
  await W(300);
  ok(
    /\$100\.00/.test(await text('.lr:has-text("Dollar account")')) && Math.abs((await nw()) - n0 - 8500) < 1.5,
    'a dollar account shows dollars and adds its rupee value to net worth'
  );
  await sec(p, 'money');
  await p.fill('#rt-USD', '90');
  await p.click('[data-act=ratesave][data-v=USD]');
  await W(200);
  ok(Math.abs((await nw()) - n0 - 9000) < 1.5, 'a new rate changes the total');
  await sec(p, 'money');
  await p.selectOption('#scur', 'USD');
  await p.waitForSelector('#cdr');
  await p.fill('#cdr', '90');
  await p.click('[data-act=curconv]');
  await W(400);
  const usd = await nw();
  ok(Math.abs(usd - (n0 + 9000) / 90) < 2 && /\$/.test(await text('.stat .sv')), 'totals can be shown in dollars');
  ok(/₹4,12,650\.00/.test(await text('#main')), 'while a rupee account still shows rupees');
  await p.click('#toast [data-act=undo]');
  await W(300);
  ok(Math.abs((await nw()) - n0 - 9000) < 1.5, 'and Undo goes back');

  console.log('Sort payees nobody knows');
  const f = path.join(tmp, 'a.csv');
  fs.writeFileSync(
    f,
    csv([
      ['12/11/2026', '"UPI-QUIXOTE ZED-TRANSFER"', '', '5000.00', '15000.00'],
      ['13/11/2026', '"UPI-QUIXOTE ZED-TRANSFER"', '', '2500.00', '17500.00'],
      ['14/11/2026', '"UPI-BLORPMART XY"', '700.00', '', '16800.00']
    ])
  );
  const inc = async () => {
      await tab('overview');
      return +(await text('.flw[data-v=inc] > .num')).replace(/[^\d]/g, '');
    },
    i0 = await inc();
  await p.setInputFiles('#file', f);
  await p.waitForSelector('#modal .prev');
  ok(/Every row matches the running balance/.test(await text('#modal')), 'the balance column proves the file is complete');
  await pickAcct(p);
  await p.fill('#inm', 'Zed Bank');
  await p.click('[data-act=impgo]');
  await W(400);
  ok((await inc()) === i0, 'money from an unknown person is not counted as income');
  await p.click('#main .done [data-act=dtab]');
  await p.waitForSelector('.srtr');
  await p.click('.srtr:has-text("QUIXOTE") [data-act=srt]:has-text("Income")');
  await W(300);
  ok(!/QUIXOTE/.test(await text('#main')) && (await inc()) === i0 + 7500, 'one answer moves both payments into income');
  await sec(p, 'money');
  ok(/Quixote/i.test(await text('.setp')), 'and the answer is listed in Settings, where it can be changed');

  console.log('Money inside the family, periods and axes');
  await tab('overview');
  await p.evaluate(() => {
    const t = S.tx.filter(t => t.amt < 0 && t.cat === 'Shopping').slice(0, 2);
    t.forEach(x => ((x.desc = 'UPI-MEERA TEST-XX1234'), (x.cat = 'Other')));
    save();
    render();
  });
  await p.click('[data-act=famdlg]');
  await p.click('[data-act=famgo]');
  await W(300);
  ok(
    !(await p.$('[data-act=famdlg]')) && (await p.evaluate(() => S.rules['MEERA TEST'])) === 'Transfers',
    'payments to a family member become transfers'
  );
  await p.click('#toast [data-act=undo]');
  await W(300);
  ok(!!(await p.$('[data-act=famdlg]')), 'and Undo brings the question back');
  await p.selectOption('#fysel', 'fy|0');
  ok(/^FY 2026/.test(await text('.stl b')), 'a financial year can be picked from the period list');
  await p.click('[data-act=pstep][data-v="1"]').catch(() => {});
  await p.selectOption('#fysel', '3m');
  ok(/Last 3 months/.test(await text('.stl b')), 'and so can a number of months');
  const ax = await p.evaluate(() =>
    [
      [0, 97e3],
      [0, 1.23e5],
      [-4e4, 2.1e5],
      [-900, 6e5],
      [0, 0]
    ].map(([l, h]) => axis(l, h))
  );
  const round = a => /^[125]$/.test(String(+(a.ticks[1] - a.ticks[0]).toPrecision(3)).replace(/[0.]/g, ''));
  ok(
    ax.every(a => a.ticks.length >= 2 && a.ticks.length <= 8 && round(a)) && ax[3].ticks[0] === 0 && ax[2].min < 0 && ax[1].max >= 1.23e5,
    'chart axes use round steps'
  );

  console.log('Take an import back out');
  await tab('bal');
  ok(/Zed Bank/.test(await text('#main')) && /16,800\.00/.test(await text('#main')), 'the import set the closing balance');
  await tab('up');
  await p.click('[data-act=dtab][data-v=files]');
  await p.click('[data-act=updel]');
  await W(300);
  await tab('bal');
  ok(
    !/Zed Bank/.test(await text('#main')) && (await inc()) === i0,
    'removing the file takes out its payments, its balance and the account it made'
  );

  console.log('Copy a table from a bank page');
  await tab('up');
  await p.click('[data-act=dtab][data-v=check]');
  await p.click('#main [data-act=paste]');
  await p.fill(
    '#ptxt',
    'Date\tDescription\tWithdrawal\tDeposit\tBalance\n12/11/2026\tTEST STORE\t250.00\t\t9750.00\n13/11/2026\tTEST CAFE\t50.00\t\t9700.00'
  );
  await p.click('[data-act=pastego]');
  await p.waitForSelector('#modal .prev');
  ok(
    /2 payments/.test(await text('#modal')) && /matches the running balance/.test(await text('#modal')),
    'pasted rows are read like a file'
  );
  await p.click('[data-act=impcancel]');

  console.log('Sprees and late statements');
  await tab('ana');
  await p.click('[data-act=anasub][data-v=spree]');
  await W(300);
  ok((await p.$$('.spr')).length > 0 && /× your normal/.test(await text('.spr')), 'days far above normal are listed');
  await p.click('.spr');
  await W(300);
  ok((await rows()).length > 0, 'and open their payments');
  await tab('overview');
  ok(
    /stop on 22 Nov 2026/.test(await text('.hero')) && /nothing is compared until/.test(await text('.flows + .fnote')),
    'payments typed in today do not make older statements look like a drop in spending'
  );
  await done(h);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
