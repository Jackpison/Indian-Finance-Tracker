/* Imports that know their layout: bank PDFs with accounts, and fund statements. */
'use strict';

/* ---------- a fund statement (CAMS or KFintech): every payment into and out of each fund ---------- */
const fundName = f => `${f.name} ••${f.folio.replace(/\D/g, '').slice(-4)}`,
  fundKey = f => (f.isin || f.name.toLowerCase()) + '|' + f.folio;
const fundWords = n =>
  String(n)
    .toLowerCase()
    .replace(/••\d+/, '')
    .split(/[^a-z0-9]+/)
    .filter(w => w.length > 1 && !/^(fund|plan|growth|direct|regular|option|the|of|mf|mutual)$/.test(w));
/** The holding a fund belongs to: the same fund and folio, or one you typed in yourself whose every word is in the fund's name. */
function fundMatch(f, mem, used) {
  const k = fundKey(f),
    own = S.hold.filter(h => h.m === mem && h.type === 'Mutual Funds' && !used.has(h.id)),
    e = own.find(h => h.key === k);
  if (e) return e;
  const w = new Set(fundWords(f.name));
  return f.units
    ? own.find(h => {
        const l = fundWords(h.name);
        return !h.key && l.length > 1 && l.every(x => w.has(x));
      })
    : undefined;
}
function fundDialog() {
  const i = S.imp,
    c = i.cas,
    F = c.funds,
    bad = F.filter(f => !f.ok),
    live = F.filter(f => f.units),
    part = F.filter(f => f.open > 0),
    mem = i.mem ?? (S.member !== 'all' ? S.member : ownerByName(c.who) || (S.members.length === 1 ? S.members[0].id : '')),
    used = new Set(),
    rep = new Map();
  if (mem)
    for (const f of F) {
      const e = fundMatch(f, mem, used);
      if (e) {
        used.add(e.id);
        rep.set(f, e);
      }
    }
  modal(
    `${impHead(i, `Fund statement${c.from ? `, ${fspan(c.from, c.to)}` : ''}. Read on this device. Nothing is uploaded.`)}
  <div class="frm"><div class="fld"><label for="imem">Owner</label>${sel('imem', stmtOwnerOpts(), mem, 'data-change="fundmem"')}</div></div>${c.who ? `<p class="faint">The statement is in the name of ${esc(c.who)}. Check the owner above.</p>` : ''}
  ${factL([
    [
      'info',
      `<b>${plur(live.length, 'fund')}</b> worth ${money(live.reduce((a, f) => a + (f.value || 0), 0))}${F.length > live.length ? `, and ${F.length - live.length} sold completely, kept for the tax page` : ''}`
    ],
    bad.length
      ? [
          'warn',
          `The units of ${plur(bad.length, 'fund')} do not add up. Check ${bad.length === 1 ? 'it' : 'them'} below. ${bad.length === 1 ? 'It gets' : 'They get'} no yearly return.`
        ]
      : ['ok', 'Units add up on every row and at the end of every fund'],
    part.length && [
      'info',
      `${plur(part.length, 'fund')} already had units before this statement starts. For a yearly return, ask for a statement from the first purchase.`
    ],
    rep.size && ['info', `${plur(rep.size, 'investment')} you already have ${rep.size === 1 ? 'is' : 'are'} updated, not added again`]
  ])}
  <div class="scroll prev"><table class="tbl"><thead><tr><th>Fund</th><th class="r">Units</th><th class="r">Worth</th><th class="r">Rows</th></tr></thead><tbody>${F.slice(
    0,
    150
  )
    .map(
      f =>
        `<tr><td>${esc(f.name)}<small>folio ••${esc(f.folio.replace(/\D/g, '').slice(-4))}${rep.has(f) ? ` · updates ${esc(rep.get(f).name)}` : ''}${f.ok ? '' : ' · <span class="out">does not add up</span>'}</small></td><td class="r num">${f.units.toFixed(3)}</td><td class="r num">${f.value == null ? '—' : money(f.value)}</td><td class="r num">${f.fl.length}</td></tr>`
    )
    .join('')}</tbody></table></div>
  <div class="acts sticky"><span class="grow"></span><button class="btn" data-act="impcancel">Skip</button><button class="btn primary" data-act="fundgo">Import ${plur(F.length, 'fund')}</button></div>`,
    'wide'
  );
}
function doFund() {
  const i = S.imp,
    c = i.cas,
    mem = $('#imem').value;
  if (!mem) return toast('Choose who this statement belongs to');
  mark(`import of ${i.name}`);
  const src = uid(),
    used = new Set(),
    d0 = t => t.reduce((m, x) => (x.d < m ? x.d : m), '9999'),
    d1 = t => t.reduce((m, x) => (x.d > m ? x.d : m), '0000');
  let a = 0,
    u = 0,
    rows = 0;
  for (const f of c.funds) {
    let h = fundMatch(f, mem, used);
    const from = c.from || d0(f.fl),
      to = c.to || d1(f.fl);
    if (!h) {
      h = { id: uid(), m: mem, type: 'Mutual Funds', invested: 0, value: 0, src };
      S.hold.push(h);
      a++;
    } else u++;
    used.add(h.id);
    Object.assign(h, { name: fundName(f), key: fundKey(f), cur: S.cur === 'INR' ? undefined : 'INR' });
    h.fl = E.mergeFl(
      h.fl,
      f.fl.map(x => ({ ...x, s: src })),
      from,
      to
    );
    rows += f.fl.length;
    if (!h.asof || h.units == null || (f.asof || to) >= h.asof) {
      Object.assign(h, { units: f.units, nav: f.nav ?? undefined, asof: f.asof || to, vs: src, bad: f.ok ? undefined : 1 });
      if (f.value != null) h.value = f.value;
      const open = E.lots(h).open.reduce((n, l) => n + l.a, 0);
      h.invested = Math.round((f.cost ?? (E.flWhole(h) ? open : h.invested || open)) * 100) / 100;
    }
  }
  S.uploads.unshift({
    id: src,
    name: i.name,
    kind: 'fund',
    at: Date.now(),
    hash: i.hash,
    added: a,
    updated: u,
    total: c.funds.length,
    rows,
    from: c.from || undefined,
    to: c.to || undefined
  });
  save();
  toast(`${plur(a, 'fund')} added, ${u} updated`, { undo: 1 });
  S.view = 'inv';
  nextImportOrRender();
}
/** Takes the rows of one import out of the funds. A fund other statements also describe stays, with the units they explain. */
function dropFundRows(id) {
  for (const h of S.hold.filter(h => h.fl)) {
    const had = h.fl.some(x => x.s === id);
    if (!had && h.vs !== id) continue;
    h.fl = h.fl.filter(x => x.s !== id);
    if (h.src === id) {
      const o = h.fl.find(x => x.s);
      if (!o) continue;
      h.src = o.s;
    }
    if (h.vs === id && h.units != null) {
      h.units = Math.round(h.fl.reduce((n, x) => n + (x.u || 0), 0) * 1e3) / 1e3;
      if (h.nav) h.value = Math.round(h.units * h.nav * 100) / 100;
      h.invested = Math.round(E.lots(h).open.reduce((n, l) => n + l.a, 0));
      h.vs = h.src;
    }
  }
}

/* ---------- bank statements read by column position (see js/statement.js) ---------- */
const sLabel = (st, s) => `${st.bank || 'Bank'} ${s.type} ••${String(s.number || '').slice(-4) || '----'}`.replace(' ••----', '');
const findAcct = (no, bank) =>
  no && S.accts.find(a => a.no === String(no).slice(-4) && (!a.bank || !bank || a.bank.toLowerCase() === bank.toLowerCase()));
function stmtCat(sec, t) {
  if (sec.type === 'PPF') return t.amt > 0 && /int/i.test(t.desc) ? 'Income' : 'Transfers';
  return categorize(t.desc, t.amt);
}
const secRows = s => s.rows.map(r => ({ d: r.d, desc: r.desc, amt: r.amt, ...(r.bal != null ? { b: r.bal } : {}) }));
function stmtHolds(st) {
  return st.holdings.map(h => {
    const l4 = String(h.number).slice(-4),
      b = st.bank || 'Bank';
    if (h.kind === 'FD')
      return {
        name: `${b} FD ••${l4}`,
        type: 'FD / RD',
        invested: Math.round(h.invested),
        value: Math.round(h.value),
        maturity: h.maturity || undefined,
        rate: h.rate
      };
    const sec = st.sections.find(x => x.number === h.number),
      last = sec && sec.rows.length ? sec.rows[sec.rows.length - 1].d : null,
      fy = last ? fyStart(+last.slice(0, 4), +last.slice(5, 7)) : null;
    const dep =
      sec && fy != null
        ? sec.rows
            .filter(r => r.amt > 0 && !/int/i.test(r.desc) && fyStart(+r.d.slice(0, 4), +r.d.slice(5, 7)) === fy)
            .reduce((a, r) => a + r.amt, 0)
        : undefined;
    return { name: `${b} PPF ••${l4}`, type: 'PPF', invested: h.invested, value: h.value, fy: dep };
  });
}
/* Who a statement belongs to: the person selected on screen, else the owner of an account we already know, else ask. */
function stmtOwner(st) {
  if (S.member !== 'all') return S.member;
  for (const s of st.sections) {
    const a = findAcct(s.number, st.bank);
    if (a && a.member) return a.member;
  }
  return S.members.length === 1 ? S.members[0].id : '';
}
const stmtOwnerOpts = () => (S.members.length > 1 ? [['', 'Choose a person…'], ...memberOpts()] : memberOpts());
function stmtDialog() {
  const i = S.imp,
    st = i.stmt,
    prior = priorOf(i);
  i.pick = i.pick || st.sections.map(() => true);
  if (i.hold == null) i.hold = true;
  const holds = stmtHolds(st);
  const card = (s, n) => {
    const a = findAcct(s.number, st.bank),
      rows = secRows(s),
      inn = rows.reduce((x, r) => x + (r.amt > 0 ? r.amt : 0), 0),
      out = rows.reduce((x, r) => x - (r.amt < 0 ? r.amt : 0), 0),
      c = s.check,
      good = proven(s),
      dup = a ? E.planImport(TXA().get(a.id) || [], rows).filter(r => r.st !== 'new').length : 0,
      j = joinTxt(a, { usable: s.opening != null, opening: s.opening }, rows[0].d);
    return `<label class="pickc"><input type="checkbox" data-change="stpick" data-n="${n}" ${i.pick[n] ? 'checked' : ''}><div><b>${esc(sLabel(st, s))}</b> ${a ? `<span class="tg">goes into ${esc(a.name)}</span>` : '<span class="tg ok">new account</span>'}
     ${factL([['info', `<b>${plur(rows.length, 'payment')}</b>, ${fspan(rows[0].d, rows[rows.length - 1].d)} · <span class="in">${money(inn)} in</span> · <span class="out">${money(out)} out</span>`], dup && ['info', `${dup === rows.length ? 'All' : dup} already imported, so ${dup === rows.length ? 'nothing is added twice' : `only ${rows.length - dup} are new`}`], good ? ['ok', `Every row matches the running balance${c.totalsMatch ? ' and the statement totals' : ''}${s.closing != null ? `. Closing balance <b>${money2(s.closing)}</b>` : ''}`] : ['warn', c.missed ? `${plur(c.missed, 'line')} in the file look like payments but could not be read. Compare with the file after importing.` : c.mismatched ? `${plur(c.mismatched, 'row')} do not match the running balance. Check the transactions after importing.` : 'The payments do not add up to the totals in the file. Something may be missing.'], j, s.type === 'PPF' && ['info', 'Investment account: deposits count as transfers and interest as income, so nothing is counted twice.']])}</div></label>`;
  };
  modal(
    `${impHead(i, `${esc(st.bank || 'Bank')} statement with ${plur(st.sections.length, 'account')}. Read on this device. Nothing is uploaded.`)}
  <div class="frm"><div class="fld"><label for="imem">Belongs to</label>${sel('imem', stmtOwnerOpts(), i.mem || stmtOwner(st))}</div><div class="fld"><label for="ibank">Bank</label><input id="ibank" value="${esc(st.bank || '')}" data-change="stbank" placeholder="e.g. ICICI" autocomplete="off">${i.bankHint ? `<small class="${st.bankSure ? 'faint' : 'out'}">${esc(i.bankHint)}</small>` : ''}</div></div>
  ${prior ? factL([['info', priorTxt(prior)]]) : ''}${st.sections.map(card).join('')}
  ${holds.length ? `<label class="pickc"><input type="checkbox" data-change="sthold" ${i.hold ? 'checked' : ''}><div><b>Update investments</b><p class="muted">${plur(holds.filter(h => h.type === 'FD / RD').length, 'fixed deposit')} and ${holds.filter(h => h.type === 'PPF').length} PPF, worth ${money(holds.reduce((a, h) => a + h.value, 0))}. Deposits this statement no longer lists are treated as closed.</p></div></label>` : ''}
  <div class="acts sticky"><span class="grow"></span><button class="btn" data-act="impcancel">Skip</button><button class="btn primary" data-act="stmtgo">Import</button></div>`,
    'wide'
  );
}
/* A statement counts as complete only when its own balances and totals say so and no line was left unread. */
const proven = s => !s.check.missed && s.check.mismatched === 0 && s.check.closingMatch !== false && s.check.totalsMatch !== false;
/* ---- statement holdings: a newer statement replaces older FD/PPF lists ---- */
const isStmHold = h => h.stm || / (FD|PPF) ••\d{4}$/.test(h.name);
function reconcileHolds(st, mem, asof, src) {
  const bank = st.bank || 'Bank',
    nh = stmtHolds(st),
    res = { n: 0, removed: 0, kept: 0 };
  const mine = S.hold.filter(h => h.m === mem && isStmHold(h) && h.name.toLowerCase().startsWith(bank.toLowerCase() + ' '));
  if (mine.some(h => h.asof && h.asof > asof)) {
    res.kept = 1;
    return res;
  }
  const keep = new Set(nh.map(h => h.name.toLowerCase()));
  if (st.fdListed || nh.some(h => h.type === 'FD / RD')) {
    const gone = mine.filter(h => h.type === 'FD / RD' && !keep.has(h.name.toLowerCase()));
    if (gone.length) {
      const ids = new Set(gone.map(h => h.id));
      S.hold = S.hold.filter(h => !ids.has(h.id));
      res.removed = gone.length;
    }
  }
  for (const h of nh) {
    const e = S.hold.find(x => x.name.toLowerCase() === h.name.toLowerCase() && x.m === mem);
    const rec = { ...h, stm: true, bank, asof };
    if (e) Object.assign(e, rec);
    else S.hold.push({ id: uid(), m: mem, ...rec, src });
    res.n++;
  }
  return res;
}
function doStmt() {
  const i = S.imp,
    st = i.stmt,
    mem = $('#imem').value;
  if (!mem) return toast('Choose who this statement belongs to');
  for (const [n, s] of st.sections.entries()) {
    if (!i.pick[n]) continue;
    const ex = findAcct(s.number, st.bank);
    if (ex && ex.member && ex.member !== mem)
      return toast(
        `Account ••${String(s.number).slice(-4)} is already recorded under ${memOf(ex.member).name}. Choose ${memOf(ex.member).name}, or change its owner on the Accounts page first.`
      );
  }
  mark(`import of ${i.name}`);
  const src = uid(),
    ids = [];
  let added = 0,
    dup = 0,
    total = 0,
    from = '9999',
    to = '0000',
    ok = 1;
  st.sections.forEach((s, n) => {
    if (!i.pick[n]) return;
    let a = findAcct(s.number, st.bank);
    const rows = secRows(s);
    if (!a) {
      a = {
        id: uid(),
        name: sLabel(st, s),
        type: 'bank',
        member: mem,
        no: String(s.number || '').slice(-4) || undefined,
        bank: st.bank || undefined,
        src
      };
      S.accts.push(a);
    }
    ids.push(a.id);
    if (s.type === 'PPF') a.sub = 'PPF';
    const ds = rows.map(r => r.d).sort(),
      f = ds[0],
      t = ds[ds.length - 1],
      v = proven(s);
    if (!v) ok = 0;
    const r = addRows(
      i,
      a,
      E.planImport(
        S.tx.filter(x => x.acct === a.id),
        rows
      ),
      x => x.st === 'new',
      src,
      x => stmtCat(s, x)
    );
    added += r.added;
    dup += r.dup;
    total += rows.length;
    if (f) {
      if (f < from) from = f;
      if (t > to) to = t;
      if (s.opening != null && s.closing != null) addProof(a, { f, t, o: s.opening, c: s.closing, v: v ? 1 : 0, src });
      setBal(a, s.closing, t, src);
    }
  });
  const hr = i.hold ? reconcileHolds(st, mem, to !== '0000' ? to : today(), src) : { n: 0, removed: 0, kept: 0 };
  S.uploads.unshift({
    id: src,
    name: i.name,
    kind: 'tx',
    at: Date.now(),
    hash: i.hash,
    acct: ids[0],
    accts: ids,
    added,
    dup,
    total,
    from: total ? from : undefined,
    to: total ? to : undefined,
    holds: hr.n || undefined,
    ok
  });
  const xm = matchTransfers();
  finishImport({
    where: ids.length === 1 ? acctOf(ids[0]).name : `${st.bank || 'Bank'} statement, ${plur(ids.length, 'account')}`,
    from: total ? from : '',
    to,
    added,
    dup,
    holds: hr.n,
    removed: hr.removed,
    kept: hr.kept,
    xm,
    src,
    proof: ok && total ? 'every row matches the running balance' : ''
  });
}
function doHold() {
  const i = S.imp,
    mem = $('#imem').value;
  mark(`import of ${i.name}`);
  let a = 0,
    u = 0;
  const src = uid();
  for (const h of i.holds) {
    const e = S.hold.find(x => x.name.toLowerCase() === h.name.toLowerCase() && x.m === mem);
    if (e) {
      e.invested = h.invested;
      e.value = h.value;
      e.asof = h.asof || today();
      u++;
    } else {
      S.hold.push({ id: uid(), m: mem, ...h, src });
      a++;
    }
  }
  S.uploads.unshift({ id: src, name: i.name, kind: 'hold', at: Date.now(), hash: i.hash, added: a, updated: u, total: i.holds.length });
  save();
  toast(`${a} added, ${u} updated`, { undo: 1 });
  S.view = 'inv';
  nextImportOrRender();
}
function nextImportOrRender() {
  S.imp = null;
  if (S.queue.length) {
    render();
    nextImport();
  } else {
    S.qn = S.qi = 0;
    closeModal();
    render();
  }
}
/** Takes an import back out: its payments, the proof and balance that came from it, and accounts or deposits only it created. */
function removeImport(id) {
  const u = S.uploads.find(x => x.id === id),
    n = S.tx.filter(t => t.src === id).length;
  mark(`removal of ${u ? u.name : 'an import'}`);
  dropFundRows(id);
  S.tx = S.tx.filter(t => t.src !== id);
  S.hold = S.hold.filter(h => h.src !== id);
  for (const a of S.accts) {
    const had = (a.st || []).some(s => s.src === id);
    if (had) a.st = a.st.filter(s => s.src !== id);
    if (a.balSrc === id) {
      const s = (a.st || [])[(a.st || []).length - 1];
      if (s) {
        a.bal = s.c;
        a.balAsOf = s.t;
        a.balSrc = s.src;
      } else {
        delete a.bal;
        delete a.balAsOf;
        delete a.balSrc;
      }
    }
  }
  const used = new Set(S.tx.map(t => t.acct));
  S.accts = S.accts.filter(a => !(a.src === id && !used.has(a.id) && a.bal == null));
  fixXf();
  S.uploads = S.uploads.filter(x => x.id !== id);
  if (S._last && S._last.src === id) S._last = null;
  save();
  render();
  toast(`Removed ${n} transactions`, { undo: 1 });
}
