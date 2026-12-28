/* The Transactions page, and adding or editing a payment. */
'use strict';

/* ---------- transactions: search reads plain words, see parseQuery in js/engine.js ---------- */
const HAY = memo(() => {
  const ac = new Map(S.accts.map(a => [a.id, `${a.name} ${a.bank || ''} ${a.no || ''}`])),
    mm = new Map(S.members.map(m => [m.id, m.name])),
    h = new Map();
  for (const t of S.tx)
    h.set(t.id, `${t.desc} ${t.cat} ${ac.get(t.acct) || ''} ${mm.get(t.m) || ''} ${t.nt || ''}${t.fx ? ' ' + t.fx.c : ''}`.toLowerCase());
  return h;
});
const amtsOf = t => [t.amt, ...(t.nat != null ? [t.nat] : []), ...(t.fx ? [t.fx.a] : [])];
const PQ = () => E.parseQuery(S.q, today());
const searchTx = o => {
  const h = HAY();
  return HTX().filter(t => E.matchQuery(o, t, h.get(t.id) || '', amtsOf(t)));
};
function sayQuery(o) {
  const l = [];
  if (o.words.length) l.push('contains “' + o.words.join(' ') + '”');
  if (o.nums.length) l.push('amount ' + o.nums.join(', '));
  if (o.min != null && o.max != null) l.push(`${money(o.min)} to ${money(o.max)}`);
  else if (o.min != null) l.push(`${o.minX ? 'over' : 'at least'} ${money(o.min)}`);
  else if (o.max != null) l.push(`${o.maxX ? 'under' : 'at most'} ${money(o.max)}`);
  if (o.from && o.to) l.push(fspan(o.from, o.to));
  else if (o.from) l.push('from ' + fd(o.from));
  else if (o.to) l.push('up to ' + fd(o.to));
  if (o.dir) l.push(o.dir === 'in' ? 'money in' : 'money out');
  if (o.refund) l.push('refunds');
  if (o.unsorted) l.push('without a category');
  return l;
}
const ownDates = () => !!(S.ffrom || S.fto || S.fsrc);
function txFilterN() {
  return S.fcats.length + S.faccts.length + (S.ffrom || S.fto ? 1 : 0) + (S.fmin || S.fmax ? 1 : 0) + (S.fsrc ? 1 : 0);
}
function clearFilters() {
  Object.assign(S, { fcats: [], faccts: [], ftype: 'all', ffrom: '', fto: '', fmin: '', fmax: '', fsrc: '', q: '', page: 0, xo: null });
}
function txFilterUI() {
  const n = txFilterN(),
    T = TXA(),
    ac = S.accts.filter(a => T.has(a.id) && inMember({ m: a.member }));
  return `<div class="tools"><div class="sbox">${svg(ICON.search, 18)}<input id="q" type="search" placeholder="Try: swiggy over 500 nov · meera hdfc · 1,250 · last month refunds" value="${esc(S.q)}" aria-label="Search transactions" autocomplete="off"></div>
  <div class="seg" role="group" aria-label="Type">${[
    ['all', 'All'],
    ['out', 'Money out'],
    ['in', 'Money in']
  ]
    .map(([v, l]) => `<button class="pill" aria-pressed="${S.ftype === v}" data-act="ftype" data-v="${v}">${l}</button>`)
    .join('')}</div>
  <button class="btn fbtn" data-act="fpanel" aria-expanded="${S.fp}">${svg(ICON.filter, 16)}Filters${n ? `<span class="cnt">${n}</span>` : ''}</button></div>
  <div id="qsay"></div>
  <div class="fpan ${S.fp ? 'open' : ''}" id="fpan"><div><div class="fin">
   <div class="fg fr"><div class="fld"><label for="ff1">From</label><input id="ff1" type="date" value="${S.ffrom}" data-change="fdate" data-k="ffrom"></div><div class="fld"><label for="ff2">To</label><input id="ff2" type="date" value="${S.fto}" data-change="fdate" data-k="fto"></div><div class="fld"><label for="ff3">At least</label><input id="ff3" type="number" min="0" inputmode="decimal" value="${esc(S.fmin)}" data-change="fdate" data-k="fmin" placeholder="Any amount"></div><div class="fld"><label for="ff4">At most</label><input id="ff4" type="number" min="0" inputmode="decimal" value="${esc(S.fmax)}" data-change="fdate" data-k="fmax" placeholder="Any amount"></div></div>
   ${ac.length ? `<div class="fg"><p class="fgl">Account or card</p><div class="chips">${ac.map(a => `<button class="fchip" style="--c:${memOf(a.member).color}" aria-pressed="${S.faccts.includes(a.id)}" data-act="fchip" data-k="a" data-v="${a.id}">${esc(a.name)}${S.members.length > 1 ? ` <small>${esc(memOf(a.member).name)}</small>` : ''}</button>`).join('')}</div></div>` : ''}
   <div class="fg"><p class="fgl">Category</p><div class="chips">${CATS.map(([c, col]) => `<button class="fchip" style="--c:${col}" aria-pressed="${S.fcats.includes(c)}" data-act="fchip" data-k="c" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>
  </div></div></div>`;
}
function txView() {
  if (!S.tx.length) return empty('No transactions yet');
  return `<div id="txf">${txFilterUI()}</div><div class="txsum" id="txsum"></div><div class="card txcard"><div id="txrows"></div></div>`;
}
function txFiltered() {
  const rg = getRange(),
    o = PQ();
  let a = base();
  /* a search or a date filter looks at everything on record, so a payment is never missed because of the period picked above */
  if (o.any) {
    const h = HAY();
    a = a.filter(t => E.matchQuery(o, t, h.get(t.id) || '', amtsOf(t)));
  } else if (!ownDates()) a = within(a, rg.from, rg.to);
  if (S.fsrc) a = a.filter(t => t.src === S.fsrc);
  if (S.ffrom) a = a.filter(t => t.d >= S.ffrom);
  if (S.fto) a = a.filter(t => t.d <= S.fto);
  if (S.fmin) a = a.filter(t => amtsOf(t).some(v => Math.abs(v) >= +S.fmin));
  if (S.fmax) a = a.filter(t => amtsOf(t).some(v => Math.abs(v) <= +S.fmax));
  if (S.fcats.length) a = a.filter(t => S.fcats.includes(t.cat));
  if (S.faccts.length) a = a.filter(t => S.faccts.includes(t.acct));
  if (S.ftype === 'out') a = a.filter(t => t.amt < 0);
  if (S.ftype === 'in') a = a.filter(t => t.amt > 0);
  const { k, dir } = S.sort;
  return a.slice().sort((x, y) => (k === 'd' ? (x.d < y.d ? -1 : x.d > y.d ? 1 : 0) * dir : (Math.abs(x.amt) - Math.abs(y.amt)) * dir));
}
const catOpts = c => CATS.map(([n]) => `<option ${n === c ? 'selected' : ''}>${esc(n)}</option>`).join('');
function txRow(t, i) {
  const ac = acctOf(t.acct),
    op = S.xo === t.id,
    sub = txSub(t),
    pair = t.xf && S.tx.find(x => x !== t && x.xf === t.xf),
    src = t.src && S.uploads.find(u => u.id === t.src),
    f = (l, v) => `<div><small>${l}</small><p>${v}</p></div>`;
  return `<div class="txr${op ? ' open' : ''}" id="t-${t.id}" style="--i:${Math.min(i, 14)}"><div class="tx" data-act="xrow" data-id="${t.id}" role="button" tabindex="0" aria-expanded="${op}">${catTile(t.cat)}<span class="ds"><b title="${esc(t.desc)}">${esc(t.desc)}</b><small><span class="ph">${esc(ac.name)}</span><span class="ph">${ownTag(t.m)}</span><span class="ph cat">${esc(t.cat)}</span>${t.nt ? `<i class="ntx">${esc(t.nt)}</i>` : ''}</small></span><span class="ac">${esc(ac.name)}</span><span class="ow">${ownTag(t.m)}</span>
    <span class="c"><span class="tg" style="--c:${CC[t.cat] || '#999'}">${esc(t.cat)}</span></span><span class="a num ${t.amt > 0 ? 'in' : ''}">${txAmt(t)}${sub ? `<small>${sub}</small>` : ''}</span></div>
    <div class="txd"><div>${op ? txDetail(t, ac, pair, src, f) : ''}</div></div></div>`;
}
function txDetail(t, ac, pair, src, f) {
  return `<div class="txg">${f('Full description', esc(t.desc))}${f('Account', esc(ac.name))}${f('Owner', ownTag(t.m))}${f('Date', fd(t.d))}${t.b != null ? f('Balance after it', money2(t.b, t.cu)) : ''}${t.nt ? f('Note', esc(t.nt)) : ''}${pair ? f('Transfer', `${t.amt < 0 ? 'to' : 'from'} ${esc(acctOf(pair.acct).name)}`) : ''}${f('Came from', src ? esc(src.name) : 'Added by hand')}
    <div><small>Category</small><select class="csel" data-change="cat" data-id="${t.id}" aria-label="Category">${catOpts(t.cat)}</select></div>
    <div class="txa"><button class="btn sm" data-act="txedit" data-id="${t.id}">${svg(ICON.edit, 14)}Edit</button><button class="btn sm" data-act="payee" data-v="${esc(mkey(t.desc))}">All from this payee</button><button class="btn sm" data-act="txsplit" data-id="${t.id}">Split</button><button class="btn sm" data-act="cpy" data-id="${t.id}">Copy</button></div></div>`;
}
function renderTxRows() {
  const el = $('#txrows');
  if (!el) return;
  const a = txFiltered(),
    pages = Math.max(1, Math.ceil(a.length / S.limit));
  S.page = Math.max(0, Math.min(S.page, pages - 1));
  const off = S.page * S.limit,
    rows = a.slice(off, off + S.limit),
    c = sums(a);
  const inn = a.reduce((x, t) => x + (t.amt > 0 ? t.amt : 0), 0),
    out = a.reduce((x, t) => x - (t.amt < 0 ? t.amt : 0), 0),
    o = PQ(),
    say = sayQuery(o),
    src = S.fsrc && S.uploads.find(u => u.id === S.fsrc);
  $('#qsay').innerHTML =
    o.any || txFilterN()
      ? `<div class="qsay">${o.any ? `<span>${say.map(x => `<b>${esc(x)}</b>`).join(' · ')}</span>` : ''}${src ? `<span>From <b>${esc(src.name)}</b></span>` : ''}${o.any && !o.from && !o.to && !ownDates() ? '<span class="faint">across all dates</span>' : ''}<button class="btn sm link" data-act="fclear">Clear</button></div>`
      : '';
  $('#txsum').innerHTML =
    [
      ['Payments', a.length.toLocaleString('en-IN'), ''],
      ['Money in', money2(inn), 'in'],
      ['Money out', money2(out), 'out'],
      ['Counted as spending', money2(c.sp), '']
    ]
      .map(([l, v, k]) => `<div><span class="sl">${l}</span><b class="num ${k}">${v}</b></div>`)
      .join('') +
    `<div class="txx"><button class="btn sm" data-act="copytsv">Copy for Excel</button><button class="btn sm" data-act="dlcsv">Save as CSV</button></div>`;
  const arrow = k => (S.sort.k === k ? (S.sort.dir < 0 ? ' ↓' : ' ↑') : ''),
    dayT = {};
  if (S.sort.k === 'd')
    for (const t of rows) {
      const e = dayT[t.d] || (dayT[t.d] = { v: 0, n: 0 });
      e.v += t.amt;
      e.n++;
    }
  let last = '';
  el.innerHTML =
    `<div class="tx hd"><button data-act="sort" data-v="d">Date${arrow('d')}</button><span class="ac">Account</span><span class="ow">Person</span><span class="c">Category</span><button data-act="sort" data-v="a" class="r">Amount${arrow('a')}</button></div>` +
    (rows
      .map((t, i) => {
        let h = '';
        if (S.sort.k === 'd' && t.d !== last) {
          last = t.d;
          h = `<div class="txday"><b>${dt(t.d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</b>${dayT[t.d].n > 1 ? `<span class="num">${sgn(dayT[t.d].v)}</span>` : ''}</div>`;
        }
        return h + txRow(t, i);
      })
      .join('') ||
      `<div class="empty"><b>Nothing matches</b><p class="muted">${S.member !== 'all' ? `Only ${esc(memOf(S.member).name)} is shown. ` : ''}Try fewer words, or an amount such as 1,250.</p><button class="btn sm" data-act="fclear">Clear search and filters</button></div>`) +
    (a.length > S.limit
      ? `<div class="pager"><span class="muted">${(off + 1).toLocaleString('en-IN')}–${Math.min(off + S.limit, a.length).toLocaleString('en-IN')} of ${a.length.toLocaleString('en-IN')}</span><div class="pg"><button class="btn sm" data-act="pgprev" ${S.page <= 0 ? 'disabled' : ''}>‹ Prev</button><span>Page ${S.page + 1} of ${pages}</span><button class="btn sm" data-act="pgnext" ${S.page >= pages - 1 ? 'disabled' : ''}>Next ›</button></div><label class="muted">Per page <select class="csel" data-change="perpage" aria-label="Rows per page">${[25, 50, 100, 200].map(n => `<option ${n === S.limit ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>`
      : '');
}
function txRefresh() {
  S.page = 0;
  const f = $('#txf');
  if (f) {
    const q = $('#q'),
      pos = q && q.selectionStart,
      had = q && document.activeElement === q;
    f.innerHTML = txFilterUI();
    a11yFix(f);
    const n = $('#q');
    if (had && n) {
      n.focus();
      try {
        n.setSelectionRange(pos, pos);
      } catch (e) {}
    }
  }
  renderTxRows();
}
/** Opens Transactions showing exactly one thing. */
function gotoTx(o) {
  clearFilters();
  Object.assign(S, o);
  S.view = 'tx';
  render();
  scrollTo(0, 0);
}

/* ---------- add or edit a payment: who, which account or card, what, how much, in any currency ---------- */
function lastUsed() {
  try {
    return JSON.parse(localStorage.getItem('pf.last') || '{}');
  } catch (e) {
    return {};
  }
}
function payForm(p) {
  const l = lastUsed(),
    b = S.members[0].id;
  if (!S.ax || p) {
    const m = S.member !== 'all' ? S.member : S.members.some(x => x.id === l.m) ? l.m : b;
    S.ax = {
      type: 'out',
      amt: '',
      desc: '',
      d: today(),
      nt: '',
      cat: '',
      m,
      acct: S.accts.some(a => a.id === l.a && a.member === m) ? l.a : '',
      ...(p || {})
    };
  }
  const x = S.ax,
    ac = S.accts.filter(a => (!a.closed && a.sub !== 'PPF' && (x.type === 'mv' || a.member === x.m)) || a.id === x.acct);
  if (x.type !== 'mv' && !ac.some(a => a.id === x.acct)) x.acct = ac[0] ? ac[0].id : 'cash';
  const A0 = S.accts.find(a => a.id === x.acct),
    acu = acur(A0),
    cu = x.cur || acu,
    fx = cu !== acu,
    r = fx ? fxGuess(cu, acu, x.d) : 1,
    ch = x.chg || (fx && r && x.amt ? String(Math.round(x.amt * r * 100) / 100) : ''),
    auto = x.desc ? categorize(x.desc, x.type === 'in' ? 1 : -1) : '',
    shown = x.cat || auto,
    pop = topCatsOf(x.type);
  const chip = (act, v, on, t, s) =>
    `<button type="button" class="fchip" ${s ? `style="--c:${s}"` : ''} aria-pressed="${on}" data-act="${act}" data-v="${esc(v)}">${t}</button>`;
  modal(`<h2>${x.id ? 'Edit payment' : 'Add a payment'}</h2>
  <div class="segc big" role="group" aria-label="Type">${[['out', 'Spent'], ['in', 'Received'], ...(x.id ? [] : [['mv', 'Moved between accounts']])].map(([v, t]) => `<button type="button" class="${x.type === v ? 'on' : ''}" aria-pressed="${x.type === v}" data-act="axt" data-v="${v}">${t}</button>`).join('')}</div>
  <div class="amtrow"><label class="vh" for="tamt">Amount</label><input id="tamt" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" value="${esc(x.amt)}"><select id="tcur" data-change="axre" aria-label="Currency">${curOpts()
    .map(c => `<option ${c === cu ? 'selected' : ''}>${c}</option>`)
    .join('')}</select></div>
  ${fx ? `<div class="frm fxr"><div class="fld"><label for="tchg">Charged to the account, in ${acu}</label><input id="tchg" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(ch)}" placeholder="Amount on the statement"></div><p class="faint">${r ? `1 ${cu} = ${+r.toFixed(4)} ${acu}, your last rate. Correct the amount if the statement says otherwise.` : `No rate for ${cu} yet. Type what the account was charged; it is remembered.`}</p></div>` : ''}
  ${
    x.type === 'mv'
      ? `<div class="frm"><div class="fld"><label for="tacct">From</label>${sel(
          'tacct',
          ac.map(a => [a.id, a.name + ' · ' + memOf(a.member).name]),
          x.acct,
          'data-change="axre"'
        )}</div><div class="fld"><label for="tto">To</label>${sel(
          'tto',
          ac.filter(a => a.id !== x.acct).map(a => [a.id, a.name + ' · ' + memOf(a.member).name]),
          x.to
        )}</div></div>`
      : `${S.members.length > 1 ? `<div class="fg"><p class="fgl">Who</p><div class="chips">${S.members.map(m => chip('axm', m.id, m.id === x.m, esc(m.name), m.color)).join('')}</div></div>` : ''}
  <div class="fg"><p class="fgl">${x.type === 'in' ? 'Into' : 'Paid from'}</p><div class="chips">${ac.map(a => chip('axa', a.id, a.id === x.acct, `${svg(a.type === 'card' ? ICON.cards : ICON.bal, 14)}${esc(a.name)}`)).join('')}${ac.some(a => /^cash/i.test(a.name)) ? '' : chip('axa', 'cash', x.acct === 'cash', 'Cash')}<button type="button" class="fchip new" data-act="acctnew">+ New account or card</button></div></div>`
  }
  <div class="frm"><div class="fld full"><label for="tdesc">${x.type === 'mv' ? 'Description (optional)' : x.type === 'in' ? 'From whom, or what for' : 'Where, or what for'}</label><input id="tdesc" list="payees" autocomplete="off" placeholder="${x.type === 'mv' ? 'e.g. To savings' : 'e.g. Swiggy dinner'}" value="${esc(x.desc)}"><datalist id="payees">${payees()
    .map(k => `<option value="${esc(k)}">`)
    .join('')}</datalist></div>
  <div class="fld"><label for="tdate">Date</label><input id="tdate" type="date" value="${x.d}" max="${addDays(today(), 366)}"><span class="qd"><button type="button" class="btn sm link" data-act="axd" data-v="0">Today</button><button type="button" class="btn sm link" data-act="axd" data-v="1">Yesterday</button></span></div>
  <div class="fld"><label for="tnote">Note (optional)</label><input id="tnote" value="${esc(x.nt)}" placeholder="Shared with, reason, bill number"></div></div>
  ${x.type === 'mv' ? '' : `<div class="fg"><p class="fgl">Category</p><div class="chips" id="axc">${axCats(x, shown, pop, chip)}</div></div>`}
  <div class="acts">${x.id ? `<button class="btn danger" data-act="txdel" data-id="${x.id}">Delete</button>` : ''}<span class="grow"></span><button class="btn" data-act="close">Cancel</button>${x.id ? '' : '<button class="btn" data-act="txsave" data-v="more">Save and add another</button>'}<button class="btn primary" data-act="txsave">Save</button></div>`);
}
const axCats = (x, shown, pop, chip) =>
  [...new Set([shown, ...pop].filter(Boolean))]
    .slice(0, 8)
    .map(c => chip('axc', c, c === shown, esc(c) + (c === shown && !x.cat ? ' <small>suggested</small>' : ''), CC[c]))
    .join('') +
  `<select id="tcat" data-change="axcat" aria-label="Other category"><option value="">Other…</option>${CATS.map(([n]) => `<option>${esc(n)}</option>`).join('')}</select>`;
const axRead = () => {
  const x = S.ax;
  if (!x || !$('#tamt')) return;
  const g = i => $('#' + i) && $('#' + i).value;
  x.amt = g('tamt');
  x.desc = g('tdesc');
  x.d = g('tdate') || x.d;
  x.nt = g('tnote');
  x.cur = g('tcur');
  if ($('#tchg')) x.chg = g('tchg');
  if ($('#tacct')) {
    x.acct = g('tacct');
    x.to = g('tto');
  }
};
const fxGuess = (from, to, d) => {
  const a = rate(from, d),
    b = rate(to, d);
  return a != null && b ? a / b : null;
};
const topCats = memo(() => {
  const o = {},
    i = {};
  for (const t of S.tx.slice(-1500)) {
    const g = t.amt < 0 ? o : i;
    if (t.cat !== 'Other' && t.cat !== 'Transfers') g[t.cat] = (g[t.cat] || 0) + 1;
  }
  const f = (g, x) =>
    [
      ...new Set([
        ...Object.entries(g)
          .sort((a, b) => b[1] - a[1])
          .map(e => e[0]),
        ...x
      ])
    ].slice(0, 7);
  return { out: f(o, ['Dining', 'Groceries', 'Shopping', 'Transport', 'Housing']), in: f(i, ['Income', RECV]) };
});
{
  const t = topCats;
  var topCatsOf = ty => t()[ty === 'in' ? 'in' : 'out'];
}
const payees = memo(() =>
  merchants(S.tx.slice(-3000))
    .sort((a, b) => b.n - a.n)
    .slice(0, 60)
    .map(m => pretty(m.k))
);
function txSave(more) {
  axRead();
  const x = S.ax,
    amt = parseFloat(x.amt);
  if (!(amt > 0)) return toast('Enter an amount');
  if (x.type !== 'mv' && !String(x.desc || '').trim()) return toast('Say where, or what for');
  if (x.acct === 'cash') {
    const nm = S.members.length > 1 ? `Cash · ${memOf(x.m).name}` : 'Cash';
    let c = S.accts.find(a => a.name === nm && a.member === x.m);
    if (!c) {
      c = { id: uid(), name: nm, type: 'bank', member: x.m };
      S.accts.push(c);
    }
    x.acct = c.id;
  }
  const ac = acctOf(x.acct),
    acu = acur(ac),
    cu = x.cur || acu,
    fx = cu !== acu;
  let v = amt;
  if (fx) {
    v = parseFloat(x.chg);
    if (!(v > 0)) {
      const r = fxGuess(cu, acu, x.d);
      if (!r) return toast(`Enter what the account was charged in ${acu}`);
      v = amt * r;
    }
    if (acu === S.cur) E.setRate(S.rates, cu, x.d, Math.round((v / amt) * 1e6) / 1e6);
  }
  v = Math.round(v * 100) / 100;
  const o = {
    d: x.d,
    desc: String(x.desc || '').trim(),
    nt: String(x.nt || '').trim() || undefined,
    fx: fx ? { c: cu, a: amt } : undefined
  };
  if (x.type === 'mv') {
    const to = S.accts.find(a => a.id === x.to);
    if (!to || to.id === x.acct) return toast('Choose two different accounts');
    const r = fxGuess(acu, acur(to), x.d);
    if (!r) return toast('Set an exchange rate for these currencies first');
    const xf = uid(),
      desc = o.desc || `To ${to.name}`;
    S.tx.push(
      { id: uid(), ...o, desc, amt: -v, acct: x.acct, m: ac.member, cat: 'Transfers', xf, xo: 'Other' },
      {
        id: uid(),
        ...o,
        desc: o.desc || `From ${ac.name}`,
        amt: Math.round(v * r * 100) / 100,
        acct: to.id,
        m: to.member,
        cat: 'Transfers',
        xf,
        xo: RECV
      }
    );
  } else {
    const a = x.type === 'in' ? v : -v;
    o.amt = a;
    o.acct = x.acct;
    o.m = ac.member || x.m;
    if (x.id) {
      const t = S.tx.find(y => y.id === x.id);
      mark('edit');
      if (t.xf && (t.amt !== a || t.acct !== x.acct)) unlinkXf(t);
      if (x.cat) o.cat = x.cat;
      if (t.amt !== a) delete t.b;
      Object.assign(t, o);
    } else S.tx.push({ id: uid(), ...o, cat: x.cat || categorize(o.desc, a) });
  }
  try {
    localStorage.setItem('pf.last', JSON.stringify({ m: x.m, a: x.acct }));
  } catch (e) {}
  save();
  const keep = { type: x.type, m: x.m, acct: x.acct, to: x.to, d: x.d };
  S.ax = null;
  render();
  if (more) {
    payForm(keep);
    toast('Saved. Add the next one');
  } else {
    closeModal();
    toast(x.id ? 'Saved' : 'Added', x.id ? { undo: 1 } : null);
  }
}
