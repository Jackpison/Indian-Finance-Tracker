/* The Accounts and Cards pages. */
'use strict';

/* ---------- accounts ---------- */
function nwChart(el) {
  const s = nwSeries(0).slice(-60),
    N = s.length;
  if (N < 2) {
    el.innerHTML = '<p class="muted pad">Needs balances from two or more months. Import statements that list a balance.</p>';
    return;
  }
  const W = Math.max(300, el.clientWidth),
    H = W > 400 ? Math.max(300, el.clientHeight) : 240,
    m = { l: 56, r: 12, t: 12, b: 28 },
    hi = Math.max(...s.map(x => x.v + (x.iv || 0)), 1),
    lo = Math.min(0, ...s.map(x => x.v)),
    ax = axis(lo, hi),
    ymax = ax.max,
    ymin = ax.min,
    x = i => m.l + (i * (W - m.l - m.r)) / (N - 1),
    y = v => m.t + (H - m.t - m.b) * (1 - (v - ymin) / (ymax - ymin)),
    id = 'nw' + uid();
  let o = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bank balance by month"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--in)" stop-opacity=".28"/><stop offset="1" stop-color="var(--in)" stop-opacity="0"/></linearGradient></defs>`;
  o += gridY(ax.ticks, y, m.l, W - m.r);
  const P = s.map((e, i) => [x(i), y(e.v)]);
  o += `<path d="M${P[0][0]},${y(0)}L${P[0].join()}${mono(P)}L${P[N - 1][0]},${y(0)}Z" fill="url(#${id})"/><path d="M${P[0].join()}${mono(P)}" fill="none" stroke="var(--in)" stroke-width="2.4" stroke-linecap="round"/>`;
  const Q = s.map((e, i) => (e.iv == null ? null : [x(i), y(e.v + e.iv)])).filter(Boolean);
  if (Q.length > 1)
    o += `<path d="M${Q[0].join()}${mono(Q)}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/>`;
  else if (Q.length) o += `<circle cx="${Q[0][0]}" cy="${Q[0][1]}" r="4" fill="var(--accent)"/>`;
  o += `<g transform="translate(0,${H - 8})">${ticksX(
    s.map(e => e.k),
    W,
    m
  )}</g><line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}"/>`;
  const b = (W - m.l - m.r) / (N - 1);
  s.forEach((e, i) => {
    o += `<rect class="hit" data-x="${x(i)}" x="${x(i) - b / 2}" y="${m.t}" width="${b}" height="${H - m.t - m.b}" fill="transparent" data-tip="${esc(`<b>End of ${mFull(e.k)}</b><br>In the bank ${money(e.v)}${e.iv != null ? `<br>Investments ${money(e.iv)}` : ''}${e.known < e.of ? `<br>${e.known} of ${e.of} accounts known` : ''}`)}"/>`;
  });
  el.innerHTML = o + '</svg>';
}
const covKeys = n => {
  const b = bounds();
  if (!b) return [];
  const e = b.mx.slice(0, 7),
    f = addMonths(e, 1 - n);
  return monthKeys((f > b.mn.slice(0, 7) ? f : b.mn.slice(0, 7)) + '-01', b.mx);
};
const COV = {
  ok: ['Statement adds up', 'every row matches the running balance'],
  data: ['Has payments', 'no balance to prove it is complete'],
  quiet: ['Nothing happened', 'the balances on both sides agree'],
  gap: ['Missing', 'no payments and nothing explains why'],
  late: ['Not imported yet', 'after the last statement'],
  none: ['Before the first record', '']
};
const covLegend = () =>
  `<div class="legend covl">${['ok', 'data', 'quiet', 'gap', 'late'].map(k => `<span><i class="cv ${k}"></i>${COV[k][0]}</span>`).join('')}</div>`;
const covStrip = (a, ks) =>
  `<span class="cov" role="img" aria-label="Statement coverage">${E.coverage(a, TXA().get(a.id) || [], S.uploads, ks)
    .map(
      c => `<i class="cv ${c.s}" data-tip="${esc(`<b>${mFull(c.k)}</b><br>${COV[c.s][0]}${c.n ? ` · ${plur(c.n, 'payment')}` : ''}`)}"></i>`
    )
    .join('')}</span>`;
function balView() {
  const nw = netWorth();
  if (!S.accts.length && !S.hold.length)
    return empty(
      'No accounts yet',
      'They are created when you import a statement. You can also add one by hand.',
      '<button class="btn" data-act="acctnew">Add an account</button>'
    );
  const accs = nw.accs.filter(a => a.sub !== 'PPF'),
    bank = accs.filter(a => a.type !== 'card'),
    cs = accs.filter(a => a.type === 'card'),
    t0 = today(),
    fds = S.hold.filter(h => inMember(h) && h.type === 'FD / RD').sort((a, b) => ((a.maturity || '9') < (b.maturity || '9') ? -1 : 1)),
    ks = covKeys(12);
  const row = a => {
    const b = curBal(a),
      c = acur(a),
      old = a.balAsOf && daysBetween(a.balAsOf, t0) > 45;
    return `<div class="lr acr">${itile(ICON[a.type === 'card' ? 'cards' : 'bal'], memOf(a.member).color)}<button class="lm" data-act="acctx" data-id="${a.id}" title="Show its transactions"><span class="ln">${esc(a.name)}${c !== S.cur ? ` <span class="tg">${c}</span>` : ''}${a.closed ? ' <span class="tg">Closed</span>' : old ? ' <span class="tg warn">Old balance</span>' : ''}</span><span class="lsub">${ownTag(a.member)}${a.no ? ` ••${esc(a.no)} ·` : ''} ${a.balAsOf ? `as of ${fd(a.balAsOf)}` : 'no balance yet'}</span></button>${covStrip(a, ks)}<div class="lv">${b == null ? '' : `<span class="num ${b < 0 ? 'out' : ''}">${money2(b, c)}${c !== S.cur ? `<small>${rate(c) == null ? 'no rate yet' : '≈ ' + money(toHome(b, c))}</small>` : ''}</span>`}<button class="btn sm" data-act="setbal" data-id="${a.id}">${b == null ? 'Set balance' : 'Edit'}</button></div></div>`;
  };
  const noBal = l => l.filter(a => !a.closed && curBal(a) == null).length,
    wInv = nwSeries(0).some(x => x.iv != null);
  chart('ch-nw', nwChart);
  return `<div class="grid">${statCard('Net worth', money(nw.total), plur(nw.known, 'account') + ' with a balance', 'cIncome', 'var(--accent)')}${statCard('Bank balance', money(nw.cash), noBal(bank) ? `${plur(noBal(bank), 'account')} without a balance` : plur(bank.filter(a => !a.closed).length, 'account'), 'bal', 'var(--in)')}${statCard('Investments', money(nw.inv), plur(S.hold.filter(inMember).length, 'holding'), 'inv', '#9B6BFF')}${statCard('Owed on cards', money(Math.abs(nw.due)), noBal(cs) ? `${plur(noBal(cs), 'card')} without a balance` : nw.due ? 'still to pay' : 'none recorded', 'cards', '#F2994A', nw.due ? 'out' : '')}
   <section class="card s6"><div class="ch"><div><h2 class="h">Money over time</h2><div class="cs">Worked out backwards from your statements${wInv ? '. Investments join in from the month you started tracking them' : ''}</div></div><span class="legend"><span><i class="in"></i>In the bank</span>${wInv ? '<span><i class="acc"></i>With investments</span>' : ''}</span></div><div id="ch-nw" class="chart fill"></div></section>
   <section class="card s6">${balMatrix()}</section>
   <section class="card s12"><div class="ch"><div><h2 class="h">Bank accounts</h2><div class="cs">Closing balance of the latest statement plus anything after it. The squares are the last ${ks.length} months.</div></div><button class="btn sm" data-act="acctnew">+ Add account or card</button></div>${covLegend()}${bank.map(row).join('') || '<p class="muted">Import a bank statement to add accounts.</p>'}</section>
   ${cs.length ? `<section class="card s12"><div class="ch"><div><h2 class="h">Credit cards</h2><div class="cs">What you owe on each card</div></div><button class="btn sm link" data-act="view" data-v="cards">Open Cards</button></div>${cs.map(row).join('')}</section>` : ''}
   <section class="card s12"><div class="ch"><div><h2 class="h">Fixed deposits</h2><div class="cs">${fds.length ? `${fds.length} on record · ${money2(fds.reduce((x, h) => x + toHome(h.value, h.cur || S.cur), 0))} in total` : 'None found in your statements'}</div></div><button class="btn sm link" data-act="view" data-v="inv">Open Investments</button></div>
    ${fds
      .map(h => {
        const dl = h.maturity ? daysBetween(t0, h.maturity) : null,
          past = dl != null && dl < 0;
        return `<div class="lr acr">${holdTile(h.type)}<div class="lm"><span class="ln">${esc(h.name)} ${h.rate ? `<span class="tg ok">${h.rate}%</span>` : ''}${past ? ' <span class="tg warn">Past maturity</span>' : ''}</span><span class="lsub">${ownTag(h.m)} ${h.maturity ? `Matures ${fd(h.maturity)}${past ? ', still counted in your net worth' : ` · in ${dl} days`}` : 'No maturity date'}</span></div><div class="lv"><span class="num">${money2(h.value, h.cur)}</span>${past ? `<button class="btn sm" data-act="fdpaid" data-id="${h.id}">It was paid out</button>` : ''}<button class="btn sm" data-act="edithold" data-id="${h.id}">Edit</button></div></div>`;
      })
      .join('')}</section>
  </div>`;
}
function balMatrix() {
  const ms = S.members,
    bal = a => toHome(curBal(a) || 0, acur(a)),
    bankOf = m => S.accts.filter(a => a.member === m && a.type !== 'card' && a.sub !== 'PPF' && !a.closed).reduce((x, a) => x + bal(a), 0),
    dueOf = m => S.accts.filter(a => a.member === m && a.type === 'card' && !a.closed).reduce((x, a) => x + Math.min(0, bal(a)), 0),
    hOf = (m, t) =>
      HH()
        .filter(h => h.m === m && h.type === t)
        .reduce((x, h) => x + h.value, 0);
  const rows = [['Bank balance', m => bankOf(m.id)]];
  for (const [t] of HT) if (S.hold.some(h => h.type === t)) rows.push([t === 'FD / RD' ? 'Fixed deposits' : t, m => hOf(m.id, t)]);
  if (S.accts.some(a => a.type === 'card' && a.bal != null)) rows.push(['Owed on cards', m => dueOf(m.id)]);
  const tot = m => rows.reduce((x, r) => x + r[1](m), 0),
    cols = ms.length > 1,
    cell = v => `<td class="r num ${v < 0 ? 'out' : ''}">${v ? money(v) : '<span class="faint">—</span>'}</td>`;
  return `<div class="ch"><div><h2 class="h">Who has what</h2><div class="cs">Latest known values, in ${S.cur}</div></div></div><div class="scroll"><table class="tbl mtx"><thead><tr><th></th>${cols ? ms.map(m => `<th class="r"><span class="dot" style="--c:${m.color}"></span> ${esc(m.name)}</th>`).join('') : ''}<th class="r">Total</th></tr></thead><tbody>${rows.map(([l, f]) => `<tr><td>${esc(l)}</td>${cols ? ms.map(m => cell(f(m))).join('') : ''}${cell(ms.reduce((x, m) => x + f(m), 0))}</tr>`).join('')}<tr class="tot"><td>Net worth</td>${cols ? ms.map(m => cell(tot(m))).join('') : ''}${cell(ms.reduce((x, m) => x + tot(m), 0))}</tr></tbody></table></div>`;
}
/* ---- balances, each in its account's own currency ---- */
function curBal(a) {
  if (a.bal == null) return null;
  let b = a.bal;
  if (a.balAsOf) for (const t of TXA().get(a.id) || []) if (t.d > a.balAsOf) b += t.amt;
  return Math.round(b * 100) / 100;
}
function netWorth() {
  const accs = S.accts.filter(a => inMember({ m: a.member }));
  let cash = 0,
    due = 0,
    known = 0,
    unknown = 0;
  for (const a of accs) {
    if (a.sub === 'PPF' || a.closed) continue;
    const b = curBal(a);
    if (b == null) {
      unknown++;
      continue;
    }
    known++;
    const v = toHome(b, acur(a));
    if (a.type === 'card') due += Math.min(0, v);
    else cash += v;
  }
  const inv = HH()
    .filter(inMember)
    .reduce((x, h) => x + h.value, 0);
  return { cash, due, inv, total: cash + due + inv, known, unknown, accs };
}
/** One form for everything about an account or card. */
function acctForm(a, o = {}) {
  const nw = !(a && a.id);
  a = { type: 'bank', member: S.ax ? S.ax.m : S.member !== 'all' ? S.member : S.members[0].id, name: '', ...(a || {}), ...o };
  const b = nw ? null : curBal(a),
    c = a.cur || S.cur,
    card = a.type === 'card';
  S._af = a;
  modal(`<h2>${nw ? 'Add an account or card' : esc(a.name)}</h2><p class="sub">Imports keep the balance up to date. What you type here is used until a newer statement arrives.</p><div class="frm">
  <div class="fld"><label for="sbt">Type</label>${sel(
    'sbt',
    [
      ['bank', 'Bank account or cash'],
      ['card', 'Credit card']
    ],
    a.type,
    'data-change="sbre"'
  )}</div><div class="fld"><label for="sbm">Owner</label>${sel('sbm', memberOpts(), a.member)}</div>
  <div class="fld full"><label for="sbn">Name</label><input id="sbn" value="${esc(a.name)}" placeholder="${card ? 'e.g. HDFC Regalia' : 'e.g. HDFC Savings'}"></div>
  <div class="fld"><label for="sbb">Bank</label><input id="sbb" value="${esc(a.bank || '')}" placeholder="e.g. ICICI"></div><div class="fld"><label for="sbno">Last 4 digits</label><input id="sbno" inputmode="numeric" maxlength="4" value="${esc(a.no || '')}" placeholder="Matches statements to it"></div>
  <div class="fld"><label for="sbc2">Currency</label>${sel('sbc2', curOpts(), c, 'data-change="sbre"')}</div>${c !== S.cur ? `<div class="fld"><label for="sbr">1 ${c} in ${S.cur}</label><input id="sbr" type="number" step="any" min="0" inputmode="decimal" value="${rate(c) || ''}" placeholder="Today's rate"></div>` : ''}
  <div class="fld"><label for="sbv">${card ? 'Amount owed now' : 'Balance'} (${c})</label><input id="sbv" inputmode="decimal" value="${b == null ? '' : card ? Math.abs(b) : b}" placeholder="Leave empty if unknown"></div><div class="fld"><label for="sbd">As of</label><input id="sbd" type="date" value="${today()}"></div>
  ${card ? `<div class="fld"><label for="sbl">Credit limit</label><input id="sbl" type="number" min="0" inputmode="decimal" value="${a.limit || ''}"></div><div class="fld"><label for="sbdue">Payment due on day</label><input id="sbdue" type="number" min="1" max="31" value="${a.due || ''}" placeholder="1 to 31"></div>` : ''}
  ${nw ? '' : `<div class="fld full"><label class="chk"><input type="checkbox" id="sbc" ${a.closed ? 'checked' : ''}> This account is closed. Keep its history but leave it out of net worth.</label></div>`}</div>
  <div class="acts">${nw ? '' : `<button class="btn danger" data-act="acctdel" data-id="${a.id}">Delete</button>`}<span class="grow"></span><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="sbsave" data-id="${a.id || ''}">Save</button></div>`);
}
function acctSave(id) {
  const g = i => ($('#' + i) ? String($('#' + i).value).trim() : ''),
    v = parseFloat(g('sbv').replace(/,/g, '')),
    name = g('sbn'),
    nb = canonBank(g('sbb')),
    nm = g('sbm'),
    c = g('sbc2'),
    type = g('sbt');
  let a = S.accts.find(x => x.id === id);
  const nw = !a;
  if (!name && !nb) return toast('Give it a name');
  if (c !== S.cur) {
    const r = parseFloat(g('sbr'));
    if (!(r > 0)) return toast(`Enter how much 1 ${c} is worth in ${S.cur}`);
    if (r !== rate(c)) E.setRate(S.rates, c, today(), r);
  }
  if (nw) {
    a = { id: uid() };
    S.accts.push(a);
  }
  const before = nw ? null : curBal(a);
  Object.assign(a, {
    name: name || `${nb} ${type === 'card' ? 'Card' : 'Savings'}`,
    type,
    cur: c === S.cur ? undefined : c,
    no: g('sbno').replace(/\D/g, '').slice(-4) || undefined
  });
  if (type === 'card') {
    a.limit = +g('sbl') || undefined;
    const d = Math.round(+g('sbdue'));
    a.due = d >= 1 && d <= 31 ? d : undefined;
  }
  if (isFinite(v)) {
    const n = type === 'card' ? -Math.abs(v) : v;
    if (before == null || Math.abs(n - before) > 0.004) {
      a.bal = n;
      a.balAsOf = g('sbd') || today();
      a.balSrc = 'me';
    }
  }
  if ($('#sbc')) a.closed = $('#sbc').checked || undefined;
  if (nb !== (a.bank || '')) {
    if (a.bank && nb && !nw) renameBank(a.bank, nb, a.member);
    else a.bank = nb || undefined;
  }
  if (nm !== a.member) {
    for (const t of S.tx) if (t.acct === a.id) t.m = nm;
    a.member = nm;
  }
  repairData();
  save();
  render();
  if (S.ax && nw) {
    S.ax.m = a.member;
    S.ax.acct = a.id;
    payForm();
  } else if (S.imp && nw) {
    S.imp.acct = a.id;
    showImport();
  } else closeModal();
  toast('Saved');
}

/* ---------- cards ---------- */
function cards() {
  const cs = S.accts.filter(a => a.type === 'card' && !a.closed && inMember({ m: a.member })),
    rg = getRange();
  if (!cs.length)
    return empty(
      'No credit cards yet',
      'Import a card statement (PDF, Excel or CSV). The card number, limit, amount due and due date are read from it when it prints them.',
      '<button class="btn" data-act="acctnew" data-v="card">Add a card by hand</button>'
    );
  const by = new Map();
  if (rg) for (const t of HTX()) if (cs.some(c => c.id === t.acct)) (by.get(t.acct) || by.set(t.acct, []).get(t.acct)).push(t);
  const L = cs.map(c => {
    const a = by.get(c.id) || [],
      b = curBal(c),
      owed = b == null ? null : Math.max(0, -toHome(b, acur(c)));
    return {
      c,
      cur: rg ? within(a, rg.from, rg.end) : [],
      prv: rg && rg.prevOk ? within(a, rg.pf, rg.pt) : [],
      owed,
      lim: c.limit ? toHome(c.limit, acur(c)) : 0,
      due:
        c.dueOn && c.dueOn >= today()
          ? { d: c.dueOn, n: daysBetween(today(), c.dueOn) }
          : c.due
            ? (n => ({ d: iso(n.date), n: n.days }))(nextDue(c.due))
            : null
    };
  });
  const T = L.reduce((a, x) => a + sums(x.cur).sp, 0),
    Tp = L.reduce((a, x) => a + sums(x.prv).sp, 0),
    ow = L.filter(x => x.owed != null).reduce((a, x) => a + x.owed, 0),
    lim = L.filter(x => x.lim && x.owed != null),
    lt = lim.reduce((a, x) => a + x.lim, 0),
    lu = lim.reduce((a, x) => a + x.owed, 0),
    nd = L.filter(x => x.due).sort((a, b) => a.due.n - b.due.n)[0];
  return `<div class="grid">${statCard('Spent on cards', money(T), rg ? delta(T, Tp, false, rg) : '', 'cShopping', 'var(--out)')}${statCard('Owed now', money(ow), `<span>${plur(L.filter(x => x.owed != null).length, 'card')} with a balance</span>`, 'cards', '#F2994A')}${statCard('Limit used', lt ? pc(lu, lt) + '%' : '—', `<span>${lt ? `${compact(lu)} of ${compact(lt)}. Under 30% is good for your credit score` : 'Add limits to see this'}</span>`, 'cFees', '#9B6BFF')}${statCard('Next payment', nd ? fd(nd.due.d, false) : '—', `<span>${nd ? esc(nd.c.name) + ' · ' + dueTxt(nd.due.n) : 'Set a due day on a card'}</span>`, 'cal')}
   ${L.map(({ c, cur, prv, owed, lim, due }) => {
     const sp = sums(cur).sp,
       cats = byCat(cur).slice(0, 5),
       mx = cats[0] ? cats[0][1] : 1,
       u = lim && owed != null ? pc(owed, lim) : null;
     return `<section class="card s6"><div class="ch"><div><h2 class="h">${esc(c.name)}</h2><div class="cs">${ownTag(c.member)}${c.no ? ` ••${esc(c.no)}` : ''}</div></div><button class="btn sm" data-act="setbal" data-id="${c.id}">Edit</button></div>
     <div class="cnum"><div><span class="sl">Spent</span><b class="num">${money(sp)}</b>${rg ? `<span class="ss">${delta(sp, sums(prv).sp, false, rg)}</span>` : ''}</div><div><span class="sl">Owed now</span><b class="num">${owed == null ? '—' : money(owed)}</b>${owed == null ? '<span class="ss"><span>Import a statement or set it</span></span>' : ''}</div></div>
     ${u != null ? `<div class="prog" style="--c:var(--${u > 70 ? 'out' : u > 30 ? 'warn' : 'in'})"><i style="width:${Math.min(100, u)}%"></i></div><p class="faint">${u}% of the ${compact(lim)} limit used</p>` : ''}
     <div class="duerow"><span>${due ? `Payment due ${fd(due.d, false)}${c.dueAmt && c.dueOn === due.d ? ` · ${money2(c.dueAmt, acur(c))}` : ''}` : 'No due day set'}</span>${due ? `<span class="tg ${due.n <= 5 ? 'warn' : ''}">${dueTxt(due.n)}</span>` : `<button class="btn sm link" data-act="setbal" data-id="${c.id}">Set it</button>`}</div>
     <div class="rows">${cats.map(([n, v]) => `<button class="crow one fix" data-act="cardcat" data-id="${c.id}" data-v="${esc(n)}">${catTile(n, 'xs')}<span class="nm">${esc(n)}</span><span class="cbar" style="--c:${CC[n]}"><i style="width:${(v / mx) * 100}%"></i></span><span class="num">${money(v)}</span></button>`).join('') || '<p class="muted">No spending in this period.</p>'}</div></section>`;
   }).join('')}</div>`;
}
const dueTxt = n => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days');
