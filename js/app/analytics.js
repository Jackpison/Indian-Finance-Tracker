/* The Analytics page. */
'use strict';

/* ---------- analytics ---------- */
const CH = [];
const cc = n => CC[n] || '#98A2B3';
function chart(id, fn) {
  CH.push([id, fn]);
}
function drawCharts() {
  CH.forEach(([id, fn]) => {
    const el = document.getElementById(id);
    if (el) {
      el._W = el.clientWidth;
      try {
        fn(el);
      } catch (e) {
        console.error(e);
        el.innerHTML = '<div class="muted">This chart could not be drawn.</div>';
      }
    }
  });
}
function mono(pts) {
  const n = pts.length;
  if (n < 2) return '';
  const dx = [],
    m = [],
    t = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    m[i] = dx[i] === 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx[i];
  }
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = t[i + 1] = 0;
    } else {
      const a = t[i] / m[i],
        b = t[i + 1] / m[i],
        h = Math.hypot(a, b);
      if (h > 3) {
        const k = 3 / h;
        t[i] = k * a * m[i];
        t[i + 1] = k * b * m[i];
      }
    }
  }
  let d = '';
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3,
      x0 = pts[i][0],
      y0 = pts[i][1],
      x1 = pts[i + 1][0],
      y1 = pts[i + 1][1];
    d += `C${(x0 + h).toFixed(1)},${(y0 + t[i] * h).toFixed(1)} ${(x1 - h).toFixed(1)},${(y1 - t[i + 1] * h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}
const mLabel = (y, m) => new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
const mFull = k => {
  const [y, m] = k.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};
function monthStats(a) {
  const g = {};
  for (const t of a) {
    const k = t.d.slice(0, 7);
    const e = g[k] || (g[k] = { inc: 0, sp: 0, inv: 0, recv: 0, cats: {} });
    if (t.cat === 'Income') e.inc += t.amt;
    else if (t.cat === 'Investments') e.inv -= t.amt;
    else if (t.cat === RECV) e.recv += t.amt;
    else if (t.cat !== 'Transfers') {
      e.sp -= t.amt;
      e.cats[t.cat] = (e.cats[t.cat] || 0) - t.amt;
    }
  }
  return g;
}
let MSc = null,
  MSk = '';
function MS() {
  const k = S.tx.length + '|' + S.member + '|' + S._rv;
  if (MSk !== k) {
    MSc = monthStats(base());
    MSk = k;
  }
  return MSc;
}
function fyTotals(ms) {
  const o = {};
  for (const k in ms) {
    const [y, m] = k.split('-').map(Number),
      fy = fyStart(y, m),
      e = o[fy] || (o[fy] = { inc: 0, sp: 0, inv: 0, months: Array(12).fill(null), cats: {} });
    const i = m >= 4 ? m - 4 : m + 8,
      x = ms[k];
    e.inc += x.inc;
    e.sp += x.sp;
    e.inv += x.inv;
    e.months[i] = x;
    for (const c in x.cats) e.cats[c] = (e.cats[c] || 0) + x.cats[c];
  }
  return o;
}
function fyComplete(fy) {
  const b = bounds();
  return b.mn <= `${fy}-04-05` && b.mx >= `${fy + 1}-03-25`;
}
const seg = (act, opts, cur) =>
  `<div class="segc">${opts.map(([v, l]) => `<button class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}" data-act="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;
/** A card: title, a line that explains it, what stands on the right (a legend or a switch), the content. */
const acard = (cls, title, sub, right, body) =>
  `<section class="card ${cls}"><div class="ch"><div><h2 class="h">${title}</h2>${sub ? `<div class="cs">${sub}</div>` : ''}</div>${right}</div>${body}</section>`;
const ticksX = (keys, W, m) => {
  const N = keys.length,
    band = (W - m.l - m.r) / Math.max(1, N - 1);
  let s = '';
  if (N > 36) {
    keys.forEach((k, i) => {
      if (k.endsWith('-01')) s += `<text x="${m.l + i * band}" y="${0}" text-anchor="middle" class="xt">${k.slice(0, 4)}</text>`;
    });
  } else {
    const step = Math.ceil(N / Math.max(2, Math.floor((W - m.l - m.r) / 66)));
    keys.forEach((k, i) => {
      if (i % step === 0) {
        const [y, mo] = k.split('-').map(Number);
        s += `<text x="${m.l + i * band}" y="0" text-anchor="middle" class="xt">${mLabel(y, mo)}</text>`;
      }
    });
  }
  return s;
};

/* ===== People: income, spending and savings rate per person ===== */
/** The same months, by category: who spends on what, and which share of the family's total each person makes up. */
function peopleCats(rows, keys) {
  const from = keys[0] + '-01',
    cs = {},
    R = rows.map(r => r.m);
  for (const t of HTX())
    if (t.d >= from && !NONSPEND.has(t.cat)) {
      const e = cs[t.cat] || (cs[t.cat] = { t: 0 });
      e.t -= t.amt;
      e[t.m] = (e[t.m] || 0) - t.amt;
    }
  const L = Object.entries(cs)
    .filter(x => x[1].t > 0)
    .sort((a, b) => b[1].t - a[1].t);
  if (!L.length) return '';
  return `<section class="card s12"><div class="ch"><div><h2 class="h">Who spends on what</h2><div class="cs">The same ${keys.length} months. The bar shows how each category splits between you.</div></div></div><div class="scroll"><table class="tbl"><thead><tr><th>Category</th><th class="wbar"></th>${R.map(m => `<th class="r"><span class="dot" style="--c:${m.color}"></span> ${esc(m.name)}</th>`).join('')}<th class="r">Together</th></tr></thead><tbody>${L.map(([c, e]) => `<tr><td><button class="nmb" data-act="cat" data-v="${esc(c)}">${catTile(c, 'xs')}${esc(c)}</button></td><td class="wbar"><span class="split3 sm">${R.map(m => ((e[m.id] || 0) > 0 ? `<i style="width:${(e[m.id] / e.t) * 100}%;background:${m.color}"></i>` : '')).join('')}</span></td>${R.map(m => `<td class="r num">${e[m.id] ? money(e[m.id]) : '<span class="faint">—</span>'}</td>`).join('')}<td class="r num"><b>${money(e.t)}</b></td></tr>`).join('')}</tbody></table></div></section>`;
}
function anaPeople(rg) {
  const to = rg.end,
    keys = monthKeys(iso(new Date(+to.slice(0, 4), +to.slice(5, 7) - 6, 1)), to).slice(-6);
  const rows = S.members
    .map(m => {
      const ms = monthStats(HTX().filter(t => t.m === m.id)),
        sp = keys.map(k => (ms[k] || { sp: 0 }).sp),
        inc = keys.reduce((x, k) => x + (ms[k] || { inc: 0 }).inc, 0),
        tot = sp.reduce((x, y) => x + y, 0);
      return { m, sp, inc, tot, rate: inc > 0 ? ((inc - tot) / inc) * 100 : null };
    })
    .filter(r => r.tot || r.inc);
  if (!rows.length) return empty('No transactions to compare yet.');
  return `<div class="grid"><section class="card s12"><div class="ch"><div><h2 class="h">By person, last ${keys.length} months</h2><div class="cs">Transfers between your own accounts are left out. Savings rate is income minus spending, as a share of income.</div></div></div><div class="scroll"><table class="tbl"><thead><tr><th>Person</th>${keys.map(k => `<th class="r">${mon(k).split(' ')[0]}</th>`).join('')}<th class="r">Spent</th><th class="r">Income</th><th class="r">Savings rate</th></tr></thead><tbody>${rows.map(r => `<tr><td>${ownTag(r.m.id)}</td>${r.sp.map(v => `<td class="r num" title="${money2(v)}">${compact(v)}</td>`).join('')}<td class="r num">${money(r.tot)}</td><td class="r num">${money(r.inc)}</td><td class="r num ${r.rate == null ? 'faint' : r.rate >= 0 ? 'in' : 'out'}">${r.rate == null ? '—' : r.rate.toFixed(0) + '%'}</td></tr>`).join('')}</tbody></table></div></section>${peopleCats(rows, keys)}</div>`;
}
function anaView() {
  const rg = getRange();
  if (!rg) return empty('Nothing to analyse yet', 'Import a statement and your trends appear here.');
  const sub = S.ana || 'trends',
    T = [
      ['trends', 'Trends'],
      ['cats', 'Categories'],
      ['spree', 'Sprees'],
      ['patterns', 'Habits'],
      ['years', 'Years'],
      ['people', 'People'],
      ['tax', 'Tax']
    ].filter(x => x[0] !== 'people' || S.members.length > 1);
  return (
    `<div class="segc tabs2" role="group" aria-label="Analytics">${T.map(([v, l]) => `<button class="${v === sub ? 'on' : ''}" aria-pressed="${v === sub}" data-act="anasub" data-v="${v}">${l}</button>`).join('')}</div>` +
    (
      { trends: anaTrends, cats: anaCats, spree: anaSpree, patterns: anaPatterns, years: anaYears, people: anaPeople, tax: anaTax }[sub] ||
      anaTrends
    )(rg, within(base(), rg.from, rg.end))
  );
}

/* ===== Trends ===== */
function anaTrends(rg) {
  const ms = MS(),
    to = rg.end,
    b = bounds();
  let from = rg.from > rg.mn ? rg.from : rg.mn;
  /* trend charts need some history: show at least 6 months */ {
    const six = addMonths(to.slice(0, 7), -5) + '-01';
    if (from > six) from = six > rg.mn ? six : rg.mn;
  }
  const keys = monthKeys(from, to),
    full = E.fullMonths(keys, b.mn, b.mx),
    F = full.length ? full : keys,
    N = F.length,
    z = { inc: 0, sp: 0, inv: 0, recv: 0, cats: {} },
    g = k => ms[k] || z,
    sum = f => F.reduce((a, k) => a + g(k)[f], 0),
    inc = sum('inc'),
    sp = sum('sp'),
    iv = sum('inv'),
    avgS = sp / N,
    spv = F.map(k => g(k).sp),
    med = E.median(spv),
    rate = inc > 0 ? ((inc - sp) / inc) * 100 : null;
  const nets = F.map(k => g(k).inc - g(k).sp),
    bi = nets.indexOf(Math.max(...nets)),
    wi = spv.indexOf(Math.max(...spv)),
    sd = Math.sqrt(spv.reduce((a, x) => a + (x - avgS) ** 2, 0) / N),
    cv = avgS ? (sd / avgS) * 100 : 0;
  const nw = netWorth(),
    liquid =
      nw.cash +
      HH()
        .filter(inMember)
        .filter(h => ['Stocks', 'Mutual Funds', 'FD / RD', 'Gold'].includes(h.type))
        .reduce((a, h) => a + h.value, 0),
    run = med > 0 ? liquid / med : 0,
    half = Math.floor(N / 2),
    e1 = half >= 2 ? spv.slice(0, half).reduce((a, x) => a + x, 0) / half : 0,
    e2 = half >= 2 ? spv.slice(-half).reduce((a, x) => a + x, 0) / half : 0,
    ch = e1 ? ((e2 - e1) / e1) * 100 : null,
    fc = forecast();
  /* which category moved the average */
  const cs = (ks, c) => ks.reduce((a, k) => a + (g(k).cats[c] || 0), 0) / Math.max(1, ks.length),
    A =
      half >= 2
        ? [...new Set(F.flatMap(k => Object.keys(g(k).cats)))]
            .map(c => [c, cs(F.slice(-half), c) - cs(F.slice(0, half), c)])
            .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        : [];
  chart('ch-stream', el => streamChart(el, keys, ms, S.stream || 'stack'));
  chart('ch-cum', el => cumChart(el, keys, ms));
  chart('ch-rate', el => rateChart(el, keys, ms));
  const say = [
    ch != null && Math.abs(ch) >= 5
      ? `Spending is <b>${ch > 0 ? 'rising' : 'falling'}</b>: the last ${half} months average ${money(e2)}, against ${money(e1)} in the ${half} months at the start (${sgn(ch, x => x.toFixed(0) + '%')}).`
      : ch != null
        ? `Spending is <b>steady</b>, around ${money(med)} a month.`
        : '',
    A[0] && ch != null && Math.abs(ch) >= 5
      ? `<b>${esc(A[0][0])}</b> moved most, ${sgn(A[0][1])} a month${A[1] ? `, then ${esc(A[1][0])} (${sgn(A[1][1])})` : ''}.`
      : '',
    `<b>${mFull(F[wi])}</b> cost most (${money(spv[wi])}) and <b>${mFull(F[bi])}</b> was your best month (${sgn(nets[bi])} kept).`,
    iv > 0 && inc > 0 ? `You invested ${money(iv / N)} a month, ${pc(iv, inc)}% of income.` : ''
  ].filter(Boolean);
  return `<div class="grid">${statCard('A usual month costs', money(med), `middle of ${N} whole month${N > 1 ? 's' : ''}, ${money(avgS)} on average`, 'cShopping', 'var(--out)')}${statCard('You keep', rate == null ? '—' : rate.toFixed(0) + '%', rate == null ? 'no income in this period' : `${money((inc - sp) / N)} a month. ${rate >= 30 ? 'Strong' : rate >= 15 ? 'Healthy' : rate >= 0 ? 'Tight' : 'More goes out than in'}`, 'hPPF', 'var(--in)', rate == null ? '' : rate >= 15 ? 'in' : rate < 0 ? 'out' : '')}${statCard('Month to month', cv < 15 ? 'Very steady' : cv < 30 ? 'Fairly steady' : 'Up and down', `usually within ${money(sd)} of the average`, 'trend', '#9B6BFF')}${statCard('You could live on', run ? (run >= 24 ? (run / 12).toFixed(1) + ' years' : run.toFixed(1) + ' months') : '—', run ? `${compact(liquid)} in the bank and easy to sell, at your usual month` : 'add balances to see this', 'cIncome', 'var(--accent)')}
  <section class="card s12 words"><h2 class="h">What stands out</h2><ul>${say.map(x => `<li>${x}</li>`).join('')}</ul><p class="faint">Averages use whole months only${keys.length > N ? `, so ${mFull(keys[keys.length - 1])} is left out until it is complete` : ''}.</p></section>
  ${acard(
    's12',
    'Spending by category over time',
    `Month by month${monthEnd(to.slice(0, 7)) > b.mx ? '. The last month is not finished yet' : ''}`,
    seg(
      'streammode',
      [
        ['stack', 'Stacked'],
        ['stream', 'Flow'],
        ['pct', 'Share']
      ],
      S.stream || 'stack'
    ),
    '<div id="ch-stream" class="chart"></div><div id="ch-stream-l" class="legend"></div>'
  )}
  ${acard('s6', 'Kept and invested, added up', 'The total since the first month shown', '<span class="legend"><span><i class="in"></i>Kept as cash</span><span><i class="acc"></i>Invested</span></span>', '<div id="ch-cum" class="chart"></div>')}
  ${acard('s6', 'Share of income you keep', 'What is left after spending', '<span class="legend"><span><i class="in"></i>Month</span><span><i class="acc"></i>6-month average</span></span>', '<div id="ch-rate" class="chart"></div>')}
  ${fc ? acard('s12', 'If nothing changes, the next 3 months', 'From your recent months and the same months last year', '', `<div class="outlook">${fc.map(o => `<div class="ol"><span class="sl">${o.label}</span><b class="num ${o.net >= 0 ? 'in' : 'out'}">${sgn(o.net)}</b><small>${compact(o.inc)} in · ${compact(o.sp)} out</small></div>`).join('')}</div>`) : ''}</div>`;
}

/* ===== Sprees: short bursts far above normal, and what sits above your usual month ===== */
function anaSpree(rg, cur) {
  const all = base(),
    b = bounds(),
    L = E.sprees(all, rg.from, rg.end),
    over = L.reduce((a, x) => a + x.over, 0),
    mo = rg.end.slice(0, 7),
    V = E.versusUsual(all, mo, b.mn, b.mx),
    free = cur.filter(t => t.amt < 0 && !NONSPEND.has(t.cat) && !E.FIXED.has(t.cat)),
    fs = free.reduce((a, t) => a - t.amt, 0),
    we = free.filter(t => [0, 6].includes(dt(t.d).getDay())).reduce((a, t) => a - t.amt, 0),
    wp = fs ? (we / fs) * 100 : 0;
  const who = {},
    cats = {};
  for (const s of L) {
    s.who.forEach(([k, v]) => (who[k] = (who[k] || 0) + v));
    s.cats.forEach(([k, v]) => (cats[k] = (cats[k] || 0) + v));
  }
  const tw = Object.entries(who).sort((a, b) => b[1] - a[1]),
    tc = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  const small = free.filter(t => -t.amt <= (S.cur === 'INR' ? 500 : 10)),
    sv = small.reduce((a, t) => a - t.amt, 0),
    days = Math.max(1, daysBetween(rg.from > rg.mn ? rg.from : rg.mn, rg.end) + 1);
  /* payees you go back to more than before */
  const cnt = a => {
      const o = {};
      for (const t of a)
        if (t.amt < 0 && !NONSPEND.has(t.cat) && !E.FIXED.has(t.cat)) {
          const k = mkey(t.desc),
            e = o[k] || (o[k] = { n: 0, v: 0, cat: t.cat });
          e.n++;
          e.v -= t.amt;
        }
      return o;
    },
    c1 = cnt(cur),
    c0 = rg.prevOk ? cnt(within(all, rg.pf, rg.pt)) : null,
    hab = Object.entries(c1)
      .map(([k, e]) => ({ k, ...e, p: c0 && c0[k] ? c0[k].n : 0, pv: c0 && c0[k] ? c0[k].v : 0 }))
      .filter(x => x.n >= 3)
      .sort((a, b) => (c0 ? b.v - b.pv - (a.v - a.pv) : b.v - a.v));
  const vr = V
      ? V.rows
          .filter(
            r => r.now > r.usual * (E.FIXED.has(r.c) || r.c === 'Subscriptions' ? 1.02 : V.share)
          ) /* a bill is paid at once, so it has no pace */
          .slice(0, 10)
      : [],
    vmx = Math.max(1, ...vr.map(r => Math.max(r.now, r.hi)));
  return `<div class="grid">${statCard('Spending sprees', String(L.length), L.length ? `${money(over)} above your normal days` : 'none in this period', 'flame', 'var(--warn)')}${statCard('Spending by choice', money(fs), `${money(fs / days)} a day, leaving out rent, loans, tax and bills`, 'cShopping', 'var(--out)')}${statCard('On weekends', wp.toFixed(0) + '%', wp > 38 ? 'more than the 29% two days would take' : wp < 22 ? 'less than the 29% two days would take' : 'about what two days out of seven would take', 'cal', '#19A7CE')}${statCard('Small payments', money(sv), `${plur(small.length, 'payment')} of ${money(S.cur === 'INR' ? 500 : 10)} or less`, 'coin', '#E8B72E')}
  <section class="card s12"><div class="ch"><div><h2 class="h">Your sprees</h2><div class="cs">Days when you spent at least 2.5 times your normal, bills left out. Click one to see its payments.</div></div></div>${
    L.length
      ? `<div class="sprl">${L.slice(0, 12)
          .map(
            s =>
              `<button class="spr" data-act="dates" data-from="${s.from}" data-to="${s.to}"><span class="spd"><b>${fspan(s.from, s.to)}</b><small>${plur(s.days, 'day')} · ${plur(s.n, 'payment')}</small></span><span class="spb"><span class="spx"><i style="width:${Math.min(100, (s.usual / s.total) * 100)}%"></i><u style="width:${Math.max(0, 100 - (s.usual / s.total) * 100)}%"></u></span><small>${s.cats
                .slice(0, 3)
                .map(([c, v]) => `<span><i class="dot" style="--c:${CC[c]}"></i>${esc(c)} ${compact(v)}</span>`)
                .join(
                  ''
                )}<span class="faint">most at ${esc(pretty(s.who[0][0]))}</span></small></span><span class="spv"><b class="num">${money(s.total)}</b><small>${s.x >= 10 ? 'over 10' : s.x.toFixed(1)}× your normal ${compact(s.usual)}</small></span></button>`
          )
          .join(
            ''
          )}</div>${tw.length ? `<p class="spnote2">Across all of them most went to <b>${esc(tc[0][0])}</b> (${money(tc[0][1])})${tw[0] ? `, and the payee you spent most with was <b>${esc(pretty(tw[0][0]))}</b> (${money(tw[0][1])})` : ''}.</p>` : ''}`
      : '<p class="muted">No day stands far above the others. Pick a longer period to look further back.</p>'
  }</section>
  ${V ? `<section class="card s6"><div class="ch"><div><h2 class="h">Above your usual ${V.partial ? 'pace' : 'month'}</h2><div class="cs">${mFull(V.month)}${V.partial ? ` up to ${fd(b.mx, false)}` : ''} against the middle of the ${V.n} months before. The band is your normal range.</div></div></div><div class="rows">${vr.map(r => `<button class="crow" data-act="catm" data-v="${esc(r.c)}" data-m="${V.month}">${catTile(r.c)}<span class="nm">${esc(r.c)}</span><span class="num">${money(r.now)}</span><span class="cbar band" style="--c:${CC[r.c]}"><s style="left:${(Math.max(0, r.lo) / vmx) * 100}%;width:${((r.hi - Math.max(0, r.lo)) / vmx) * 100}%"></s><i style="width:${(r.now / vmx) * 100}%"></i><u style="left:${(r.usual / vmx) * 100}%"></u></span><small>${r.usual ? `usually ${money(r.usual)} for the whole month` : 'you do not usually spend on this'}${V.partial && r.usual ? (r.now > r.usual ? ` · already ${compact(r.now - r.usual)} over` : ' · ahead of pace') : r.usual ? ` · ${compact(r.now - r.usual)} over` : ''}</small></button>`).join('') || '<p class="muted">Nothing is above your usual. Well done.</p>'}</div></section>` : ''}
  <section class="card ${V ? 's6' : 's12'}"><div class="ch"><div><h2 class="h">${c0 ? 'Places you go more' : 'Places you go often'}</h2><div class="cs">${c0 ? `Payments and money compared with ${prevTxt(rg)}` : 'Three or more payments in this period'}</div></div></div><div class="rows">${
    hab
      .slice(0, V ? Math.max(4, Math.min(8, vr.length + 1)) : 8)
      .map(
        h =>
          `<button class="lr lb" data-act="payee" data-v="${esc(h.k)}">${catTile(h.cat)}<span class="lm"><b class="ln">${esc(pretty(h.k))}</b><span class="lsub">${plur(h.n, 'time')}${c0 ? ` · before: ${h.p || 'none'}` : ''} · ${money(h.v / h.n)} each time</span></span><span class="num">${money(h.v)}${c0 ? `<small class="${h.v > h.pv ? 'out' : 'in'}">${sgn(h.v - h.pv, compact)}</small>` : ''}</span></button>`
      )
      .join('') || '<p class="muted">No payee with three or more payments.</p>'
  }</div></section></div>`;
}
function forecast() {
  const ms = MS(),
    b = bounds();
  let keys = Object.keys(ms).sort();
  if (keys.length < 4) return null;
  if (monthEnd(keys[keys.length - 1]) > addDays(b.mx, 2)) keys.pop();
  if (keys.length < 4) return null;
  const get = (k, f) => (ms[k] ? ms[k][f] : 0),
    avg = (a, f) => (a.length ? a.reduce((x, k) => x + get(k, f), 0) / a.length : 0),
    l3 = keys.slice(-3),
    p3 = keys.slice(-6, -3),
    out = [];
  let [y, m] = keys[keys.length - 1].split('-').map(Number);
  for (let i = 1; i <= 3; i++) {
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    const o = { label: mLabel(y, m) },
      prev = `${y - 1}-${pad(m)}`;
    for (const f of ['inc', 'sp']) {
      const bs = 0.6 * avg(l3, f) + 0.4 * (p3.length ? avg(p3, f) : avg(l3, f));
      o[f] = ms[prev] ? 0.7 * bs + 0.3 * get(prev, f) : bs;
    }
    o.net = o.inc - o.sp;
    out.push(o);
  }
  return out;
}
function streamChart(el, keys, ms, mode) {
  const W = Math.max(320, el.clientWidth),
    H = 370,
    m = { l: mode === 'stream' ? 14 : 54, r: 14, t: 14, b: 30 },
    N = keys.length;
  if (N < 2) {
    el.innerHTML = '<div class="muted" style="padding:30px 0">Pick a range of at least two months to see the flow.</div>';
    return;
  }
  const tot = {};
  keys.forEach(k => {
    const e = ms[k];
    if (e) for (const c in e.cats) tot[c] = (tot[c] || 0) + Math.max(0, e.cats[c]);
  });
  const all = Object.entries(tot)
      .filter(x => x[1] > 0)
      .sort((a, b) => b[1] - a[1])
      .map(x => x[0]),
    top = all.slice(0, 8),
    rest = all.slice(8),
    names = [...top];
  if (rest.length) names.push('Smaller ones');
  let vals = names.map(n =>
    keys.map(k => {
      const e = ms[k];
      if (!e) return 0;
      return n === 'Smaller ones' ? rest.reduce((a, c) => a + Math.max(0, e.cats[c] || 0), 0) : Math.max(0, e.cats[n] || 0);
    })
  );
  const sumAt = i => vals.reduce((a, v) => a + v[i], 0),
    totals = keys.map((_, i) => sumAt(i));
  if (mode === 'pct') vals = vals.map(v => v.map((x, i) => (totals[i] ? (x / totals[i]) * 100 : 0)));
  const baseL = keys.map((_, i) => (mode === 'stream' ? -sumAt(i) / 2 : 0)),
    lo = [],
    up = [];
  let cum = baseL.slice();
  vals.forEach(v => {
    lo.push(cum.slice());
    cum = cum.map((c, i) => c + v[i]);
    up.push(cum.slice());
  });
  const maxTop = Math.max(...cum, 1),
    minBase = Math.min(...baseL, 0);
  let ymin,
    ymax,
    ax = { ticks: [0, 25, 50, 75, 100] };
  if (mode === 'pct') {
    ymin = 0;
    ymax = 100;
  } else if (mode === 'stream') {
    ymax = maxTop * 1.06;
    ymin = minBase * 1.06;
  } else {
    ymin = 0;
    ax = axis(0, maxTop);
    ymax = ax.max;
  }
  const x = i => m.l + (i * (W - m.l - m.r)) / (N - 1),
    y = v => m.t + (H - m.t - m.b) * (1 - (v - ymin) / (ymax - ymin)),
    id = 'sg' + uid();
  let s = `<svg class="reveal" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Spending by category over time"><defs>${names
    .map((n, j) => {
      const c = n === 'Smaller ones' ? '#98A2B3' : cc(n);
      return `<linearGradient id="${id}${j}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".88"/><stop offset="1" stop-color="${c}" stop-opacity=".78"/></linearGradient>`;
    })
    .join('')}</defs>`;
  if (mode !== 'stream') {
    s += gridY(ax.ticks, y, m.l, W - m.r, v => (mode === 'pct' ? v + '%' : compact(v)));
  }
  for (let j = names.length - 1; j >= 0; j--) {
    const U = keys.map((_, i) => [x(i), y(up[j][i])]),
      L = keys.map((_, i) => [x(i), y(lo[j][i])]);
    s += `<path d="M${U[0][0]},${U[0][1]}${mono(U)}L${L[N - 1][0]},${L[N - 1][1]}${mono(L.slice().reverse())}Z" fill="url(#${id}${j})" stroke="var(--surface)" stroke-width=".8" stroke-linejoin="round"/>`;
  }
  s += `<g transform="translate(0,${H - 9})">${ticksX(keys, W, m)}</g><line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}"/>`;
  const band = (W - m.l - m.r) / (N - 1);
  keys.forEach((k, i) => {
    const rows = names
      .map((n, j) => [n, vals[j][i], j])
      .filter(r => r[1] > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7);
    const tip =
      `<b>${mFull(k)}</b><br>` +
      rows
        .map(
          r =>
            `<span style="color:${r[0] === 'Smaller ones' ? '#98A2B3' : cc(r[0])}">●</span> ${esc(r[0])} ${mode === 'pct' ? r[1].toFixed(0) + '%' : compact(r[1])}`
        )
        .join('<br>') +
      `<br><b>Total ${money(totals[i])}</b>`;
    s += `<rect class="hit" data-x="${x(i)}" x="${x(i) - band / 2}" y="${m.t}" width="${band}" height="${H - m.t - m.b}" fill="transparent" data-tip="${esc(tip)}"/>`;
  });
  el.innerHTML = s + '</svg>';
  const lg = document.getElementById('ch-stream-l');
  if (lg)
    lg.innerHTML = names.map(n => `<span><i style="background:${n === 'Smaller ones' ? '#98A2B3' : cc(n)}"></i>${esc(n)}</span>`).join('');
}
function cumChart(el, keys, ms) {
  const W = Math.max(300, el.clientWidth),
    H = 280,
    m = { l: 54, r: 12, t: 12, b: 30 },
    N = keys.length;
  if (N < 2) {
    el.innerHTML = '<div class="muted" style="padding:30px 0">Needs two or more months.</div>';
    return;
  }
  let a = 0,
    b = 0;
  const A = [],
    B = [];
  keys.forEach(k => {
    const e = ms[k] || { inc: 0, sp: 0, inv: 0 };
    a += e.inc - e.sp - e.inv;
    b += e.inv;
    A.push(a);
    B.push(b);
  });
  const hi = Math.max(...A, ...B, 1),
    lo = Math.min(0, ...A, ...B),
    ax = axis(lo, hi),
    ymax = ax.max,
    ymin = ax.min,
    x = i => m.l + (i * (W - m.l - m.r)) / (N - 1),
    y = v => m.t + (H - m.t - m.b) * (1 - (v - ymin) / (ymax - ymin)),
    id = 'cg' + uid();
  let s = `<svg class="reveal" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--in)" stop-opacity=".3"/><stop offset="1" stop-color="var(--in)" stop-opacity="0"/></linearGradient></defs>`;
  s += gridY(ax.ticks, y, m.l, W - m.r);
  const PA = A.map((v, i) => [x(i), y(v)]),
    PB = B.map((v, i) => [x(i), y(v)]);
  s += `<path d="M${PA[0][0]},${y(0)}L${PA[0][0]},${PA[0][1]}${mono(PA)}L${PA[N - 1][0]},${y(0)}Z" fill="url(#${id})"/><path d="M${PA[0][0]},${PA[0][1]}${mono(PA)}" fill="none" stroke="var(--in)" stroke-width="2.4" stroke-linecap="round"/><path d="M${PB[0][0]},${PB[0][1]}${mono(PB)}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/>`;
  s += `<g transform="translate(0,${H - 9})">${ticksX(keys, W, m)}</g><line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}"/>`;
  const band = (W - m.l - m.r) / (N - 1);
  keys.forEach((k, i) => {
    s += `<rect class="hit" data-x="${x(i)}" x="${x(i) - band / 2}" y="${m.t}" width="${band}" height="${H - m.t - m.b}" fill="transparent" data-tip="${esc(`<b>${mFull(k)}</b><br>Kept as cash to date ${money(A[i])}<br>Invested to date ${money(B[i])}`)}"/>`;
  });
  el.innerHTML = s + '</svg>';
}
function rateChart(el, keys, ms) {
  const W = Math.max(300, el.clientWidth),
    H = 280,
    m = { l: 44, r: 12, t: 12, b: 30 },
    N = keys.length;
  if (N < 2) {
    el.innerHTML = '<div class="muted" style="padding:30px 0">Needs two or more months.</div>';
    return;
  }
  const R = keys.map(k => {
      const e = ms[k];
      return e && e.inc > 0
        ? clamp(((e.inc - e.sp) / e.inc) * 100) * 1 - (((e.inc - e.sp) / e.inc) * 100 < 0 ? clamp((-(e.inc - e.sp) / e.inc) * 100) * 2 : 0)
        : null;
    }),
    MA = R.map((_, i) => {
      const w = R.slice(Math.max(0, i - 5), i + 1).filter(v => v != null);
      return w.length ? w.reduce((a, v) => a + v, 0) / w.length : null;
    });
  const low = R.some(v => v < 0) ? -100 : 0,
    x = i => m.l + ((i + 0.5) * (W - m.l - m.r)) / N,
    y = v => m.t + (H - m.t - m.b) * (1 - (v - low) / (100 - low)),
    band = (W - m.l - m.r) / N,
    bw = Math.max(2, Math.min(22, band * 0.62));
  let s = `<svg class="reveal" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  s += gridY(low ? [-100, -50, 0, 50, 100] : [0, 25, 50, 75, 100], y, m.l, W - m.r, v => v + '%');
  R.forEach((v, i) => {
    if (v == null) return;
    const h = Math.max(1.5, Math.abs(y(v) - y(0)));
    s += `<rect class="${v >= 0 ? 'b-in' : 'b-out'}" x="${x(i) - bw / 2}" y="${v >= 0 ? y(v) : y(0)}" width="${bw}" height="${h}" rx="3" style="animation-delay:${i * 8}ms"/>`;
  });
  const pts = MA.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
  if (pts.length > 1)
    s += `<path d="M${pts[0][0]},${pts[0][1]}${mono(pts)}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/>`;
  const keys2 = keys.map(k => k);
  s += `<g transform="translate(0,${H - 9})">${ticksX(keys2, W, { l: m.l + band / 2, r: m.r + band / 2 })}</g><line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}"/>`;
  keys.forEach((k, i) => {
    const e = ms[k] || { inc: 0, sp: 0 };
    const r = e.inc > 0 ? ((e.inc - e.sp) / e.inc) * 100 : null;
    s += `<rect class="hit" data-x="${x(i)}" x="${x(i) - band / 2}" y="${m.t}" width="${band}" height="${H - m.t - m.b}" fill="transparent" data-tip="${esc(`<b>${mFull(k)}</b><br>${r == null ? 'No income' : 'Savings rate ' + r.toFixed(0) + '%'}<br>Income ${money(e.inc)}<br>Spent ${money(e.sp)}`)}"/>`;
  });
  el.innerHTML = s + '</svg>';
}

/* ===== Categories ===== */
function anaCats(rg, cur) {
  if (!cur.length) return empty('Nothing in this period', 'Pick another period above.');
  chart('ch-sank', el => sankey(el, cur));
  chart('ch-tree', el => treemap(el, cur));
  const prv = rg.prevOk ? within(base(), rg.pf, rg.pt) : [],
    pm = Object.fromEntries(byCat(prv)),
    cm = Object.fromEntries(byCat(cur));
  const mv = [...new Set([...Object.keys(cm), ...Object.keys(pm)])]
      .map(n => ({ n, d: (cm[n] || 0) - (pm[n] || 0), c: cm[n] || 0, p: pm[n] || 0 }))
      .filter(x => Math.abs(x.d) >= 1)
      .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
      .slice(0, 8),
    mx = Math.max(...mv.map(x => Math.abs(x.d)), 1);
  const ft = fyTotals(MS()),
    fys = Object.keys(ft)
      .map(Number)
      .sort((a, b) => a - b),
    done = fys.filter(fyComplete),
    latest = fys[fys.length - 1];
  const cats = [...new Set(fys.flatMap(f => Object.keys(ft[f].cats)))]
    .filter(c => !NONSPEND.has(c))
    .sort((a, b) => (ft[latest].cats[b] || 0) - (ft[latest].cats[a] || 0));
  /* the trend is month by month: two or three yearly points say little */
  const mk = lastMonths(24),
    M = MS(),
    vsY = fys.length > 1 && fyComplete(latest),
    vsG = done.length >= 2,
    allL = cats.reduce((a, c) => a + Math.max(0, ft[latest].cats[c] || 0), 0);
  const rows = cats
    .map(c => {
      const at = f => Math.max(0, ft[f].cats[c] || 0),
        a = vsG ? at(done[0]) : 0,
        z = vsG ? at(done[done.length - 1]) : 0,
        cg = a > 0 && z > 0 ? (Math.pow(z / a, 1 / (done.length - 1)) - 1) * 100 : null,
        prev = vsY && at(fys[fys.length - 2]);
      return `<tr><td><button class="nmb" data-act="cat" data-v="${esc(c)}">${catTile(c, 'xs')}${esc(c)}</button></td><td class="wide">${spark(
        mk.map(k => Math.max(0, (M[k] && M[k].cats[c]) || 0)),
        cc(c)
      )}</td><td class="r num">${money(at(latest))}</td><td class="r num muted wide">${at(latest) ? share(at(latest), allL) : '—'}</td>${vsY ? `<td class="r num">${prev ? dChip(at(latest), prev, true) : '—'}</td>` : ''}${vsG ? `<td class="r num ${cg == null ? 'faint' : cg > 8 ? 'out' : cg < 0 ? 'in' : ''}">${cg == null ? '—' : (cg >= 0 ? '+' : '') + cg.toFixed(1) + '%'}</td>` : ''}</tr>`;
    })
    .join('');
  return `<div class="grid">${acard('s12', 'From income to where it went', 'Point at a band for the exact amount', '', '<div id="ch-sank" class="chart"></div>')}
  ${acard('s7', 'Who you paid', 'Bigger tile, more money. Click one to see its payments', '', '<div id="ch-tree" class="chart tree"></div>')}
  ${acard('s5', 'What changed', rg.prevOk ? `Against ${prevTxt(rg)}` : '', '', `<div class="rows">${!rg.prevOk ? '<div class="muted">' + (rg.late ? lateTxt(rg.late) + '. Import the latest statements to compare.' : 'There is no complete earlier period to compare with. Pick a shorter one.') + '</div>' : mv.map(x => `<button class="crow" data-act="cat" data-v="${esc(x.n)}">${catTile(x.n)}<span class="nm">${esc(x.n)}</span><span class="num ${x.d > 0 ? 'out' : 'in'}">${sgn(x.d, compact)}</span><span class="cbar" style="--c:${x.d > 0 ? 'var(--out)' : 'var(--in)'}"><i style="width:${(Math.abs(x.d) / mx) * 100}%"></i></span><small>${compact(x.p)} before, ${compact(x.c)} now</small></button>`).join('') || '<div class="muted">Not enough data.</div>'}</div>`)}
  ${acard('s12', vsG ? 'Category growth by financial year' : 'Every category this financial year', !vsG ? 'A yearly growth rate shows after two full financial years' : `Growth is the yearly rate across ${done.length} full years`, '', `<div class="scroll"><table class="tbl"><thead><tr><th>Category</th><th class="wide">${mk.length > 1 ? `Last ${mk.length} months` : ''}</th><th class="r">${fyLabel(latest)} ${fyGap(latest)}</th><th class="r wide">Share</th>${vsY ? '<th class="r">vs last year</th>' : ''}${vsG ? '<th class="r">Growth a year</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>`)}</div>`;
}
function sankey(el, cur) {
  const c = sums(cur),
    spend = Object.entries(Object.fromEntries(byCat(cur))).sort((a, b) => b[1] - a[1]),
    inv = -cur.filter(t => t.cat === 'Investments').reduce((a, t) => a + t.amt, 0);
  const W0 = Math.max(340, el.clientWidth),
    R = spend.slice(0, 8).map(([n, v]) => ({ n, v, c: cc(n) })),
    rest = spend.slice(8).reduce((a, x) => a + x[1], 0);
  if (rest > 0) R.push({ n: W0 < 560 ? 'The rest' : 'Smaller ones', v: rest, c: '#98A2B3' });
  if (inv > 0) R.push({ n: 'Investments', v: inv, c: CC.Investments });
  const saved = c.inc - c.sp - Math.max(0, inv);
  if (saved > 0) R.push({ n: 'Left over', v: saved, c: '#14A870' });
  if (c.recv > 0 && c.inc < c.sp + Math.max(0, inv)) R._r = Math.min(c.recv, c.sp + Math.max(0, inv) - c.inc);
  const total = R.reduce((a, x) => a + x.v, 0);
  if (!total) {
    el.innerHTML = '<div class="muted" style="padding:30px 0">No spending in this period.</div>';
    return;
  }
  const L = [];
  if (c.inc > 0) L.push({ n: 'Income', v: Math.min(c.inc, total), c: 'var(--accent)' });
  const def = total - L.reduce((a, x) => a + x.v, 0);
  if (R._r) L.push({ n: 'Received', v: R._r, c: CC[RECV] });
  if (def - (R._r || 0) > 0.5) L.push({ n: 'From savings', v: def - (R._r || 0), c: '#E8B72E' });
  const W = W0,
    narrow = W < 560,
    ml = narrow ? 64 : 120,
    mr = narrow ? 128 : 200,
    nw = 14,
    pad = 10,
    gap = 8,
    H = Math.max(300, R.length * 38 + pad * 2),
    scale = (H - pad * 2 - gap * (R.length - 1)) / total,
    xl = ml,
    xr = W - mr,
    xm = (xl + xr) / 2;
  let ry = pad;
  const rpos = R.map(r => {
    const o = { ...r, y: ry, h: r.v * scale };
    ry += o.h + gap;
    return o;
  });
  const lh = L.reduce((a, x) => a + x.v * scale, 0) + gap * (L.length - 1);
  let ly = pad + (ry - gap - pad - lh) / 2;
  const lpos = L.map(l => {
    const o = { ...l, y: ly, h: l.v * scale, cur: ly };
    ly += o.h + gap;
    return o;
  });
  const id = 'sk' + uid();
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Income flow to spending categories"><defs>`;
  rpos.forEach((r, i) => {
    lpos.forEach((l, j) => {
      s += `<linearGradient id="${id}${i}_${j}" x1="0" x2="1"><stop offset="0" style="stop-color:${l.c}"/><stop offset="1" stop-color="${r.c}"/></linearGradient>`;
    });
  });
  s += '</defs>';
  let band = '',
    li = 0;
  rpos.forEach((r, i) => {
    let remain = r.v,
      ry0 = r.y;
    while (remain > 1e-6 && li < lpos.length) {
      const l = lpos[li],
        avail = l.y + l.h - l.cur,
        take = Math.min(remain * scale, avail),
        h = take;
      const y0 = l.cur,
        y1 = ry0;
      band += `<path class="band" style="animation-delay:${i * 70}ms" fill="url(#${id}${i}_${li})" d="M${xl + nw},${y0}C${xm},${y0} ${xm},${y1} ${xr},${y1}L${xr},${y1 + h}C${xm},${y1 + h} ${xm},${y0 + h} ${xl + nw},${y0 + h}Z" data-tip="${esc(`<b>${l.n} → ${r.n}</b><br>${money(take / scale)}<br>${pc(take / scale, total)}% of the flow`)}"/>`;
      l.cur += take;
      ry0 += take;
      remain -= take / scale;
      if (l.cur >= l.y + l.h - 1e-6) li++;
    }
  });
  s += band;
  lpos.forEach(l => {
    s += `<rect x="${xl}" y="${l.y}" width="${nw}" height="${l.h}" rx="4" style="fill:${l.c}"/><text x="${xl - 8}" y="${l.y + l.h / 2 - 2}" text-anchor="end" style="fill:var(--fg);font-weight:600;font-size:12.5px">${l.n}</text><text x="${xl - 8}" y="${l.y + l.h / 2 + 13}" text-anchor="end">${compact(l.v)}</text>`;
  });
  let lt = -99;
  rpos.forEach(r => {
    const ty = Math.max(lt + 15, r.y + Math.max(2, r.h) / 2 + (r.h > 26 ? -2 : 4));
    lt = ty + (r.h > 26 ? 14 : 0);
    s += `<rect x="${xr}" y="${r.y}" width="${nw}" height="${Math.max(2, r.h)}" rx="4" fill="${r.c}"/><text x="${xr + nw + 8}" y="${ty}" style="fill:var(--fg);font-weight:600;font-size:12.5px">${esc(r.n)}${r.h > 26 ? '' : `<tspan dx="6" style="fill:var(--muted);font-weight:400;font-size:11.5px">${compact(r.v)}</tspan>`}</text>${r.h > 26 ? `<text x="${xr + nw + 8}" y="${ty + 15}">${compact(r.v)} · ${pc(r.v, total)}%</text>` : ''}`;
  });
  el.innerHTML = s + '</svg>';
}
function squarify(items, x, y, w, h) {
  const total = items.reduce((a, i) => a + i.v, 0),
    k = (w * h) / total;
  let rest = items.map(i => ({ ...i, a: i.v * k })),
    X = x,
    Y = y,
    W = w,
    H = h;
  const out = [];
  const worst = (row, side) => {
    const s = row.reduce((a, r) => a + r.a, 0),
      mx = Math.max(...row.map(r => r.a)),
      mn = Math.min(...row.map(r => r.a));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  while (rest.length) {
    const side = Math.min(W, H);
    let row = [rest[0]],
      i = 1;
    while (i < rest.length && worst(row.concat(rest[i]), side) <= worst(row, side)) {
      row.push(rest[i]);
      i++;
    }
    const s = row.reduce((a, r) => a + r.a, 0);
    if (W >= H) {
      const cw = s / H;
      let yy = Y;
      for (const r of row) {
        const rh = r.a / cw;
        out.push({ ...r, x: X, y: yy, w: cw, h: rh });
        yy += rh;
      }
      X += cw;
      W -= cw;
    } else {
      const ch = s / W;
      let xx = X;
      for (const r of row) {
        const rw = r.a / ch;
        out.push({ ...r, x: xx, y: Y, w: rw, h: ch });
        xx += rw;
      }
      Y += ch;
      H -= ch;
    }
    rest = rest.slice(row.length);
  }
  return out;
}
function treemap(el, cur) {
  const ms = merchants(cur);
  if (!ms.length) {
    el.innerHTML = '<div class="muted" style="padding:30px 0">No spending in this period.</div>';
    return;
  }
  const W = el.clientWidth,
    H = el.clientHeight || 380,
    tot = ms.reduce((a, m) => a + m.sum, 0),
    fits = t => t.w > (W < 400 ? 56 : W < 560 ? 66 : 78) && t.h > 36;
  /* as many payees as can carry their name; the small ones share the last tile */
  const lay = n => {
    const rest = ms.slice(n),
      L = ms.slice(0, n).map(m => ({ v: m.sum, k: m.k, cat: m.cat, n: m.n }));
    if (rest.length) L.push({ v: rest.reduce((a, m) => a + m.sum, 0), more: rest.length, n: rest.reduce((a, m) => a + m.n, 0) });
    return squarify(L, 0, 0, W, H);
  };
  let tiles;
  for (let n = Math.min(36, ms.length); n > 2 && !(tiles && tiles.every(fits)); n--) tiles = lay(n);
  if (!tiles || !tiles.every(fits)) tiles = lay(Math.min(12, ms.length));
  const nameOf = t => (t.more ? `${t.more} more` : pretty(t.k));
  el.style.position = 'relative';
  el.innerHTML = tiles
    .map(
      (t, i) =>
        `<${t.more ? 'div' : 'button'} class="tm${fits(t) ? '' : ' mini'}" ${t.more ? '' : `data-act="payee" data-v="${esc(t.k)}"`} ${fits(t) || t.more ? '' : `aria-label="${esc(nameOf(t))} ${money(t.v)}"`} style="left:${t.x + 2}px;top:${t.y + 2}px;width:${Math.max(0, t.w - 4)}px;height:${Math.max(0, t.h - 4)}px;--c:${t.more ? '#98A2B3' : cc(t.cat)};animation-delay:${i * 22}ms" data-tip="${esc(`<b>${t.more ? plur(t.more, 'smaller payee') : nameOf(t)}</b><br>${t.more ? '' : esc(t.cat) + '<br>'}${money(t.v)} · ${plur(t.n, 'payment')}<br>${share(t.v, tot)} of this view`)}">${fits(t) ? `<b>${esc(nameOf(t))}</b>${t.h > 58 ? `<span class="num">${compact(t.v)}</span>` : ''}` : ''}</${t.more ? 'div' : 'button'}>`
    )
    .join('');
}

/* ===== Patterns ===== */
function anaPatterns(rg, cur) {
  const all = base(),
    years = [...new Set(all.map(t => t.d.slice(0, 4)))].sort(),
    yr = years.includes(S.calYear) ? S.calYear : years[years.length - 1];
  chart('ch-cal', el => calendar(el, yr));
  chart('ch-dom', el => domChart(el, cur, rg));
  const sp = cur.filter(t => !NONSPEND.has(t.cat) && t.amt < 0),
    totSp = sp.reduce((a, t) => a - t.amt, 0),
    th = S.cur === 'INR' ? [0, 100, 500, 1000, 5000, 25000, 100000, Infinity] : [0, 5, 20, 50, 200, 1000, 5000, Infinity];
  const hb = th.slice(0, -1).map((lo, i) => {
      const a = sp.filter(t => -t.amt >= lo && -t.amt < th[i + 1]);
      return {
        label: i === 0 ? `Under ${compact(th[1])}` : th[i + 1] === Infinity ? `${compact(lo)}+` : `${compact(lo)}–${compact(th[i + 1])}`,
        n: a.length,
        v: a.reduce((x, t) => x - t.amt, 0)
      };
    }),
    hmx = Math.max(...hb.map(b => b.n), 1);
  /* sizes nobody paid are left out at both ends */
  const hs = hb.filter((b, i) => hb.slice(0, i + 1).some(x => x.n) && hb.slice(i).some(x => x.n));
  const small = hb.slice(0, 2),
    sn = small.reduce((a, b) => a + b.n, 0),
    sv = small.reduce((a, b) => a + b.v, 0);
  const stat = {};
  for (const t of all)
    if (!NONSPEND.has(t.cat) && t.amt < 0) {
      const e = stat[t.cat] || (stat[t.cat] = { n: 0, s: 0, q: 0 });
      const v = -t.amt;
      e.n++;
      e.s += v;
      e.q += v * v;
    }
  const an = sp
    .map(t => {
      const e = stat[t.cat];
      if (!e || e.n < 8) return null;
      const mean = e.s / e.n,
        sd = Math.sqrt(Math.max(0, e.q / e.n - mean * mean)),
        v = -t.amt,
        z = sd ? (v - mean) / sd : 0;
      return z >= 3 && v >= mean * 2.5 ? { t, z, x: v / mean } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.z - a.z)
    .slice(0, 8);
  return `<div class="grid">${acard(
    's12',
    'Daily spending calendar',
    `${yr}, darker is more. Click a day to see its payments`,
    `<span style="display:flex;gap:6px;flex-wrap:wrap">${years
      .slice(-12)
      .map(y => `<button class="pill" aria-pressed="${y === yr}" data-act="calyear" data-v="${y}">${y}</button>`)
      .join('')}</span>`,
    '<div class="scroll"><div id="ch-cal" class="chart"></div></div><div id="ch-cal-l" class="legend call"></div>'
  )}
  ${acard('s6', 'Day of the month', 'Average spend on each date', '', '<div id="ch-dom" class="chart"></div>')}
  ${acard('s6', 'Day of the week', 'Total in this period', '', weekday(cur))}
  ${acard(an.length ? 's6' : 's12', 'Size of payments', `${sn ? `${plur(sn, 'small one')} make up ${share(sv, totSp)} of spending` : 'How many of each size, and what they add up to'}${an.length ? '' : '. No payment was far above normal for its category'}`, '', `<div class="rows">${hs.map(b => `<div class="lrow" style="grid-template-columns:110px minmax(0,1fr) 48px 72px"><span class="muted">${b.label}</span><div class="prog" style="--c:var(--accent)"><i style="width:${(b.n / hmx) * 100}%"></i></div><span class="num">${b.n}</span><span class="num muted" style="text-align:right">${compact(b.v)}</span></div>`).join('')}</div>`)}
  ${!an.length ? '' : acard('s6', 'Unusual payments', 'Far above normal for their category', '', `<div class="rows">${an.map(a => `<button class="lr lb" data-act="txopen" data-id="${a.t.id}"><span class="lm"><b class="ln">${esc(pretty(mkey(a.t.desc)))}</b><span class="lsub">${fd(a.t.d)} · ${a.x.toFixed(1)} times a normal ${esc(a.t.cat)} payment</span></span><span class="num">${money(-a.t.amt)}</span></button>`).join('')}</div>`)}</div>`;
}
function calendar(el, yr) {
  const all = base().filter(t => t.d.startsWith(yr) && !NONSPEND.has(t.cat) && t.amt < 0),
    day = {};
  all.forEach(t => {
    const e = day[t.d] || (day[t.d] = { v: 0, n: 0, top: {} });
    e.v -= t.amt;
    e.n++;
    const k = mkey(t.desc);
    e.top[k] = (e.top[k] || 0) - t.amt;
  });
  const vs = Object.values(day)
      .map(d => d.v)
      .sort((a, b) => a - b),
    q = p => (vs.length ? vs[Math.min(vs.length - 1, Math.floor(vs.length * p))] : 0),
    th = [q(0.4), q(0.7), q(0.9), q(0.98)],
    g = 3,
    cs = Math.max(11, Math.min(22, Math.floor((el.clientWidth - 30) / 54) - g)),
    ox = 30,
    oy = 22,
    jan = new Date(+yr, 0, 1),
    off = (jan.getDay() + 6) % 7;
  const W = ox + 54 * (cs + g),
    H = oy + 7 * (cs + g) + 4;
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily spending in ${yr}">`;
  ['Mon', 'Wed', 'Fri'].forEach((d, i) => {
    s += `<text x="0" y="${oy + i * 2 * (cs + g) + cs - 2 + (cs + g) * 0}" style="font-size:10px">${d}</text>`;
  });
  const bd = bounds();
  let lastM = -1;
  for (let n = 0; n < 366; n++) {
    const d = new Date(+yr, 0, 1 + n);
    if (d.getFullYear() !== +yr) break;
    const idx = n + off,
      col = Math.floor(idx / 7),
      row = idx % 7,
      k = iso(d),
      e = day[k],
      lvl = !e ? 0 : e.v <= th[0] ? 1 : e.v <= th[1] ? 2 : e.v <= th[2] ? 3 : e.v <= th[3] ? 4 : 5;
    if (d.getMonth() !== lastM && row <= 3) {
      lastM = d.getMonth();
      s += `<text x="${ox + col * (cs + g)}" y="12" style="font-size:10px">${d.toLocaleDateString('en-IN', { month: 'short' })}</text>`;
    }
    const top = e ? Object.entries(e.top).sort((a, b) => b[1] - a[1])[0] : null,
      tip = `<b>${fd(k)}</b><br>${e ? money(e.v) + ' · ' + e.n + ' payment' + (e.n > 1 ? 's' : '') + (top ? '<br>Top: ' + esc(pretty(top[0])) : '') : k < bd.mn || k > bd.mx ? 'No data yet' : 'No spending'}`;
    s += `<rect class="cell${k < bd.mn || k > bd.mx ? ' nod' : ''}"${e ? ` data-act="dates" data-from="${k}" data-to="${k}"` : ''} x="${ox + col * (cs + g)}" y="${oy + row * (cs + g)}" width="${cs}" height="${cs}" rx="3.5" style="fill:${lvl ? `color-mix(in srgb,var(--out) ${[0, 22, 38, 58, 78, 100][lvl]}%,var(--surface-2))` : 'var(--surface-2)'};animation-delay:${col * 14}ms" data-tip="${esc(tip)}"/>`;
  }
  const tot = Object.values(day).reduce((a, d) => a + d.v, 0),
    busy = Object.entries(day).sort((a, b) => b[1].v - a[1].v)[0];
  el.innerHTML = s + '</svg>';
  /* on a phone the newest days are what you came for */
  const last = `${yr}-12-31` < bd.mx ? 366 : Math.round((new Date(bd.mx + 'T00:00:00') - jan) / 864e5),
    sc = el.parentElement;
  sc.scrollLeft = ox + (Math.floor((last + off) / 7) + 2) * (cs + g) - sc.clientWidth;
  const lg = document.getElementById('ch-cal-l');
  if (lg)
    lg.innerHTML = `<span>${money(tot)} in ${yr}</span>${busy ? `<span>Busiest day ${fd(busy[0], false)}, ${money(busy[1].v)}</span>` : ''}<span style="margin-left:auto;display:flex;gap:4px;align-items:center">Less ${[0, 22, 38, 58, 78, 100].map(p => `<i style="width:12px;height:12px;border-radius:3px;margin:0;background:${p ? `color-mix(in srgb,var(--out) ${p}%,var(--surface-2))` : 'var(--surface-2)'}"></i>`).join('')} More</span>`;
}
function domChart(el, cur, rg) {
  const W = Math.max(300, el.clientWidth),
    H = 240,
    m = { l: 44, r: 8, t: 12, b: 26 },
    a = Array(31).fill(0),
    from = rg.from > rg.mn ? rg.from : rg.mn,
    to = rg.end,
    months = Math.max(1, monthKeys(from, to).length);
  cur.forEach(t => {
    if (!NONSPEND.has(t.cat) && t.amt < 0) a[+t.d.slice(8) - 1] -= t.amt;
  });
  const v = a.map(x => x / months),
    ax = axis(0, Math.max(...v, 1), 4),
    mx = ax.max,
    band = (W - m.l - m.r) / 31,
    y = n => m.t + (H - m.t - m.b) * (1 - n / mx),
    top = v.indexOf(Math.max(...v));
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  s += gridY(ax.ticks, y, m.l, W - m.r);
  v.forEach((n, i) => {
    const bw = Math.max(2, band * 0.66);
    s += `<rect x="${m.l + i * band + (band - bw) / 2}" y="${y(n)}" width="${bw}" height="${Math.max(1, y(0) - y(n))}" rx="3" style="fill:var(--accent);opacity:${i === top ? 1 : 0.4};transform-box:fill-box;transform-origin:50% 100%;animation:grow .7s cubic-bezier(.2,.8,.2,1) backwards;animation-delay:${i * 14}ms" data-tip="${esc(`<b>Day ${i + 1}</b><br>${money(n)} on average`)}"/>`;
    if ((i + 1) % 5 === 0 || i === 0) s += `<text x="${m.l + i * band + band / 2}" y="${H - 8}" text-anchor="middle">${i + 1}</text>`;
  });
  el.innerHTML = s + '</svg>';
}

/* ===== Years ===== */
/** The months of a financial year. */
const MN = [...MONS.slice(3), ...MONS.slice(0, 3)];
/** What a financial year lacks: its end, when it is still running, or its start, when the records begin later. */
function fyGap(f) {
  const b = bounds();
  if (fyComplete(f)) return '';
  return b.mx < `${f + 1}-03-25` ? 'so far' : `from ${mon(b.mn).split(' ')[0]}`;
}
function anaYears() {
  const ms = MS(),
    ft = fyTotals(ms),
    fys = Object.keys(ft)
      .map(Number)
      .sort((a, b) => b - a),
    metric = S.hm || 'sp';
  if (!fys.length) return empty('No data yet');
  const val = (e, x) =>
    !x
      ? null
      : metric === 'sp'
        ? x.sp
        : metric === 'inc'
          ? x.inc
          : metric === 'net'
            ? x.inc - x.sp
            : x.inc > 0
              ? ((x.inc - x.sp) / x.inc) * 100
              : null;
  const allv = fys.flatMap(f => ft[f].months.map(x => val(null, x))).filter(v => v != null),
    mxv = Math.max(...allv.map(Math.abs), 1),
    lov = Math.min(...allv.map(Math.abs), mxv);
  const cell = (v, i, r) => {
    if (v == null) return `<div class="c" style="opacity:.35">·</div>`;
    const sgn = metric === 'sp' ? 'out' : metric === 'inc' ? 'in' : v >= 0 ? 'in' : 'out',
      p = i === 12 ? 0 : Math.round(8 + (44 * (Math.abs(v) - lov)) / (mxv - lov || 1));
    return `<div class="c cell" style="background:color-mix(in srgb,var(--${sgn}) ${p}%,var(--surface-2));animation-delay:${(r + i) * 14}ms" data-tip="${esc(metric === 'rate' ? v.toFixed(0) + '%' : money(v))}">${metric === 'rate' ? Math.round(v) + '%' : compact(v)}</div>`;
  };
  const matrix = `<div class="scroll"><div class="hm" style="grid-template-columns:78px repeat(12,minmax(54px,1fr)) 84px"><div></div>${MN.map(m => `<div class="rl" style="justify-content:center">${m}</div>`).join('')}<div class="rl" style="justify-content:center">Year</div>
  ${fys
    .map((f, r) => {
      const e = ft[f],
        tv = val(null, metric === 'rate' ? { inc: e.inc, sp: e.sp } : { inc: e.inc, sp: e.sp });
      return `<div class="rl">${fyLabel(f).replace('FY ', '')}</div>${e.months.map((x, i) => cell(val(null, x), i, r)).join('')}${cell(tv, 12, r)}`;
    })
    .join('')}</div></div>`;
  const rows = fys
    .map((f, i) => {
      const e = ft[f],
        prev = ft[f - 1],
        net = e.inc - e.sp - e.inv;
      return `<tr><td class="nw2">${fyLabel(f)}${fyComplete(f) ? '' : ` <span class="tg">${fyGap(f)}</span>`}</td><td class="r num">${compact(e.inc)}</td><td class="r num">${compact(e.sp)}</td><td class="r num">${compact(e.inv)}</td><td class="r num ${net >= 0 ? 'in' : 'out'}">${net >= 0 ? '+' : '−'}${compact(Math.abs(net))}</td><td class="r num">${e.inc > 0 ? Math.round(((e.inc - e.sp) / e.inc) * 100) + '%' : '—'}</td><td class="r">${prev && prev.sp && fyComplete(f) && fyComplete(f - 1) ? dChip(e.sp, prev.sp, true) : '—'}</td></tr>`;
    })
    .join('');
  chart('ch-yoy', el => yoyChart(el, ft, fys));
  return `<div class="grid">${acard(
    's12',
    'Year by month',
    'Financial years, April to March',
    seg(
      'hmetric',
      [
        ['sp', 'Spent'],
        ['inc', 'Income'],
        ['net', 'Kept'],
        ['rate', 'Savings rate']
      ],
      metric
    ),
    matrix
  )}
  ${acard('s12', 'Year over year spending', `Click a year to hide it${monthEnd(bounds().mx.slice(0, 7)) > bounds().mx ? `. ${mFull(bounds().mx.slice(0, 7))} is not finished yet` : ''}`, '', '<div id="ch-yoy" class="chart"></div><div id="ch-yoy-l" class="legend" style="margin-top:10px"></div>')}
  ${acard('s12', 'Year summary', 'Left over is income less spending and investments', '', `<div class="scroll"><table class="tbl" style="min-width:520px"><thead><tr><th>Year</th><th class="r">Income</th><th class="r">Spent</th><th class="r">Invested</th><th class="r">Left over</th><th class="r">Savings rate</th><th class="r">Spending vs year before</th></tr></thead><tbody>${rows}</tbody></table></div>`)}</div>`;
}
function yoyChart(el, ft, fys) {
  const W = Math.max(320, el.clientWidth),
    H = 330,
    m = { l: 54, r: 14, t: 12, b: 30 },
    hide = S._yoy || (S._yoy = {}),
    list = fys.slice().sort((a, b) => a - b),
    col = i => `hsl(${210 - Math.round(i * (190 / Math.max(1, list.length - 1)))} 72% ${i === list.length - 1 ? 52 : 58}%)`;
  const shown = list.filter(f => !hide[f]);
  let mxv = 1;
  shown.forEach(f =>
    ft[f].months.forEach(x => {
      if (x && x.sp > mxv) mxv = x.sp;
    })
  );
  const ax = axis(0, mxv),
    ymax = ax.max,
    x = i => m.l + (i * (W - m.l - m.r)) / 11,
    y = v => m.t + (H - m.t - m.b) * (1 - v / ymax);
  let s = `<svg class="reveal" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  s += gridY(ax.ticks, y, m.l, W - m.r);
  MN.forEach((n, i) => {
    s += `<text x="${x(i)}" y="${H - 9}" text-anchor="middle">${n}</text>`;
  });
  list.forEach((f, i) => {
    if (hide[f]) return;
    const pts = ft[f].months.map((mm, j) => (mm ? [x(j), y(mm.sp)] : null)),
      latest = i === list.length - 1;
    let run = [];
    const flush = () => {
      if (run.length > 1)
        s += `<path d="M${run[0][0]},${run[0][1]}${mono(run)}" fill="none" stroke="${col(i)}" stroke-width="${latest ? 3.2 : 1.8}" stroke-linecap="round" opacity="${latest ? 1 : 0.8}"/>`;
      else if (run.length === 1) s += `<circle cx="${run[0][0]}" cy="${run[0][1]}" r="3" fill="${col(i)}"/>`;
      run = [];
    };
    pts.forEach(p => {
      if (p) run.push(p);
      else flush();
    });
    flush();
  });
  s += `<line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}"/>`;
  const band = (W - m.l - m.r) / 11;
  MN.forEach((n, j) => {
    const rows = shown
      .map(f => [f, ft[f].months[j]])
      .filter(r => r[1])
      .sort((a, b) => b[1].sp - a[1].sp)
      .slice(0, 8);
    s += `<rect class="hit" data-x="${x(j)}" x="${x(j) - band / 2}" y="${m.t}" width="${band}" height="${H - m.t - m.b}" fill="transparent" data-tip="${esc(`<b>${n}</b><br>` + rows.map(r => `<span style="color:${col(list.indexOf(r[0]))}">●</span> ${fyLabel(r[0]).replace('FY ', '')} ${compact(r[1].sp)}`).join('<br>'))}"/>`;
  });
  el.innerHTML = s + '</svg>';
  const lg = document.getElementById('ch-yoy-l');
  if (lg)
    lg.innerHTML = list
      .slice()
      .reverse()
      .map(
        f =>
          `<button class="ychip ${hide[f] ? 'off' : ''}" data-act="yoytog" data-v="${f}"><i style="background:${col(list.indexOf(f))}"></i>${fyLabel(f).replace('FY ', '')}</button>`
      )
      .join('');
}
function weekday(a) {
  const t = Array(7).fill(0);
  for (const x of a) if (!NONSPEND.has(x.cat)) t[(dt(x.d).getDay() + 6) % 7] -= x.amt;
  const mx = Math.max(...t, 1);
  const L = 'MTWTFSS';
  return `<div class="wk">${t.map((v, i) => `<div class="${v === mx ? 'mx' : ''}" data-tip="${esc(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i] + '<br>' + money(v))}"><span><i style="height:${Math.max(2, (v / mx) * 100)}%"></i></span>${L[i]}</div>`).join('')}</div>`;
}
