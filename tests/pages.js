// Pictures of every page on a computer (light and total dark) and a phone, with fictional data, to look at before a release.
// Reports page errors and pages wider than the screen. Not part of npm test: NODE_PATH=$(npm root -g) node tests/pages.js <folder>
const fs = require('fs'),
  path = require('path'),
  { chromium } = require('playwright'),
  L = require('./lib');
const out = process.argv[2];
if (!out) {
  console.error('Usage: node tests/pages.js <folder outside the project>');
  process.exit(2);
}
fs.mkdirSync(out, { recursive: true });
const PAGES = ['overview', 'bal', 'tx', 'cards', 'rec', 'inv', 'vault', 'up'],
  ANA = ['trends', 'cats', 'spree', 'patterns', 'years', 'people', 'tax'],
  SETS = ['general', 'family', 'money', 'security', 'backup', 'data', 'updates'],
  // dialogs and opened parts: the page they belong to, and what opens them
  OPEN = {
    'dlg-pay': ['overview', () => A.add()],
    'dlg-account': ['bal', () => A.acctnew({ dataset: {} })],
    'dlg-card': ['cards', () => acctForm(S.accts.find(a => a.type === 'card'))],
    'dlg-holding': ['inv', () => holdForm(S.hold[2])],
    'dlg-history': ['inv', () => holdInfo(S.hold[2].id)],
    'dlg-vault': ['vault', () => A.vadd()],
    'dlg-paste': ['up', () => A.paste()],
    'dlg-guide': ['settings', () => A.guide()],
    'dlg-search': ['overview', () => A.cmd()],
    'tx-filters': ['tx', () => document.querySelector('.fbtn').click()],
    'tx-open': ['tx', () => document.querySelector('.txr .tx').click()]
  };
(async () => {
  const b = await chromium.launch();
  let bad = 0;
  const run = async (tag, width, height, theme, phone) => {
    const c = await b.newContext({ viewport: { width, height }, isMobile: !!phone, hasTouch: !!phone, reducedMotion: 'reduce' }),
      p = await c.newPage(),
      say = m => {
        bad++;
        console.log(`${tag}: ${m}`);
      };
    p.on('pageerror', e => say(e.message));
    await p.addInitScript(t => localStorage.setItem('pocketbook.theme', t), theme);
    await p.goto(L.URL);
    await L.gate(p);
    await L.loadDemo(p);
    /* what the demo family lacks: vault items, a payee nobody knows, an imported file */
    await p.evaluate(() => {
      const m = S.members;
      S.vault = [
        { id: 'v1', m: m[0].id, kind: 'Credit card', label: 'ICICI Amazon Pay', value: '4000 1234 5678 9010', note: 'Expires 08/29' },
        { id: 'v2', m: m[0].id, kind: 'PAN', label: 'PAN card', value: 'ABCDE1234F' },
        { id: 'v3', m: m[1].id, kind: 'UPI ID', label: 'UPI', value: 'meera@example' }
      ];
      const pay = (d, desc, amt, cat) => S.tx.push({ id: 'x' + desc, d, desc, amt, cat, acct: 'a1', m: m[0].id });
      pay('2026-11-12', 'UPI-RAVI TRADERS-PAYMENT', -4200, 'Other');
      pay('2026-11-10', 'UPI-KIRAN STORES', -860, 'Other');
      pay('2026-11-09', 'IMPS-P SHARMA-SHARE', 3500, RECV);
      S._rv = (S._rv || 0) + 1;
      S.uploads = [
        {
          id: 'u1',
          name: 'hdfc-oct-2026.pdf',
          kind: 'tx',
          at: 1793500000000,
          acct: 'a1',
          accts: ['a1'],
          from: '2026-10-01',
          to: '2026-10-31',
          added: 31,
          dup: 2,
          ok: true
        },
        { id: 'u2', name: 'funds-2026.xlsx', kind: 'hold', at: 1793600000000, added: 2, updated: 1, dup: 0 }
      ];
    });
    const shot = async (name, state, open) => {
      await p.evaluate(s => {
        closeModal();
        closeCmd();
        Object.assign(S, s);
        render();
        document.querySelector('#toast').classList.remove('on');
        scrollTo(0, 0);
      }, state);
      if (open) await p.evaluate(open);
      await p.mouse.move(0, 0);
      await p.waitForTimeout(300);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 0) say(`${name} is ${wide} px wider than the screen`);
      await p.screenshot({ path: path.join(out, `${tag}-${name}.png`), fullPage: !/^dlg/.test(name) });
    };
    for (const v of PAGES) await shot(v, { view: v });
    for (const a of ANA) await shot('ana-' + a, { view: 'ana', ana: a });
    for (const s of SETS) await shot('settings-' + s, { view: 'settings', sec: s });
    for (const t of ['sort', 'files']) await shot('up-' + t, { view: 'up', dtab: t });
    for (const k in OPEN) await shot(k, { view: OPEN[k][0], sec: 'general', dtab: 'check' }, OPEN[k][1]);
    await c.close();
  };
  await Promise.all([run('light', 1440, 900, 'light'), run('dark', 1251, 900, 'tdark'), run('phone', 390, 844, 'dark', true)]);
  await b.close();
  console.log(bad ? `${bad} problems` : `All pages drawn without errors, pictures in ${out}`);
  process.exit(bad ? 1 : 0);
})();
