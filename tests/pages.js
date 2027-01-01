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
  SETS = ['general', 'updates'];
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
    const shot = async (name, state) => {
      await p.evaluate(s => {
        closeModal();
        Object.assign(S, s);
        render();
        document.querySelector('#toast').classList.remove('on');
        scrollTo(0, 0);
      }, state);
      await p.waitForTimeout(300);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 0) say(`${name} is ${wide} px wider than the screen`);
      await p.screenshot({ path: path.join(out, `${tag}-${name}.png`), fullPage: true });
    };
    for (const v of PAGES) await shot(v, { view: v });
    for (const a of ANA) await shot('ana-' + a, { view: 'ana', ana: a });
    for (const s of SETS) await shot('settings-' + s, { view: 'settings', sec: s });
    await c.close();
  };
  await Promise.all([run('light', 1440, 900, 'light'), run('dark', 1251, 900, 'tdark'), run('phone', 390, 844, 'dark', true)]);
  await b.close();
  console.log(bad ? `${bad} problems` : `All pages drawn without errors, pictures in ${out}`);
  process.exit(bad ? 1 : 0);
})();
