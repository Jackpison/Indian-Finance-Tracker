// How fast the app is with ten years of data (fictional). Not part of npm test: NODE_PATH=$(npm root -g) node tests/speed.js [cpu slowdown]
const { launch, URL } = require('./lib');
const N = 30000;
function big() {
  const shops = [
      'SWIGGY',
      'BIGBASKET',
      'UBER TRIP',
      'AMAZON PAY',
      'IRCTC',
      'APOLLO PHARMACY',
      'NETFLIX',
      'SHELL PETROL',
      'DMART',
      'CORNER CAFE'
    ],
    accts = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'],
    tx = [],
    start = Date.UTC(2017, 0, 1),
    days = 3640;
  let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) {
    const a = Math.floor(rnd() * 6),
      d = new Date(start + Math.floor((i / N) * days) * 864e5).toISOString().slice(0, 10),
      pay = i % 250 === 0;
    tx.push({
      id: 't' + i,
      d,
      desc: pay ? 'SALARY ACME LTD' : `UPI/${shops[Math.floor(rnd() * 10)]} ${Math.floor(rnd() * 400)}/${100000 + i}`,
      amt: pay ? 90000 : -Math.round(rnd() * 300000) / 100,
      acct: accts[a],
      m: a % 2 ? 'm2' : 'm1',
      src: 'u1',
      b: Math.round(rnd() * 9e6) / 100
    });
  }
  return {
    tx,
    hold: [],
    uploads: [{ id: 'u1', name: 'big.csv', n: N }],
    vault: [],
    members: [
      { id: 'm1', name: 'Aarav', color: '#3B5BFF' },
      { id: 'm2', name: 'Meera', color: '#E0568F' }
    ],
    accts: accts.map((id, i) => ({
      id,
      name: 'Bank ' + i + ' Savings',
      type: i > 3 ? 'card' : 'bank',
      member: i % 2 ? 'm2' : 'm1',
      bank: 'BANK' + i,
      no: String(1000 + i),
      bal: 50000,
      balAsOf: '2026-12-01'
    })),
    rules: {},
    cur: 'INR',
    v: 2
  };
}
(async () => {
  const h = await launch(),
    p = h.page,
    out = [];
  await p.goto(URL);
  const slow = +process.argv[2] || 1;
  if (slow > 1) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: slow });
  await p.evaluate(j => {
    applyState(j);
    render();
  }, big());
  /* first number: everything worked out again, as after a change. The other two: just opening the page. */
  const t = async (name, f) =>
    out.push([
      name,
      await p.evaluate(
        `(async()=>{const a=[];for(let i=0;i<3;i++){if(!i)S._rv++;const t=performance.now();await(${f})(i);document.body.offsetHeight;a.push(performance.now()-t)}return a})()`
      )
    ]);
  await t('save', `async()=>{save();await flush()}`);
  await t('load (after decryption)', `()=>{applyState(JSON.parse(snapshot()))}`);
  for (const range of ['3m', 'all'])
    for (const v of ['overview', 'bal', 'tx', 'cards', 'rec', 'up'])
      await t(`${v} ${range}`, `()=>{S.range='${range}';S.view='${v}';render()}`);
  for (const s of ['trends', 'cats', 'spree', 'patterns', 'years', 'people', 'tax'])
    await t(`analytics ${s}`, `()=>{S.range='all';S.view='ana';S.ana='${s}';render()}`);
  await t('switch person', `i=>{S.view='overview';S.member=['m1','m2','all'][i];render()}`);
  await t('search', `i=>{S.view='tx';S.q=['swiggy','swiggy over 500','cafe nov'][i];if(!i)render();renderTxRows()}`);
  await t('search box (Ctrl K)', `i=>{cmdItems(['swig','450 lunch','amazon'][i])}`);
  for (const [n, a] of out) console.log(n.padEnd(26), a.map(x => x.toFixed(0).padStart(6)).join('') + ' ms');
  if (h.errors.length) console.log(h.errors.slice(0, 5));
  await h.browser.close();
})();
