/* Constants, the state S and its shape. */
'use strict';

const VERSION = '0.11.2'; /* keep in sync with version.json and package.json: run scripts/bump.sh */
const $ = (s, r = document) => r.querySelector(s);
/* Neutralise spreadsheet formulas (=,+,-,@) and tabs/newlines in copied or exported cells. */
const xcell = v => {
  v = String(v ?? '').replace(/[\t\r\n]+/g, ' ');
  return /^[=+\-@]/.test(v) ? "'" + v : v;
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(11)), x => 'abcdefghijklmnopqrstuvwxyz012345'[x & 31]).join('');
const pad = n => String(n).padStart(2, '0'),
  iso = window.PFCore.iso,
  dt = window.PFCore.dt;
const E = window.PFCore,
  RECV = E.RECV,
  NONSPEND = E.NONSPEND,
  mkey = E.mkey,
  ruleKey = E.ruleKey,
  { addDays, daysBetween, monthKeys, addMonths, monthEnd, fyStart, fyLabel } = E;

/* ---------- categories (the matching rules live in js/engine.js) ---------- */
const CATS = [
  ['Income', '#14A870'],
  ['Housing', '#6C7BFF'],
  ['Groceries', '#2FB67C'],
  ['Dining', '#F2994A'],
  ['Transport', '#19A7CE'],
  ['Shopping', '#E05A9B'],
  ['Subscriptions', '#9B6BFF'],
  ['Utilities', '#7E92A8'],
  ['Health', '#EF5B5B'],
  ['Insurance', '#4C9BE8'],
  ['EMI & Loans', '#B5735A'],
  ['Travel', '#E8B72E'],
  ['Entertainment', '#C46BD6'],
  ['Education', '#5CB85C'],
  ['Tax', '#8C6D5B'],
  ['Fees', '#C2566B'],
  ['Investments', '#2B7DE9'],
  ['Transfers', '#A9B3C2'],
  [RECV, '#3F9C9A'],
  ['Other', '#98A2B3']
];
const CC = Object.fromEntries(CATS);
const ACRO = new Set(
  'PPF NPS EPF EMI SIP LIC ATM UPI HDFC ICICI SBI HPCL BPCL IOCL BESCOM BSES IRCTC FD RD GST TDS NEFT IMPS RTGS NACH ACH PVR BSNL DTH TV KFC BMTC DMRC CRED AXB MF USA UK'.split(
    ' '
  )
);
const NICE = { 'INT PD': 'Interest', 'INT CR': 'Interest', 'SB INT': 'Interest', 'CREDIT INTEREST': 'Interest' };
/** A payee as people write it: “PPF deposit” stays PPF, a code in capitals becomes a word. */
const pretty = k => {
  const u = String(k).toUpperCase();
  return NICE[u] || u.replace(/[A-Z][A-Z']*/g, w => (ACRO.has(w) ? w : w[0] + w.slice(1).toLowerCase()));
};
const categorize = (desc, amt) => E.categorize(desc, amt, S.rules);

/* ---------- holdings ---------- */
const HT = [
  ['Stocks', '#2B7DE9'],
  ['Mutual Funds', '#14A870'],
  ['PPF', '#E8B72E'],
  ['EPF', '#F2994A'],
  ['NPS', '#9B6BFF'],
  ['Sukanya Samriddhi', '#E05A9B'],
  ['LIC / Insurance', '#19A7CE'],
  ['FD / RD', '#7E92A8'],
  ['Gold', '#C9A227'],
  ['Other', '#98A2B3']
];
const HC = Object.fromEntries(HT);
const LIMITS = { PPF: 150000, 'Sukanya Samriddhi': 150000, NPS: 50000 };
const MCOL = ['#3B5BFF', '#E0568F', '#12936A', '#F2994A', '#9B6BFF', '#19A7CE'];

/* ---------- state ----------
   tx     { id, d, desc, amt, acct, m, cat, src?, b?: balance after it, nt?: note, fx?: { c, a } what was charged abroad, xf?: transfer link }
          amt is always in the currency of its account; totals go through HTX(), which converts to the home currency
   accts  { id, name, type, member, bank?, no?, cur?, bal?, balAsOf?, balSrc?, limit?, due?, dueAmt?, dueOn?, closed?, st?: [{ f, t, o, c, v, src }] }
          st is one entry per imported statement: from, to, opening, closing balance and whether every row added up
   rates  see js/engine.js   ·   hist  { month: { member: investments value } }, filled in as time passes   ·   pf  preferences */
const S = {
  tx: [],
  hold: [],
  uploads: [],
  vault: [],
  members: [{ id: 'me', name: 'Me', color: MCOL[0] }],
  accts: [],
  rules: {},
  rates: {},
  hist: {},
  pf: {},
  cur: 'INR',
  order: '',
  member: 'all',
  range: '3m',
  off: 0,
  view: 'overview',
  q: '',
  fcats: [],
  faccts: [],
  fmem: [],
  ftype: 'all',
  ffrom: '',
  fto: '',
  fmin: '',
  fmax: '',
  fsrc: '',
  fp: false,
  xo: null,
  sort: { k: 'd', dir: -1 },
  limit: 50,
  page: 0,
  queue: [],
  imp: null,
  sec: 'general',
  dtab: 'check'
};
