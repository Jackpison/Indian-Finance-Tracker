/* What the pages say and show: signs, labels, groups. Run: NODE_PATH=$(npm root -g) node tests/look.js */
const { launch, URL, ok, done, loadDemo } = require('./lib');
(async () => {
  const h = await launch(),
    p = h.page;
  await p.goto(URL);
  await loadDemo(p);
  const go = s =>
    p.evaluate(s => {
      Object.assign(S, s);
      render();
      return document.querySelector('#main').textContent;
    }, s);
  console.log('Signs');
  ok(
    await p.evaluate(() => money(-38420) === '−₹38,420' && compact(-1500) === '−₹1.5K' && sgn(-5) === '−₹5' && money(-0.2) === '₹0'),
    'one minus sign everywhere, and none on a zero'
  );
  console.log('Overview');
  const big = await p.evaluate(() => {
    S.view = 'overview';
    render();
    const c = [...document.querySelectorAll('#main .card')].find(x => /^Largest payments/.test(x.textContent));
    return [...c.querySelectorAll('.lr')].map(x => x.textContent);
  });
  ok(big.filter(t => /Greenview/.test(t)).length === 1 && /3 times, last on 2 Nov/.test(big[0]), 'the same rent three times is one line');
  console.log('Accounts');
  const bal = await go({ view: 'bal' });
  ok(!/With investments/.test(bal), 'the chart does not explain a line it does not draw');
  ok(/1 card without a balance/.test(bal) && !/1 account without a balance/.test(bal), 'a card without a balance is named as a card');
  console.log('Recurring');
  await go({ view: 'rec' });
  ok((await p.$$('.n30 > i')).length === 30, 'the next 30 days are 30 days');
  console.log('Analytics');
  const yr = await go({ view: 'ana', ana: 'years' });
  ok(/FY 2026–27 so far/.test(yr) && /FY 2025–26 from Dec/.test(yr), 'a past year whose records start late says from when');
  for (const [width, label] of [
    [1280, 'a computer'],
    [390, 'a phone']
  ]) {
    await p.setViewportSize({ width, height: 844 });
    await go({ view: 'ana', ana: 'cats' });
    const t = await p.evaluate(() => ({
      n: document.querySelectorAll('.tm').length,
      blank: document.querySelectorAll('.tm.mini').length,
      rest: [...document.querySelectorAll('.tm')].some(x => / more/.test(x.textContent))
    }));
    ok(t.n >= 5 && !t.blank && t.rest, `every tile of Who you paid carries a name on ${label} (${t.n} tiles)`);
  }
  await go({ view: 'ana', ana: 'patterns' });
  ok((await p.$eval('#ch-cal', e => e.parentElement.scrollLeft)) > 0, 'on a phone the calendar opens at the newest days');
  await done(h);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
