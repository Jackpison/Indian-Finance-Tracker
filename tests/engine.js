/* The money rules, tested without a browser. Run: node tests/engine.js   (all names and numbers are made up) */
const E = require('../js/engine.js');
let fails = 0;
const ok = (c, m) => {
  console.log((c ? '  ok   ' : '  FAIL ') + m);
  if (!c) fails++;
};
const eq = (a, b, m) =>
  ok(
    JSON.stringify(a) === JSON.stringify(b),
    m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`)
  );

console.log('Money in is income only with evidence');
eq(E.autoCat('NEFT-ACME TECHNOLOGIES-SALARY', 90000), 'Income', 'salary is income');
eq(E.autoCat('INT PD SAVINGS ACCOUNT', 900), 'Income', 'interest is income');
eq(E.autoCat('UPI/TESTER FRIEND/dinner split', 400), E.RECV, 'money from a person is "Money received", not income');
eq(E.autoCat('AMAZON SELLER REFUND', 1200), 'Shopping', 'a refund goes back to the category it came from');
eq(E.autoCat('BAJAJ FINANCE LOAN DISBURSAL', 200000), E.RECV, 'a loan paid out to you is not income and does not reduce spending');
eq(E.autoCat('UPI-LANDLORD RENT DEPOSIT BACK', 50000), E.RECV, 'money in about rent does not cancel your own rent');
eq(E.autoCat('INT PD CHARGE', -50), 'Fees', 'a debit is never income');
eq(E.autoCat('SWIGGY INSTAMART', -300), 'Groceries', 'Instamart is groceries, not dining');
eq(E.categorize('UPI-RAHULX TEST', 500, { RAHULX: 'Housing' }), E.RECV, 'a rule made for payments out does not apply to money in');
eq(E.categorize('UPI-RAHULX TEST', 500, { 'RAHULX TEST+': 'Income' }), 'Income', 'a rule made for money in does');
{
  const m = [1, 2, 3, 4].map(i => ({ d: `2026-0${i}-03`, desc: 'NEFT-GLOBEX LLP', amt: 40000 + i, acct: 'a', cat: E.RECV }));
  eq(E.regularPayers(m, {}).length, 4, 'someone who pays every month becomes income');
  eq(E.regularPayers(m, { 'GLOBEX LLP+': E.RECV }).length, 0, 'unless you said otherwise');
  eq(E.regularPayers(m.slice(0, 2), {}).length, 0, 'two months is not enough');
}

console.log('Every rupee lands in one flow');
{
  const f = E.flows([
    { amt: 1000, cat: 'Income' },
    { amt: -300, cat: 'Dining' },
    { amt: 50, cat: 'Dining' },
    { amt: -200, cat: 'Investments' },
    { amt: -500, cat: 'Transfers' },
    { amt: 70, cat: E.RECV }
  ]);
  eq(
    [f.inc, f.sp, f.refund, f.inv, f.moved, f.recv, f.net, f.left],
    [1000, 250, 50, 200, 500, 70, 750, 550],
    'income, spent, refunds, invested, moved, received, kept, left over'
  );
}

console.log('An unfinished period is compared with the same days');
{
  const p = E.period('m0', 0, '2025-01-01', '2026-11-10');
  eq(
    [p.from, p.end, p.pf, p.pt, p.partial, p.prevOk],
    ['2026-11-01', '2026-11-10', '2026-10-01', '2026-10-10', true, true],
    '1 to 10 Nov against 1 to 10 Oct'
  );
  const q = E.period('3m', 0, '2025-01-01', '2026-11-30');
  eq(
    [q.from, q.end, q.pf, q.pt, q.partial],
    ['2026-09-01', '2026-11-30', '2026-06-01', '2026-08-31', false],
    'three whole months against the three before'
  );
  const f = E.period('fy', 0, '2024-01-01', '2026-11-10');
  eq(
    [f.from, f.pf, f.pt, f.label],
    ['2026-04-01', '2025-04-01', '2025-11-10', 'FY 2026–27'],
    'a year in progress against the same part of last year'
  );
  const s = E.period('m0', 2, '2025-01-01', '2026-11-10');
  eq([s.from, s.to, s.partial], ['2026-09-01', '2026-09-30', false], 'stepping back two months');
  eq(E.period('3m', 0, '2026-08-15', '2026-11-30').prevOk, false, 'no comparison when the earlier period is only partly on record');
  eq(E.shiftMonths('2026-03-31', -1), '2026-02-28', 'month ends stay month ends');
}
eq(
  E.fullMonths(['2026-09', '2026-10', '2026-11'], '2026-09-01', '2026-11-10'),
  ['2026-09', '2026-10'],
  'averages leave out the month in progress'
);

console.log('The running balance proves a file');
const R = (d, amt, b, desc = 'X') => ({ d, amt, b, desc });
{
  const up = [R('2026-01-01', 100, 1100), R('2026-01-02', -50, 1050), R('2026-01-03', -25, 1025)],
    a = E.checkRunning(up);
  eq([a.verified, a.desc, a.opening, a.closing], [true, false, 1000, 1025], 'oldest first');
  const b = E.checkRunning(up.slice().reverse());
  eq([b.verified, b.desc, b.opening, b.closing], [true, true, 1000, 1025], 'newest first gives the same balances');
  const c = E.checkRunning(up.map(x => ({ ...x, amt: -x.amt })));
  eq([c.verified, c.flip, c.opening], [true, true, 1000], 'reversed signs are noticed');
  const bad = E.checkRunning([R('2026-01-01', 1, 5), R('2026-01-02', 1, 5), R('2026-01-03', 1, 5)]);
  eq([bad.usable, bad.verified], [false, false], 'a balance column that does not add up is not used');
}

console.log('The same payment is imported once, whatever the file calls it');
{
  const have = [
    { d: '2026-01-05', amt: -200, desc: 'UPI/SWIGGY/123', b: 800 },
    { d: '2026-01-05', amt: -200, desc: 'UPI/ZOMATO/9', b: 600 }
  ];
  eq(
    E.planImport(have, [
      { d: '2026-01-05', amt: -200, desc: 'UPI-SWIGGY-ORDER', b: 800 },
      { d: '2026-01-05', amt: -200, desc: 'UPI-ZOMATO', b: 600 }
    ]).map(x => x.st),
    ['similar', 'similar'],
    'PDF then CSV of the same days adds nothing'
  );
  eq(
    E.planImport(have, [{ d: '2026-01-05', amt: -200, desc: 'CHAI', b: 400 }]).map(x => x.st),
    ['new'],
    'a third equal payment with its own balance is new'
  );
  eq(
    E.planImport(
      [{ d: '2026-01-05', amt: -20, desc: 'tea' }],
      [
        { d: '2026-01-05', amt: -20, desc: 'Tea' },
        { d: '2026-01-05', amt: -20, desc: 'tea' }
      ]
    ).map(x => x.st),
    ['same', 'new'],
    'two equal payments in the file and one on record adds one'
  );
}

console.log('Files find their own account');
{
  const ac = [
    { id: 'a', bal: 1000 },
    { id: 'b', bal: 555 }
  ];
  eq((E.guessAccount([], { usable: true, verified: true, opening: 555 }, ac, new Map()) || {}).id, 'b', 'by the balance that carries on');
  eq(
    E.guessAccount([], { usable: true, opening: 555 }, ac, new Map()),
    null,
    'but not from one matching number in a file that does not prove itself'
  );
  eq(
    E.guessAccount(
      [{ d: '2026-01-02', amt: -1 }],
      { usable: true, verified: true, opening: 555 },
      [{ id: 'b', bal: 555, balAsOf: '2026-05-01' }],
      new Map()
    ),
    null,
    'nor from a balance that is newer than the file'
  );
  const tx = new Map([['a', [1, 2, 3, 4].map(i => ({ d: `2026-01-0${i}`, amt: -i }))]]);
  eq(
    (
      E.guessAccount(
        [1, 2, 3, 4, 5].map(i => ({ d: `2026-01-0${i}`, amt: -i })),
        null,
        ac,
        tx
      ) || {}
    ).id,
    'a',
    'by payments already there'
  );
  eq(E.guessAccount([{ d: '2026-01-01', amt: -9 }], null, ac, tx), null, 'otherwise it asks');
}
eq(
  E.readMeta('Sample Bank\nAccount Number : XXXXXXXX4321\nDate,Narration'),
  { type: 'bank', no: '4321', sure: true },
  'account number above the table'
);
{
  const m = E.readMeta(
    'CREDIT CARD STATEMENT\nCard Number: 4000 12XX XXXX 9876\nStatement Date 12/11/2026\nPayment Due Date: 02/12/2026\nTotal Amount Due Rs. 12,345.60\nCredit Limit Rs 2,00,000'
  );
  eq(
    [m.type, m.no, m.due, m.limit, m.dueDate],
    ['card', '9876', 12345.6, 200000, '02/12/2026'],
    'a card statement gives its due amount, date and limit'
  );
}
eq(E.readMeta('nothing here').sure, false, 'no guess without evidence');

console.log('Balances over time and missing statements');
{
  const a = {
      id: 'a',
      bal: 300,
      balAsOf: '2026-03-31',
      st: [
        { f: '2026-01-01', t: '2026-01-31', o: 0, c: 100, v: 1 },
        { f: '2026-03-01', t: '2026-03-31', o: 250, c: 300, v: 1 }
      ]
    },
    tx = [
      { d: '2026-01-10', amt: 100 },
      { d: '2026-03-10', amt: 50 }
    ];
  eq(
    E.balanceSeries(a, tx, ['2025-12', '2026-01', '2026-02', '2026-03']),
    [null, 100, 100, 300],
    'month-end balances come from the nearest statement'
  );
  eq(
    E.breaks(a).map(b => [b.diff, b.ok]),
    [[150, false]],
    'a statement that starts ₹150 higher than the last one ended means one is missing'
  );
  eq(
    E.coverage(a, tx, [], ['2026-01', '2026-02', '2026-03', '2026-04']).map(x => x.s),
    ['ok', 'gap', 'ok', 'late'],
    'the missing month is marked'
  );
  const q = { ...a, st: [a.st[0], { ...a.st[1], o: 100 }] };
  eq(
    E.coverage(q, tx, [], ['2026-02']).map(x => x.s),
    ['quiet'],
    'a month with no payments is fine when the balances join up'
  );
}

console.log('The data check');
{
  const S = {
    rules: {},
    uploads: [],
    accts: [
      { id: 'b', type: 'bank', member: 'm', bal: 10, balAsOf: '2026-11-20' },
      { id: 'n', type: 'bank', member: 'm' }
    ],
    hold: [{ id: 'h', name: 'FD', type: 'FD / RD', m: 'm', value: 500, maturity: '2026-10-01' }],
    tx: [
      { d: '2026-11-01', amt: -4000, desc: 'CRED CLUB CC PAYMENT', cat: 'Transfers', acct: 'b', m: 'm' },
      { d: '2026-11-02', amt: 900, desc: 'UPI TESTER', cat: E.RECV, acct: 'b', m: 'm' },
      { d: '2026-11-02', amt: -7, desc: 'ODD', cat: 'Other', acct: 'n', m: 'm' },
      { d: '2026-11-03', amt: -70, desc: 'A', cat: 'Dining', acct: 'b', m: 'm', src: 'f1' },
      { d: '2026-11-03', amt: -70, desc: 'B', cat: 'Dining', acct: 'b', m: 'm', src: 'f2' }
    ]
  };
  const h = E.health(S, '2026-11-25', 'all'),
    g = k => h.find(x => x.k === k);
  ok(g('cardpay') && g('cardpay').v === 4000, 'card bills paid with no card statement are reported with the amount');
  ok(g('recv').v === 900 && g('other').n === 1, 'unsorted money in and out are listed');
  ok(g('dup').n === 1, 'a payment brought in by two files is found');
  ok(g('past').v === 500 && g('nobal').n === 1, 'a matured deposit and an account without a balance are found');
  eq(E.health({ ...S, tx: [], hold: [], accts: [] }, '2026-11-25').length, 0, 'nothing to report when all is well');
}
console.log('Currencies');
{
  const r = {};
  E.setRate(r, 'USD', '2026-06-01', 84);
  E.setRate(r, 'USD', '2026-01-01', 80);
  eq(
    [
      E.rateOn(r, 'USD', 'INR', '2026-03-05'),
      E.rateOn(r, 'USD', 'INR', '2026-07-01'),
      E.rateOn(r, 'USD', 'INR', '2025-01-01'),
      E.rateOn(r, 'INR', 'INR', '2026-01-01'),
      E.rateOn(r, 'EUR', 'INR', '2026-01-01')
    ],
    [80, 84, 80, 1, null],
    'a payment uses the rate of its own day; no rate means unknown, never 1'
  );
  E.setRate(r, 'EUR', '2026-01-01', 90);
  const b = E.rebaseRates(r, 'INR', 'USD', null, '2026-07-01');
  ok(
    Math.abs(E.rateOn(b, 'INR', 'USD', '2026-07-01') - 1 / 84) < 1e-9 && Math.abs(E.rateOn(b, 'EUR', 'USD', '2026-01-01') - 90 / 80) < 1e-9,
    'changing the home currency re-expresses every rate'
  );
}
eq(E.readMeta('Account No: 000012345678\nCurrency: USD').cur, 'USD', 'the currency printed in a file is read');

console.log('Search');
{
  const T = '2026-11-22',
    P = q => {
      const o = E.parseQuery(q, T);
      return [o.words.join(' '), o.nums.join(' '), o.min ?? '', o.max ?? '', o.from || '', o.to || ''];
    };
  eq(P('swiggy over 500 nov'), ['swiggy', '', 500, '', '2026-11-01', '2026-11-30'], 'swiggy over 500 nov');
  eq(P('dec'), ['', '', '', '', '2025-12-01', '2025-12-31'], 'a month without a year is the latest one');
  eq(P('meera hdfc 1,250'), ['meera hdfc', '1250', '', '', '', ''], 'names, account and an amount');
  eq(P('10-20 oct'), ['', '', '', '', '2026-10-10', '2026-10-20'], 'a range of days');
  eq(P('500-1000'), ['', '', 500, 1000, '', ''], 'a range of amounts');
  eq(P('rent above 1.5l since march 2026'), ['rent', '', 150000, '', '2026-03-01', ''], 'lakhs and since');
  eq(P('12 nov 2025 uber'), ['uber', '', '', '', '2025-11-12', '2025-11-12'], 'one day');
  eq(P('last month'), ['', '', '', '', '2026-10-01', '2026-10-31'], 'last month');
  eq(P('fy25 school'), ['school', '', '', '', '2025-04-01', '2026-03-31'], 'a financial year');
  eq(P('"may flowers"'), ['may flowers', '', '', '', '', ''], 'quotes keep words as they are');
  const t = { d: '2026-11-10', amt: -649, cat: 'Subscriptions' },
    m = q => E.matchQuery(E.parseQuery(q, T), t, 'netflix.com subscriptions icici amazon pay meera', [-649]);
  eq(
    ['netflix', '649', 'over 649', 'meera icici nov', 'oct', '700', 'money in'].map(m),
    [true, true, false, true, false, false, false],
    'only what fits is found'
  );
}
console.log('Sprees and usual spending');
{
  const tx = [];
  for (let i = 0; i < 120; i++) tx.push({ d: E.addDays('2026-07-01', i), amt: -300, cat: 'Dining', desc: 'CAFE TESTER' });
  for (const [d, a] of [
    ['2026-10-10', -6000],
    ['2026-10-12', -4000]
  ])
    tx.push({ d, amt: a, cat: 'Shopping', desc: 'MEGASTORE' });
  tx.push({ d: '2026-10-20', amt: -50000, cat: 'Housing', desc: 'RENT' });
  const s = E.sprees(tx, '2026-07-01', '2026-10-28');
  eq(
    [s.length, s[0].from, s[0].to, s[0].cats[0][0]],
    [1, '2026-10-10', '2026-10-12', 'Shopping'],
    'two big days close together are one spree; rent is not one'
  );
  ok(s[0].over === 10000, 'and it says how much it was above usual');
  const u = E.versusUsual(tx, '2026-10', '2026-07-01', '2026-10-28'),
    sh = u.rows.find(x => x.c === 'Shopping');
  eq([sh.now, sh.usual, u.n], [10000, 0, 3], 'a month is compared with your usual month, category by category');
}
console.log('Accounts that stopped');
{
  const run = (id, from, n, step, amt) => Array.from({ length: n }, (_, i) => ({ d: E.addDays(from, i * step), amt, acct: id })),
    A = [{ id: 'a' }, { id: 'b' }];
  const by = new Map([
      ['a', run('a', '2026-09-01', 40, 2, -500)],
      ['b', run('b', '2026-12-01', 1, 1, -50)]
    ]),
    r = E.behind(A, by, '2026-12-01'),
    r2 = E.behind(A, by, '2026-11-21');
  eq([r.ids, r.d, r.share > 0.9], [['a'], '2026-11-18', true], 'one payment typed in later does not hide that the bank statements stopped');
  eq(r2.ids, [], 'a few quiet days are normal');
  eq(
    E.behind([{ id: 'a', st: [{ f: '2026-09-01', t: '2026-11-30' }] }], by, '2026-12-01').ids,
    [],
    'a statement that covers the days counts, even without payments'
  );
}
console.log('Yearly return and fund units');
{
  const near = (a, b, m) => ok(Math.abs(a - b) < 0.0005, `${m} (${(a * 100).toFixed(2)}%)`);
  near(
    E.xirr([
      { d: '2024-01-01', a: -1000 },
      { d: '2025-12-31', a: 1210 }
    ]),
    0.1,
    '1,000 that became 1,210 in two years made 10% a year'
  );
  near(
    E.xirr([
      { d: '2024-01-01', a: -1000 },
      { d: '2024-12-31', a: -1000 },
      { d: '2025-12-31', a: 1890 }
    ]),
    -0.0371,
    'a loss is a negative yearly return'
  );
  eq(E.xirr([{ d: '2024-01-01', a: -1000 }]), null, 'money that never came back has no return');
  eq(
    E.xirr([
      { d: '2024-01-01', a: 5 },
      { d: '2025-01-01', a: 5 }
    ]),
    null,
    'nor has money that was never put in'
  );
  eq(
    E.yearly([{ fl: [{ d: '2026-06-01', k: 'b', a: 100 }], invested: 100, value: 130, asof: '2026-08-01' }], '2026-08-01').rate,
    null,
    'under a year no yearly figure is shown'
  );
  const f = {
    name: 'Sample Equity Fund',
    units: 120,
    invested: 0,
    fl: [
      { d: '2024-01-10', k: 'b', a: 1000, u: 100 },
      { d: '2025-06-10', k: 'b', a: 2000, u: 100 },
      { d: '2025-07-10', k: 'b', a: 500, u: 20 },
      { d: '2025-07-12', k: 'x', a: -500, u: -20 },
      { d: '2026-01-10', k: 's', a: -2600, u: -130 },
      { d: '2026-02-10', k: 'n', a: 0, u: 50 }
    ]
  };
  const l = E.lots(f);
  eq(
    l.sold,
    [
      { buy: '2024-01-10', sell: '2026-01-10', u: 100, cost: 1000, got: 2000 },
      { buy: '2025-06-10', sell: '2026-01-10', u: 30, cost: 600, got: 600 }
    ],
    'the oldest units are sold first, and a reversed purchase is not a sale'
  );
  eq(
    l.open.reduce((n, x) => n + x.a, 0),
    1400,
    'what is left keeps its own cost, bonus units cost nothing'
  );
  eq([E.flWhole(f), E.flWhole({ ...f, units: 150 })], [true, false], 'the history must explain every unit');
  eq(
    E.lots({ fl: [{ d: '2026-01-10', k: 's', a: -100, u: -10 }] }).sold[0].cost,
    null,
    'units bought before the statement have an unknown cost, not zero'
  );
  eq(
    [
      E.termOf('equity', '2025-01-10', '2026-01-10'),
      E.termOf('equity', '2025-01-10', '2026-01-11'),
      E.termOf('debt', '2023-04-01', '2026-01-01'),
      E.termOf('debt', '2023-03-31', '2026-01-01'),
      E.termOf('', '2020-01-01', '2026-01-01')
    ],
    ['eqS', 'eqL', 'slab', 'ask', 'ask'],
    'exactly 12 months is still short term, and what is not certain is said so'
  );
  eq(
    [
      'Sample Nifty 50 Index Fund',
      'Sample Banking and PSU Debt Fund',
      'Sample Gold Fund',
      'Sample Nifty SDL Bond Index',
      'Something Else'
    ].map(name => E.fundKind({ name })),
    ['equity', 'debt', '', 'debt', ''],
    'the kind of fund is only guessed when the name says it'
  );
  eq(
    E.mergeFl(
      [
        { d: '2026-01-01', a: 1 },
        { d: '2026-02-01', a: 2 }
      ],
      [{ d: '2026-02-01', a: 3 }],
      '2026-02-01',
      '2026-03-01'
    ).map(x => x.a),
    [1, 3],
    'a newer statement replaces the days it covers'
  );
}
console.log('The tax year');
{
  const T = (d, desc, amt, cat, acct = 'a') => ({ d, desc, amt, cat, acct }),
    t = E.taxYear(
      [
        T('2026-03-31', 'SALARY ACME', 1, 'Income'),
        T('2026-04-01', 'SALARY ACME', 90000, 'Income'),
        T('2026-06-30', 'INT PD SAVINGS', 900, 'Income'),
        T('2026-06-30', 'INT ON FD 123', 4000, 'Income'),
        T('2027-03-31', 'INT PD PPF', 7000, 'Income', 'p'),
        T('2026-05-05', 'PPF DEPOSIT', -20000, 'Investments'),
        T('2026-05-05', 'INF/INFT/SELF', 50000, 'Transfers', 'p'),
        T('2026-07-01', 'LIC PREMIUM', -12000, 'Insurance'),
        T('2026-07-02', 'STAR HEALTH INSURANCE', -18000, 'Insurance'),
        T('2026-07-03', 'ADVANCE TAX CBDT', -5000, 'Tax'),
        T('2026-07-04', 'PROPERTY TAX', -3000, 'Tax')
      ],
      [{ type: 'NPS', name: 'NPS', fy: 30000 }],
      [{ id: 'p', sub: 'PPF' }],
      2026,
      '2026-12-27'
    );
  eq(
    t.inc.map(x => [x.k, x.v]),
    [
      ['sal', 90000],
      ['fd', 4000],
      ['int', 900],
      ['ppfint', 7000]
    ],
    'income is split the way a return asks for it, from 1 April to 31 March'
  );
  eq(
    t.ded.map(x => [x.k, x.v, x.typed]),
    [
      ['ppf', 50000, false],
      ['life', 12000, false],
      ['nps', 30000, true],
      ['health', 18000, false]
    ],
    'a PPF deposit is counted once, health insurance is not life insurance'
  );
  eq([t.cap, t.paid.v], [62000, 5000], 'the shared limit and the income tax paid');
}
console.log('Names of payees');
eq(E.mkey('IMPS/609512345678/XX1234/AXB'), 'AXB', 'the X of a masked account number is not a name');
eq(E.mkey('UPI-SWIGGY-XXQZFI'), 'SWIGGY', 'and does not hide the real one');
for (const [d, k] of [
  ['UPI-THIRD WAVE CAFE-thirdwave@ybl', 'THIRD WAVE'],
  ['UPI/SWIGGY/paytm-swiggy@paytm', 'SWIGGY'],
  ['POS 4000XXXXXXXX1234 SWIGGY BANGALORE', 'SWIGGY'],
  ['AMAZON PAY INDIA', 'AMAZON'],
  ['BLUE TOKAI COFFEE MUMBAI', 'BLUE TOKAI'],
  ['UPI-RAVI KUMAR-9000@ybl-RENT', 'RAVI KUMAR'],
  ['NEFT CR-ICIC0000011-ACME TECHNOLOGIES-SALARY', 'ACME TECHNOLOGIES'],
  ['WDL TFR UPI/DR/1234/GREENVIEW RESIDENCY', 'GREENVIEW RESIDENCY']
])
  eq(E.mkey(d), k, 'name of ' + d);
{
  const r = { THIRD: 'Dining' };
  E.moveRules(r, [{ desc: 'THIRD WAVE CAFE' }, { desc: 'THIRD EYE OPTICS' }]);
  eq(r, { 'THIRD WAVE': 'Dining', 'THIRD EYE': 'Dining' }, 'a choice under a cut name goes to every payee it covered');
  const kept = { SHARMA: 'Housing' };
  E.moveRules(kept, [{ desc: 'SHARMA' }, { desc: 'SHARMA SWEETS' }]);
  eq(kept, { SHARMA: 'Housing', 'SHARMA SWEETS': 'Housing' }, 'and stays where the short name is still in use');
}
{
  const r = { 'XX AXB': 'Housing', SWIGGY: 'Dining' };
  E.moveRules(r, [{ desc: 'IMPS XX1234 AXB' }, { desc: 'UPI-SWIGGY' }]);
  eq(r, { SWIGGY: 'Dining', AXB: 'Housing' }, 'a choice made under the old name moves to the new one');
  eq(E.moveRules(r, [{ desc: 'IMPS XX1234 AXB' }]), 0, 'only once');
}
console.log('Lines that are not payments');
eq(
  ['Closing Balance', 'OPENING BALANCE', 'B/F', 'Brought forward', 'Grand Total', 'Total withdrawals', '** Closing Bal'].filter(
    x => !E.NOTPAY.test(x)
  ),
  [],
  'balances and totals are recognised'
);
eq(
  ['TOTAL ENERGIES PUMP', 'FD CLOSING PROCEEDS', 'NEW BALANCE STUDIO', 'UPI-CLOSING SHIFT CAFE'].filter(x => E.NOTPAY.test(x)),
  [],
  'shops and deposits with similar names are kept'
);
console.log('Money inside the family');
{
  const t = (desc, amt, cat) => ({ d: '2026-11-0' + Math.abs(amt), desc, amt, cat, m: 'a', acct: 'x', id: desc + amt });
  const st = {
    tx: [
      t('UPI-TESTA ROY', -5, 'Other'),
      t('UPI-TESTA ROY', 4, E.RECV),
      t('UPI-TESTARAMA STORES', -3, 'Other'),
      t('UPI-TESTA ROY', -2, 'Dining')
    ],
    accts: [{ id: 'x', type: 'bank', name: 'X', member: 'a', bal: 1, balAsOf: '2026-11-20' }],
    hold: [],
    uploads: [],
    members: [{ id: 'a', name: 'Testa Roy' }],
    rules: {}
  };
  const f = E.health(st, '2026-11-20', 'all').find(x => x.k === 'family');
  eq(
    [f.n, f.v, f.keys],
    [2, 9, ['TESTA ROY', 'TESTA ROY+']],
    'payments in a family name that nothing explains are pointed out, others are not'
  );
  st.rules = { 'TESTA ROY': 'Transfers', 'TESTA ROY+': 'Transfers' };
  eq(
    E.health(st, '2026-11-20', 'all').some(x => x.k === 'family'),
    false,
    'and not again once you have answered'
  );
}
process.exit(fails ? 1 : 0);
