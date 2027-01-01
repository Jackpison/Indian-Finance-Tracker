/* Money and dates as text, currencies, members, periods. */
'use strict';

/* ---------- formatting ---------- */
const nfs = {},
  locOf = c => (c === 'INR' ? 'en-IN' : undefined);
/** One minus sign everywhere, and never on a zero. */
const minus = (n, f) => {
  const s = f.format(Math.abs(n));
  return n < 0 && /[1-9]/.test(s) ? '−' + s : s;
};
/** dec: decimals. c: currency, the home currency unless given. */
function money(n, dec = 0, c = S.cur) {
  if (c === 'JPY') dec = 0;
  const k = c + dec;
  const f =
    nfs[k] ||
    (nfs[k] = new Intl.NumberFormat(locOf(c), { style: 'currency', currency: c, minimumFractionDigits: dec, maximumFractionDigits: dec }));
  return minus(n, f);
}
const money2 = (n, c) => money(n, 2, c);
function compact(n, cu = S.cur) {
  const a = Math.abs(n),
    s = n < 0 ? '−' : '';
  if (cu === 'INR') {
    const u = a >= 1e7 ? [a / 1e7, 'Cr'] : a >= 1e5 ? [a / 1e5, 'L'] : a >= 1e3 ? [a / 1e3, 'K'] : [a, ''];
    return s + '₹' + +u[0].toFixed(u[0] < 10 && u[1] ? 1 : 0) + u[1];
  }
  const f =
    nfs['c' + cu] ||
    (nfs['c' + cu] = new Intl.NumberFormat(undefined, { style: 'currency', currency: cu, notation: 'compact', maximumFractionDigits: 1 }));
  return minus(n, f);
}
const sgn = (n, f = money) => (n < 0 ? '−' : '+') + f(Math.abs(n));
const fd = (s, y = true) => dt(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}) });
/** Short month names as dates show them, January first. */
const MONS = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString('en-IN', { month: 'short' }));
/** 1–22 Nov 2026, or 1 Oct – 22 Nov 2026 */
const fspan = (a, b) =>
  a === b ? fd(a) : a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)}–${fd(b)}` : `${fd(a, a.slice(0, 4) !== b.slice(0, 4))} – ${fd(b)}`;
const pc = (a, b) => (b ? Math.round((a / b) * 100) : 0),
  plur = (n, w, ws) => `${n.toLocaleString('en-IN')} ${n === 1 ? w : ws || w + 's'}`;
const today = () => iso(new Date());
const memOf = id => S.members.find(m => m.id === id) || { name: '—', color: '#98A2B3' };
/* Coloured owner tag, shown wherever a row belongs to a family member. */
const ownTag = id => {
  const m = memOf(id);
  return `<span class="tg own" style="--c:${m.color}"><i class="dot" style="--c:${m.color}"></i>${esc(m.name)}</span>`;
};
const acctOf = id => S.accts.find(a => a.id === id) || { name: 'Unknown', type: 'bank' };

/* ---------- currencies: payments and holdings as seen from the home currency ---------- */
const acur = a => (a && a.cur) || S.cur,
  rate = (c, d) => E.rateOn(S.rates, c, S.cur, d || today()),
  toHome = (v, c, d) => {
    const r = rate(c, d);
    return r == null ? 0 : v * r;
  };
const usedCurs = () => [...new Set([S.cur, ...S.accts.map(acur), ...S.hold.map(h => h.cur || S.cur), ...Object.keys(S.rates)])];
const curOpts = () => [...new Set([...usedCurs(), ...E.CURS])];
const noRate = () =>
  [...new Set([...S.accts.filter(a => !a.closed).map(acur), ...S.hold.map(h => h.cur || S.cur)])].filter(c => rate(c) == null);
const memo = fn => {
  let k0 = null,
    v;
  return () => {
    const k = S._rv + '|' + S.tx.length + '|' + S.hold.length + '|' + S.accts.length + '|' + S.cur;
    if (k !== k0) {
      v = fn();
      k0 = k;
    }
    return v;
  };
};
/** Every payment with amt in the home currency. Foreign ones are thin copies that remember the original amount (nat) and currency (cu). */
const HTX = memo(() => {
  const cu = new Map(S.accts.filter(a => a.cur && a.cur !== S.cur).map(a => [a.id, a.cur]));
  if (!cu.size) return S.tx;
  return S.tx.map(t => {
    const c = cu.get(t.acct);
    return c
      ? Object.create(t, { amt: { value: Math.round(toHome(t.amt, c, t.d) * 100) / 100 }, nat: { value: t.amt }, cu: { value: c } })
      : t;
  });
});
const HH = memo(() =>
  S.hold.map(h =>
    h.cur && h.cur !== S.cur
      ? Object.create(h, {
          value: { value: toHome(h.value, h.cur) },
          invested: { value: toHome(h.invested, h.cur) },
          nat: { value: h.value },
          cu: { value: h.cur }
        })
      : h
  )
);
/** A payment's own amount, with the home value beside it when the currencies differ. */
const txAmt = t => `${(t.nat ?? t.amt) > 0 ? '+' : '−'}${money2(Math.abs(t.nat ?? t.amt), t.cu)}`;
const txSub = t =>
  [t.cu ? (rate(t.cu, t.d) == null ? 'no rate yet' : '≈ ' + money(Math.abs(t.amt))) : '', t.fx ? `${money2(t.fx.a, t.fx.c)} abroad` : '']
    .filter(Boolean)
    .join(' · ');

/* ---------- ranges & metrics ---------- */
const bounds = memo(() => {
  let mx = '0000',
    mn = '9999';
  for (const t of S.tx) {
    if (t.d > mx) mx = t.d;
    if (t.d < mn) mn = t.d;
  }
  return S.tx.length ? { mn, mx } : null;
});
/* Accounts whose newest statement is still missing. A period that runs past them is not compared with an earlier one. */
const BEHIND = memo(() => {
  const b = bounds(),
    T = new Map(),
    o = {};
  if (!b) return o;
  for (const t of HTX()) (T.get(t.acct) || T.set(t.acct, []).get(t.acct)).push(t);
  for (const m of ['all', ...S.members.map(x => x.id)])
    o[m] = E.behind(
      S.accts.filter(a => m === 'all' || a.member === m),
      T,
      b.mx
    );
  return o;
});
function getRange() {
  const b = bounds();
  if (!b) return null;
  const r = E.period(S.range, S.off, b.mn, b.mx),
    l = BEHIND()[S.member];
  if (l && l.share > 0.25 && r.end > addDays(l.d, 10) && r.from <= b.mx) {
    r.late = l;
    r.prevOk = false;
  }
  return r;
}
const lateTxt = l =>
  `${listN(
    l.ids.map(i => acctOf(i).name),
    2
  )} ${l.ids.length === 1 ? 'stops' : 'stop'} on ${fd(l.d)}`;
const RANGES = [
    ['m0', 'Month'],
    ['3m', '3 months'],
    ['6m', '6 months'],
    ['12m', '12 months'],
    ['fy', 'Financial year'],
    ['5y', '5 years'],
    ['10y', '10 years'],
    ['all', 'All time']
  ],
  PMAIN = ['m0', '3m', '12m', 'fy', 'all'];
function fyCount() {
  const b = bounds();
  return b ? fyStart(+b.mx.slice(0, 4), +b.mx.slice(5, 7)) - fyStart(+b.mn.slice(0, 4), +b.mn.slice(5, 7)) + 1 : 0;
}
const inMember = t => S.member === 'all' || t.m === S.member;
const base = () => (S.member === 'all' ? HTX() : HTX().filter(inMember));
const within = (a, f, t) => a.filter(x => x.d >= f && x.d <= t);
const sums = E.flows;
/** What the period before is called, in words: the same days when this one is unfinished. */
const prevTxt = rg => (rg.pf ? fspan(rg.pf, rg.pt) : '');
function byCat(a) {
  const o = {};
  for (const t of a) if (!NONSPEND.has(t.cat)) o[t.cat] = (o[t.cat] || 0) - t.amt;
  return Object.entries(o)
    .filter(x => x[1] > 0)
    .sort((a, b) => b[1] - a[1]);
}
function merchants(a) {
  const o = {};
  for (const t of a)
    if (!NONSPEND.has(t.cat) && t.amt < 0) {
      const k = mkey(t.desc);
      const e = o[k] || (o[k] = { k, sum: 0, n: 0, cat: t.cat, last: '' });
      e.sum -= t.amt;
      e.n++;
      if (t.d > e.last) e.last = t.d;
    }
  return Object.values(o).sort((a, b) => b.sum - a.sum);
}
function buckets(rg, a) {
  const to = rg.end,
    from = rg.from > rg.mn ? rg.from : rg.mn,
    ks = monthKeys(from, to),
    out = [];
  if (ks.length > 30) {
    const f0 = fyStart(+from.slice(0, 4), +from.slice(5, 7)),
      f1 = fyStart(+to.slice(0, 4), +to.slice(5, 7));
    for (let fy = f0; fy <= f1; fy++)
      out.push({
        label: `FY${String(fy).slice(2)}`,
        full: fyLabel(fy),
        from: `${fy}-04-01`,
        to: `${fy + 1}-03-31`,
        ...sums(within(a, `${fy}-04-01`, `${fy + 1}-03-31`))
      });
    return out;
  }
  if (ks.length >= 2) {
    const g = {};
    for (const t of a) (g[t.d.slice(0, 7)] || (g[t.d.slice(0, 7)] = [])).push(t);
    ks.forEach((k, i) => {
      const [y, m] = k.split('-').map(Number),
        part = monthEnd(k) > rg.mx;
      out.push({
        label:
          new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short' }) + (m === 1 || i === 0 ? " '" + String(y).slice(2) : ''),
        full: mFull(k) + (part ? ` (up to ${fd(rg.mx, false)})` : ''),
        part,
        from: k + '-01',
        to: monthEnd(k),
        ...sums(g[k] || [])
      });
    });
  } else
    for (let s = from; s <= to; s = addDays(s, 7)) {
      const e = addDays(s, 6) < to ? addDays(s, 6) : to;
      out.push({ label: fd(s, false), full: fspan(s, e), from: s, to: e, ...sums(within(a, s, e)) });
    }
  return out;
}

/** One number with its name, what it means, and an icon. d: text, or its own markup. */
const statCard = (l, v, d, ic, c = 'var(--accent)', cls = '') =>
  `<div class="card stat s3">${ic ? itile(ICON[ic], c) : ''}<span class="sl">${l}</span><span class="sv num ${cls}">${v}</span><span class="ss">${d && d[0] !== '<' ? `<span>${d}</span>` : d || ''}</span></div>`;
/** A share in words: small ones are not nothing. */
const share = (a, b) => (a > 0 && a / b < 0.01 ? 'under 1' : pc(a, b)) + '%';
