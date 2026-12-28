/* The Recurring page. */
'use strict';

/* ---------- recurring ---------- */
function rec() {
  const r = recurring();
  if (!r.length) return empty('No repeating payments found yet', 'They show up after three or more matching payments at a steady pace.');
  const o = r.filter(x => x.sign < 0),
    i = r.filter(x => x.sign > 0),
    ot = o.reduce((a, x) => a + x.monthly, 0),
    it = i.reduce((a, x) => a + x.monthly, 0),
    subs = o.filter(x => x.cat === 'Subscriptions'),
    up = o.filter(x => x.chg > x.amt * 0.05),
    b = bounds();
  const st = (l, v, d, c = '') =>
    `<div class="card stat s3"><span class="sl">${l}</span><span class="sv num ${c}">${v}</span><span class="ss"><span>${d}</span></span></div>`;
  const list = a =>
    `<div class="scroll"><table class="tbl rtbl"><thead><tr><th>Name</th><th>How often</th><th class="r">Usually</th><th class="r">A year</th><th class="r">Last paid</th><th class="r">Next</th></tr></thead><tbody>${a.map(x => `<tr><td><button class="nmb" data-act="payee" data-v="${esc(x.k)}"><span class="dot" style="--c:${CC[x.cat]}"></span>${esc(pretty(x.k))}</button>${Math.abs(x.chg) > x.amt * 0.05 ? ` <span class="chip ${x.chg > 0 === x.sign < 0 ? 'bad' : 'good'}">${x.chg > 0 ? '▲' : '▼'} ${money(Math.abs(x.chg))}</span>` : ''}</td><td>${x.cad}</td><td class="r num">${money(x.amt)}</td><td class="r num muted">${compact(x.monthly * 12)}</td><td class="r num muted">${fd(x.last, false)}</td><td class="r num">${fd(x.next, false)}${x.next < b.mx ? ' <span class="tg warn">late</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`;
  return `<div class="grid">${st('Fixed every month', money(ot), `${money(ot * 12)} a year`)}${st('Subscriptions', money(subs.reduce((a, x) => a + x.monthly, 0)), plur(subs.length, 'service') + ' a month')}${st('Regular income', money(it), it ? `fixed costs take ${pc(ot, it)}% of it` : 'none found', 'in')}${st(
    'Got more expensive',
    String(up.length),
    up.length
      ? listN(
          up.map(x => pretty(x.k)),
          2
        )
      : 'no change in recent payments'
  )}
   <section class="card s12"><div class="ch"><div><h2 class="h">Bills, EMIs, SIPs and subscriptions</h2><div class="cs">An arrow marks a last payment that differs from the usual amount. “Late” means the expected date passed before your data ends.</div></div></div>${list(o)}</section>
   ${i.length ? `<section class="card s12"><div class="ch"><div><h2 class="h">Regular income</h2></div></div>${list(i)}</section>` : ''}</div>`;
}
let RC = null,
  RCk = '';
function recurring() {
  const k = S.tx.length + '|' + S.member + '|' + S._rv;
  if (RCk !== k) {
    RC = recurring0();
    RCk = k;
  }
  return RC;
}
function recurring0() {
  const g = {};
  for (const t of base()) {
    if (t.cat === 'Transfers' || t.cat === RECV) continue;
    const k = mkey(t.desc) + (t.amt < 0 ? '-' : '+');
    (g[k] || (g[k] = [])).push(t);
  }
  const mx = (bounds() || {}).mx || '';
  const out = [];
  for (const [k, a] of Object.entries(g)) {
    if (a.length < 3) continue;
    a.sort((x, y) => (x.d < y.d ? -1 : 1));
    const am = a.map(t => Math.abs(t.amt)).sort((x, y) => x - y),
      md = am[Math.floor(am.length / 2)];
    if (a.filter(t => Math.abs(Math.abs(t.amt) - md) <= md * 0.25).length < a.length * 0.7) continue;
    const iv = [];
    for (let i = 1; i < a.length; i++) iv.push(daysBetween(a[i - 1].d, a[i].d));
    const si = iv.slice().sort((x, y) => x - y),
      mi = si[Math.floor(si.length / 2)];
    const cad =
      mi <= 9
        ? ['Weekly', 4.35]
        : mi <= 17
          ? ['Every 2 weeks', 2.17]
          : mi <= 35
            ? ['Monthly', 1]
            : mi <= 100
              ? ['Quarterly', 1 / 3]
              : mi >= 330
                ? ['Yearly', 1 / 12]
                : null;
    if (!cad) continue;
    const tol = Math.max(4, mi * 0.15);
    if (iv.filter(x => Math.abs(x - mi) <= tol).length < iv.length * 0.6) continue;
    const last = a[a.length - 1];
    if (daysBetween(last.d, mx) > mi * 1.7) continue;
    out.push({
      k: k.slice(0, -1),
      sign: a[0].amt < 0 ? -1 : 1,
      amt: md,
      cad: cad[0],
      monthly: md * cad[1],
      last: last.d,
      next: mi >= 26 && mi <= 35 ? E.shiftMonths(last.d, 1) : addDays(last.d, mi),
      cat: last.cat,
      n: a.length,
      chg: Math.round((Math.abs(last.amt) - md) * 100) / 100
    });
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}
