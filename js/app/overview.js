/* Drawing a page, and the Overview page. */
'use strict';

function render() {
  if (S.view !== 'settings') S.back = S.view;
  CH.length = 0;
  renderChrome();
  const v =
    {
      ana: anaView,
      overview,
      bal: balView,
      tx: txView,
      cards,
      inv,
      rec,
      up: dataView,
      vault: vaultView,
      settings: settingsView
    }[S.view] || overview;
  $('#main').innerHTML =
    (saveFail || ['overview', 'tx', 'bal', 'up'].includes(S.view) ? bkBanner() : '') +
    (S.view === 'settings' || S.view === 'vault' ? '' : impBanner()) +
    guarded(v);
  $('#main').dataset.view = S.view;
  after();
}
/** A page that fails shows a message in its place. The menu, the other pages and the data stay usable. */
function guarded(draw) {
  try {
    return draw();
  } catch (e) {
    console.error(e);
    CH.length = 0;
    return `<section class="card oops"><i class="dic">${svg(ICON.warn, 26)}</i><h2>This page could not be shown</h2><p>Your data is safe and the other pages still work. If it keeps happening, reload, or go back to the version before in Settings, Updates and help.</p><p class="faint num">v${VERSION} · ${esc(S.view)} · ${esc(String((e && e.message) || e).slice(0, 160))}</p><div class="acts"><button class="btn" data-act="bkdl">Download a backup</button><button class="btn primary" data-act="reload">Reload</button></div></section>`;
  }
}
let lastSig = '';
function after() {
  const sig = S.view + '|' + S.range + '|' + S.off + '|' + S.member + '|' + S.sec + '|' + S.dtab + '|' + S.ana,
    fresh = sig !== lastSig;
  lastSig = sig;
  const m = $('#main');
  m.classList.toggle('noanim', !fresh);
  if (fresh && !matchMedia('(prefers-reduced-motion:reduce)').matches) runTickers(m);
  drawCharts();
  if (waiting.length) takeWaiting();
  if (S.view === 'tx') renderTxRows();
  /* a chosen tab that lies past the edge of a phone comes into view */
  for (const e of document.querySelectorAll('.tabs2 .on, .mem [aria-pressed=true]')) {
    const p = e.parentElement;
    if (p.scrollWidth > p.clientWidth) p.scrollLeft = e.offsetLeft - p.offsetLeft - (p.clientWidth - e.offsetWidth) / 2;
  }
  if (S.view === 'settings' && S.sq) filterSettings();
  a11yFix(m);
  if (S._mig) {
    const n = S._mig;
    delete S._mig;
    save();
    S._last = {
      t: 'Income is counted more strictly now',
      bits: [
        `${plur(n, 'payment')} received from people or firms the app does not know used to count as income. They now wait under “Received, not explained” until you sort them`
      ],
      added: n
    };
    render();
  }
}
const TICK = { m: v => money(v), c: v => compact(v), p: v => Math.round(v) + '%', n: v => String(Math.round(v)) };
const tick = (v, f = 'm') => `<span data-n="${v}" data-f="${f}">${TICK[f](v)}</span>`;
function runTickers(root) {
  root.querySelectorAll('[data-n]').forEach(el => {
    const to = +el.dataset.n,
      f = TICK[el.dataset.f],
      t0 = performance.now(),
      d = 700;
    const step = t => {
      const k = Math.min(1, (t - t0) / d),
        e = k === 1 ? 1 : 1 - Math.pow(2, -10 * k);
      el.textContent = f(to * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
const clamp = v => Math.max(0, Math.min(100, v));
function nextDue(day, from = new Date()) {
  const y = from.getFullYear(),
    m = from.getMonth(),
    mk = (yy, mm) => new Date(yy, mm, Math.min(day, new Date(yy, mm + 1, 0).getDate()));
  let d = mk(y, m);
  const t0 = new Date(y, m, from.getDate());
  if (d < t0) d = mk(y, m + 1);
  return { date: d, days: Math.round((d - t0) / 864e5) };
}
function upcoming() {
  const b = bounds();
  if (!b) return [];
  return recurring()
    .filter(x => x.sign < 0 && x.next >= addDays(b.mx, -1) && x.next <= addDays(b.mx, 30))
    .sort((a, c) => (a.next < c.next ? -1 : 1));
}
function onboard() {
  if (S.tx.length) return '';
  const st = [
    [
      'Add a statement',
      'PDF, Excel or CSV from your bank or card. It is read here and never uploaded.',
      'import',
      'Choose files',
      S.uploads.length
    ],
    ['Add your family', 'So every account and payment has an owner.', 'sgo', 'Add people', S.members.length > 1, 'family'],
    ['Add accounts and cards by hand', 'For cash, or when you have no statement yet.', 'acctnew', 'Add one', S.accts.length],
    ['Type in a payment', 'Pick the person, the card or account, the amount and the currency.', 'add', 'Add payment', 0]
  ];
  return `<section class="card start"><h2>Start here</h2><p>Your balances, spending and trends fill in as soon as the first statement is in.</p><div class="stg">${st.map(([t, d, a, b, done, v], i) => `<div><i class="${done ? 'dn' : ''}">${done ? svg(ICON.check, 16) : i + 1}</i><b>${t}</b><span>${d}</span><button class="btn sm ${i ? '' : 'primary'}" data-act="${a}"${v ? ` data-v="${v}"` : ''}>${b}</button></div>`).join('')}</div></section>`;
}
function dChip(cur, prev, invert) {
  if (!prev || prev === 0) return '';
  const p = ((cur - prev) / Math.abs(prev)) * 100;
  if (!isFinite(p)) return '';
  const up = p >= 0,
    good = invert ? !up : up;
  return `<span class="chip ${Math.abs(p) < 0.5 ? '' : good ? 'good' : 'bad'}">${up ? '▲' : '▼'} ${Math.abs(p).toFixed(0)}%</span>`;
}
function empty(t, d = '', x = '') {
  return `<section class="card empty"><b>${t}</b><p class="muted">${d || 'Drop a statement anywhere on this page, or choose a file.'}</p><div class="dbt"><button class="btn primary" data-act="import">Import a file</button>${x}</div></section>`;
}
/** Tiny labelled trend. pts: numbers, oldest first. */
const delta = (cur, prev, good, rg) => {
  if (!rg.prevOk || prev == null)
    return `<span class="faint">${rg.late ? 'Not compared, statements missing' : 'No earlier period to compare'}</span>`;
  const d = cur - prev;
  if (Math.abs(d) < 1 || (prev && Math.abs(d / prev) < 0.005)) return '<span class="chip">Same</span> <span>as before</span>';
  const up = d > 0,
    ok = good == null ? null : up === good,
    p = prev ? Math.abs((d / prev) * 100) : null;
  return `<span class="chip ${ok == null ? '' : ok ? 'good' : 'bad'}">${up ? '▲' : '▼'} ${p == null || p > 999 ? compact(Math.abs(d)) : p.toFixed(0) + '%'}</span> <span>${compact(Math.abs(d))} ${up ? 'more' : 'less'} than ${prevTxt(rg)}</span>`;
};
function verdict(c, p, rg, cats, pm) {
  const kept = c.net,
    rate = c.inc > 0 ? (kept / c.inc) * 100 : null,
    when = rg.label.toLowerCase().startsWith('last')
      ? 'in the ' + rg.label.toLowerCase()
      : rg.kind === 'all'
        ? 'over all your records'
        : 'in ' + rg.label;
  const w =
    rate == null
      ? ['No income yet', 'warn']
      : rate >= 30
        ? ['Strong', 'ok']
        : rate >= 15
          ? ['Healthy', 'ok']
          : rate >= 0
            ? ['Tight', 'warn']
            : ['Overspent', 'bad'];
  const head =
    rate == null
      ? `You spent ${money(c.sp)} ${when}${rg.partial ? ' so far' : ''}`
      : kept >= 0
        ? `You kept ${money(kept)} ${when}${rg.partial ? ' so far' : ''}`
        : `You spent ${money(-kept)} more than came in ${when}`;
  const s = [];
  if (rate != null)
    s.push(
      kept >= 0 ? `That is ${rate.toFixed(0)}% of the ${money(c.inc)} you earned.` : `${money(c.inc)} came in and ${money(c.sp)} went out.`
    );
  if (rg.prevOk && p.nSp) {
    const d = c.sp - p.sp,
      mv = cats.map(([n, v]) => [n, v - (pm[n] || 0)]);
    for (const n in pm) if (!cats.some(x => x[0] === n)) mv.push([n, -pm[n]]);
    if (Math.abs(d) > Math.max(1, p.sp * 0.03)) {
      const top = mv
        .filter(x => x[1] * d > 0 && Math.abs(x[1]) > Math.abs(d) * 0.15)
        .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
        .slice(0, 2);
      s.push(
        `Spending is ${money(Math.abs(d))} ${d > 0 ? 'higher' : 'lower'} than ${prevTxt(rg)}${top.length ? `, mostly ${top.map(x => `${x[0]} (${sgn(x[1], compact)})`).join(' and ')}` : ''}.`
      );
    } else s.push(`Spending is about the same as ${prevTxt(rg)}.`);
  } else if (rg.late)
    s.push(`${lateTxt(rg.late)}, so this period is not complete yet. Import the latest statements to compare it with an earlier one.`);
  else if (cats[0]) s.push(`The biggest cost is ${cats[0][0]} at ${money(cats[0][1])}, ${pc(cats[0][1], c.sp)}% of spending.`);
  return { w, head, body: s.join(' '), rate };
}
/** Where every rupee went: one line per flow with its trend and change, so the headline can be checked. */
function flowTable(c, p, rg, ser) {
  const chg = (a, b, good) => {
    if (!rg.prevOk || !b) return '';
    const d = ((a - b) / Math.abs(b)) * 100;
    if (Math.abs(d) < 0.5) return '<span class="chip">same</span>';
    return `<span class="chip ${d > 0 === good ? 'good' : 'bad'}" title="${money(Math.abs(a - b))} ${a > b ? 'more' : 'less'} than ${prevTxt(rg)}">${d > 0 ? '▲' : '▼'} ${Math.abs(d) > 999 ? compact(Math.abs(a - b)) : Math.abs(d).toFixed(0) + '%'}</span>`;
  };
  const neg = v => (v < 0 ? '−' : '') + money(Math.abs(v)),
    L = [
      [
        'inc',
        'Income',
        c.nInc,
        'Salary, interest, dividends and regular payers',
        neg(c.inc),
        chg(c.inc, p.inc, true),
        'cIncome',
        'var(--in)'
      ],
      [
        'sp',
        'Spent',
        c.nSp,
        c.refund ? `After ${money(c.refund)} of refunds` : 'Everything in a spending category',
        neg(c.sp),
        chg(c.sp, p.sp, false),
        'cShopping',
        'var(--out)'
      ],
      [
        'inv',
        'Invested',
        c.nInv,
        c.inv >= 0 ? 'Funds, deposits, PPF and so on' : 'More came back than you put in',
        neg(c.inv),
        c.inv < 0 ? '' : chg(c.inv, p.inv, true),
        'cInvest',
        'var(--accent)'
      ],
      [
        'recv',
        'Received, not explained',
        c.nRecv,
        'Not income until you sort it',
        neg(c.recv),
        c.nRecv ? '<span class="chip warn">to sort</span>' : '',
        'cRecv',
        'var(--warn)'
      ],
      [
        'mv',
        'Moved between accounts',
        c.nMoved,
        'Transfers and card bills',
        money(c.moved),
        '<span class="chip">not counted</span>',
        'cMove',
        'var(--faint)'
      ]
    ];
  return `<div class="flows">${L.map(([k, l, n, d, v, x, ic, col]) => `<button class="flw" data-act="flow" data-v="${k}" ${n ? '' : 'disabled'}>${itile(ICON[ic], col)}<span class="lm"><b>${l}</b><small>${plur(n, 'payment')} · ${d}</small></span><span class="fsp">${ser[k] ? spark(lastMonths(6).map(ser[k]), col) : ''}</span><span class="fch">${x}</span><b class="num">${v}</b></button>`).join('')}</div><p class="faint fnote">${rg.prevOk ? `Changes are against ${prevTxt(rg)}${rg.partial ? ', the same number of days, because your data ends on ' + fd(rg.mx) : ''}.` : rg.late ? `${lateTxt(rg.late)}, so nothing is compared until newer statements are in.` : ''}${lastMonths(6).length > 1 ? ' The small lines are the last 6 months.' : ''}</p>`;
}
function splitBar(c) {
  const inv = Math.max(0, c.inv),
    left = Math.max(0, c.inc - c.sp - inv),
    T = Math.max(c.inc, c.sp + inv);
  if (T <= 0) return '';
  const P = [
    ['Spent', c.sp, 'out'],
    ['Invested', inv, 'acc'],
    ['Left over', left, 'in']
  ].filter(x => x[1] > 0);
  return `<div class="split3" role="img" aria-label="${P.map(x => x[0] + ' ' + money(x[1])).join(', ')}">${P.map(([l, v, k]) => `<i class="${k}" style="width:${(v / T) * 100}%" data-tip="${esc(`<b>${l}</b><br>${money(v)} · ${pc(v, c.inc || T)}%${c.inc ? ' of income' : ''}`)}"></i>`).join('')}</div><div class="legend">${P.map(([l, v, k]) => `<span><i class="${k}"></i>${l} <b class="num">${compact(v)}</b></span>`).join('')}</div>`;
}
const lastMonths = n => {
  const b = bounds(),
    k = b.mx.slice(0, 7),
    f = b.mn.slice(0, 7);
  return monthKeys((addMonths(k, 1 - n) > f ? addMonths(k, 1 - n) : f) + '-01', b.mx);
};
function overview() {
  const rg = getRange();
  if (!rg) return onboard() + (S.hold.length || S.accts.length ? `<div class="grid"><div class="s4 col">${nwCard()}</div></div>` : '');
  const all = base(),
    cur = within(all, rg.from, rg.end),
    prv = rg.prevOk ? within(all, rg.pf, rg.pt) : [],
    c = sums(cur),
    p = sums(prv),
    cats = byCat(cur),
    pm = Object.fromEntries(byCat(prv)),
    ms = MS(),
    V = verdict(c, p, rg, cats, pm);
  const at = f => k => (ms[k] ? f(ms[k]) : 0),
    ser = { inc: at(x => x.inc), sp: at(x => x.sp), inv: at(x => Math.max(0, x.inv)), recv: at(x => x.recv) };
  const cmx = Math.max(1, ...cats.slice(0, 7).map(x => Math.max(x[1], pm[x[0]] || 0)));
  const mems = S.members
      .map(m => {
        const mt = cur.filter(t => t.m === m.id),
          f = sums(mt);
        return { m, f, cat: byCat(mt)[0], mer: merchants(mt)[0] };
      })
      .filter(x => x.f.nSp || x.f.nInc),
    mx = Math.max(1, ...mems.map(x => x.f.sp));
  /* the same rent three times is one line, so other large payments are seen too */
  const same = new Map();
  for (const t of cur)
    if (t.amt < 0 && !NONSPEND.has(t.cat)) {
      const k = mkey(t.desc) + t.amt,
        e = same.get(k);
      if (!e) same.set(k, { t, n: 1 });
      else {
        e.n++;
        if (t.d > e.t.d) e.t = t;
      }
    }
  const both = mems.length > 1 && S.member === 'all',
    big = [...same.values()]
      .sort((a, b) => a.t.amt - b.t.amt)
      .slice(0, both ? Math.min(8, mems.length + 5) : 6) /* as long as the card beside it */,
    up = upcoming().slice(0, 6),
    sprs = E.sprees(all, rg.from, rg.end).slice(0, 3);
  const mpay = () =>
    merchants(cur)
      .slice(0, both ? 4 : 6)
      .map(
        m =>
          `<button class="lr lb" data-act="payee" data-v="${esc(m.k)}">${catTile(m.cat)}<span class="lm"><b class="ln">${esc(pretty(m.k))}</b><span class="lsub">${plur(m.n, 'payment')} · ${esc(m.cat)}</span></span><span class="num">${money(m.sum)}</span></button>`
      )
      .join('') || '<p class="muted">Nothing yet.</p>';
  const nextCard = `<section class="card nextc"><div class="ch"><div><h2 class="h">${up.length ? 'Coming up' : 'Spending sprees'}</h2><div class="cs">${up.length ? `About ${compact(upcoming().reduce((a, x) => a + x.amt, 0))} expected in the 30 days after your data ends` : 'Days far above your normal spending'}</div></div><button class="btn sm link" data-act="${up.length ? 'view' : 'anaopen'}" data-v="${up.length ? 'rec' : 'spree'}">More</button></div><div class="rows">${
    up.length
      ? up
          .slice(0, 4)
          .map(
            x =>
              `<button class="lr lb" data-act="payee" data-v="${esc(x.k)}">${catTile(x.cat)}<span class="lm"><b class="ln">${esc(pretty(x.k))}</b><span class="lsub">around ${fd(x.next, false)} · ${x.cad.toLowerCase()}</span></span><span class="num">${money(x.amt)}</span></button>`
          )
          .join('')
      : sprs.map(spreeRow).join('') || '<p class="muted">None in this period.</p>'
  }</div>${up.length && sprs[0] ? `<button class="spnote" data-act="anaopen" data-v="spree">${svg(ICON.flame, 16)}<span>${sprs.length > 1 ? plur(sprs.length, 'spending spree') : 'A spending spree'}: ${compact(sprs.reduce((a, x) => a + x.over, 0))} above usual</span></button>` : ''}</section>`;
  chart('cash', el => cashChart(el, buckets(rg, cur)));
  return (
    onboard() +
    `<div class="grid">
   <div class="s8 col ov"><section class="card hero"><div class="hrow"><span class="word ${V.w[1]}">${V.w[0]}</span><span class="faint">${rg.late ? 'Statements up to ' + fd(rg.late.d) : rg.partial ? 'Data up to ' + fd(rg.mx) : fspan(rg.from < rg.mn ? rg.mn : rg.from, rg.end)}</span></div><h2>${V.head}</h2><p>${esc(V.body)}</p>${splitBar(c)}${flowTable(c, p, rg, ser)}</section>
   ${attentionCards()}
   <section class="card cashc"><div class="ch"><div><h2 class="h">Money in and out</h2><div class="cs">Click a bar to see its payments${rg.partial ? '. The last one is not finished yet' : ''}</div></div><span class="legend"><span><i class="in"></i>Income</span><span><i class="out"></i>Spent</span><span><i class="nl"></i>Kept</span></span></div><div id="cash" class="chart fill"></div></section></div>
   <div class="s4 col ov">${nwCard()}${nextCard}<section class="card grow1 wherec"><div class="ch"><div><h2 class="h">Where it went</h2><div class="cs">${rg.prevOk ? 'The thin mark is ' + prevTxt(rg) : 'Share of your spending'}</div></div><button class="btn sm link" data-act="anaopen" data-v="cats">More</button></div><div class="rows">${
     cats
       .slice(0, 7)
       .map(([n, v]) => {
         const q = pm[n] || 0,
           d = v - q;
         return `<button class="crow" data-act="cat" data-v="${esc(n)}">${catTile(n)}<span class="nm">${esc(n)}</span><span class="num">${money(v)}</span><span class="cbar" style="--c:${CC[n]}"><i style="width:${(v / cmx) * 100}%"></i>${rg.prevOk && q ? `<u style="left:${(q / cmx) * 100}%"></u>` : ''}</span><small>${share(v, c.sp)} of spending${rg.prevOk ? ` · ${Math.abs(d) < 1 ? 'same as before' : sgn(d, compact)}` : ''}</small></button>`;
       })
       .join('') || '<p class="muted">No spending in this period.</p>'
   }</div></section></div>
   ${both ? `<section class="card s6"><div class="ch"><div><h2 class="h">By person</h2><div class="cs">Who spent what</div></div><button class="btn sm link" data-act="anaopen" data-v="people">More</button></div><div class="rows">${mems.map(({ m, f, cat }) => `<button class="crow" data-act="member" data-v="${m.id}"><span class="dot" style="--c:${m.color}"></span><span class="nm">${esc(m.name)}</span><span class="num">${money(f.sp)}</span><span class="cbar" style="--c:${m.color}"><i style="width:${(f.sp / mx) * 100}%"></i></span><small>${cat ? `most on ${esc(cat[0])}` : ''}${f.inc > 0 ? ` · earned ${compact(f.inc)}` : ''}</small></button>`).join('')}</div><h2 class="h h3b">Who you paid most</h2><div class="rows">${mpay()}</div></section>` : `<section class="card s6"><div class="ch"><div><h2 class="h">Who you paid most</h2><div class="cs">All payments to the same payee together</div></div></div><div class="rows">${mpay()}</div></section>`}
   <section class="card s6"><div class="ch"><div><h2 class="h">Largest payments</h2><div class="cs">In this period. Equal payments to one payee share a line</div></div></div><div class="rows">${big.map(({ t, n }) => `<button class="lr lb" ${n > 1 ? `data-act="payee" data-v="${esc(mkey(t.desc))}"` : `data-act="txopen" data-id="${t.id}"`}>${catTile(t.cat)}<span class="lm"><b class="ln">${esc(pretty(mkey(t.desc)))}</b><span class="lsub">${n > 1 ? `${n} times, last on ` : ''}${fd(t.d, false)} · ${esc(t.cat)} · ${esc(memOf(t.m).name)}</span></span><span class="num">${money(-t.amt)}</span></button>`).join('') || '<p class="muted">Nothing yet.</p>'}</div></section>
  </div>`
  );
}
const spreeRow = s =>
  `<button class="lr lb" data-act="dates" data-from="${s.from}" data-to="${s.to}"><span class="lm"><b class="ln">${fspan(s.from, s.to)}</b><span class="lsub">mostly ${esc(s.cats[0][0])} · ${esc(pretty(s.who[0][0]))}</span></span><span class="num">${money(s.total)}</span></button>`;
function nwCard() {
  const nw = netWorth(),
    ser = nwSeries(12),
    v = ser.map(x => x.c),
    gross = nw.cash + nw.inv || 1;
  return `<section class="card nw"><div class="ch"><div><h2 class="h">Net worth</h2><div class="cs">What you have, less what you owe on cards</div></div><button class="btn sm link" data-act="view" data-v="bal">Open</button></div><div class="big num">${money(nw.total)}</div>
   <div class="split3" role="img" aria-label="Bank ${money(nw.cash)}, investments ${money(nw.inv)}"><i class="in" style="width:${(Math.max(0, nw.cash) / gross) * 100}%"></i><i class="acc" style="width:${(nw.inv / gross) * 100}%"></i></div>
   <div class="nwl"><div><i class="in"></i>In the bank<b class="num">${money(nw.cash)}</b></div><div><i class="acc"></i>Investments<b class="num">${money(nw.inv)}</b></div>${nw.due ? `<div><i class="out"></i>Owed on cards<b class="num">−${money(Math.abs(nw.due))}</b></div>` : ''}</div>
   ${
     S.members.length > 1 && S.member === 'all'
       ? `<div class="nwl nwm">${S.members
           .map(m => {
             S.member = m.id;
             const t = netWorth().total;
             S.member = 'all';
             return t ? `<div><i style="background:${m.color}"></i>${esc(m.name)}<b class="num">${money(t)}</b></div>` : '';
           })
           .join('')}</div>`
       : ''
   }${v.length > 1 ? `<div class="nws">${spark(v, 'var(--in)', 300, 54)}<small>Bank balance since ${mFull(ser[0].k)}: <span class="nw2">${sgn(v[v.length - 1] - v[0], compact)}</span></small></div>` : ''}${nw.unknown ? `<p class="faint">${plur(nw.unknown, 'account')} without a balance ${nw.unknown === 1 ? 'is' : 'are'} left out.</p>` : ''}</section>`;
}
/** Bank balance at each month end, from the statements. Starts where every account that has a balance is known. */
function nwSeries(n) {
  const b = bounds();
  if (!b) return [];
  const ks = monthKeys(n ? addMonths(b.mx.slice(0, 7), 1 - n) + '-01' : b.mn, b.mx),
    ac = S.accts.filter(a => !a.closed && a.type !== 'card' && a.sub !== 'PPF' && a.bal != null && inMember({ m: a.member }));
  if (!ac.length) return [];
  const T = TXA(),
    sr = ac.map(a => E.balanceSeries(a, T.get(a.id) || [], ks).map((v, i) => (v == null ? null : toHome(v, acur(a), monthEnd(ks[i]))))),
    out = [];
  ks.forEach((k, i) => {
    const l = sr.map(s => s[i]).filter(v => v != null);
    if (!l.length) return;
    const h = S.hist[k],
      iv = h ? S.members.filter(m => S.member === 'all' || m.id === S.member).reduce((x, m) => x + (h[m.id] || 0), 0) : null;
    out.push({ k, i, v: l.reduce((x, y) => x + y, 0), known: l.length, of: ac.length, iv });
  });
  while (out.length && out[0].known < out[out.length - 1].known && out.filter(x => x.known === out[out.length - 1].known).length > 1)
    out.shift();
  if (out[0]) {
    const i0 = out[0].i,
      same = sr.filter(s => s[i0] != null);
    out.forEach(o => (o.c = same.reduce((x, s) => x + (s[o.i] ?? 0), 0)));
  }
  return out;
}
const TXA = memo(() => {
  const m = new Map();
  for (const t of S.tx) (m.get(t.acct) || m.set(t.acct, []).get(t.acct)).push(t);
  return m;
});
