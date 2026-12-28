/* Every button and field, keyboard, theme, start-up. Loaded last. */
'use strict';

/* ---------- events ---------- */
const A = {
  bkfix() {
    const f = String($('#bkfrom').value || '').trim(),
      t = String($('#bkto').value || '')
        .trim()
        .toUpperCase();
    if (!f || !t) return toast('Type the wrong bank name and the right one');
    mark('renaming a bank');
    const n = renameBank(f, t, null);
    if (!n) return toast('No account or deposit uses "' + f + '"');
    repairData();
    save();
    render();
    toast(`Renamed ${n} item${n > 1 ? 's' : ''} to ${t}`);
  },
  bksnooze() {
    bk.snooze = Date.now() + 7 * 864e5;
    saveMeta();
    render();
  },
  xfind() {
    const n = matchTransfers();
    save();
    render();
    toast(n ? `Matched ${n} transfer${n > 1 ? 's' : ''}` : 'No new transfers found');
    S.view === 'settings' && settings('data');
  },
  xfundo() {
    for (const t of S.tx.filter(t => t.xf)) unlinkXf(t);
    for (const t of S.tx) if (t.xn) delete t.xn;
    save();
    render();
    toast('Transfer links removed');
    S.view === 'settings' && settings('data');
  },
  txsplit(e) {
    const t = S.tx.find(x => x.id === e.dataset.id);
    if (!t) return;
    if (t.xf) return toast('Unlink this transfer first');
    const o = CATS.filter(([n]) => n !== t.cat);
    modal(
      `<h2>Split payment</h2><p class="sub">${esc(t.desc)} · ${money(Math.abs(t.amt), 2)}. Move part of it to another category; the rest stays here.</p><div class="frm"><div class="fld"><label for="spa">Amount to move</label><input id="spa" type="number" min="0.01" step="0.01" inputmode="decimal"></div><div class="fld"><label for="spc">Category</label><select id="spc">${o.map(([n]) => `<option>${esc(n)}</option>`).join('')}</select></div></div><div class="acts"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="spgo" data-id="${t.id}">Split</button></div>`
    );
  },
  spgo(e) {
    const t = S.tx.find(x => x.id === e.dataset.id),
      v = Math.round(parseFloat($('#spa').value) * 100) / 100,
      tot = Math.abs(t.amt);
    if (!isFinite(v) || v <= 0 || v >= tot) return toast('Enter an amount smaller than ' + money(tot, 2));
    mark('split');
    const sg = t.amt < 0 ? -1 : 1;
    t.amt = (Math.round((tot - v) * 100) / 100) * sg;
    S.tx.push({
      ...t,
      id: uid(),
      amt: v * sg,
      cat: $('#spc').value,
      desc: t.desc + ' (split)',
      xf: undefined,
      xn: undefined,
      b: undefined,
      nd: 1
    });
    save();
    closeModal();
    render();
    toast('Payment split', { undo: 1 });
  },
  updcheck() {
    updCall('check');
  },
  updtidy() {
    updCall('tidy');
  },
  opendl() {
    if (DESK) DESK.openReleases();
  },
  srvsave() {
    const v = ($('#srvurl') || {}).value || '';
    const r = DESK.setServer(v);
    toast(r.ok ? (r.url ? 'Server address saved' : 'Server address cleared') : r.error);
    if (r.ok) {
      sy.autoTried = false;
      render();
    }
  },
  appinstall() {
    installApp();
  },
  updinstall() {
    updCall('install');
  },
  updback() {
    updCall('back');
  },
  updnotes() {
    S._un = true;
    render();
  },
  updall() {
    S._ua = true;
    render();
  },
  guide() {
    guideDlg();
  },
  reload() {
    location.reload();
  },
  updx() {
    $('#upd')?.remove();
  },
  anasub(e) {
    S.ana = e.dataset.v;
    render();
  },
  streammode(e) {
    S.stream = e.dataset.v;
    render();
  },
  calyear(e) {
    S.calYear = e.dataset.v;
    render();
  },
  hmetric(e) {
    S.hm = e.dataset.v;
    render();
  },
  yoytog(e) {
    const f = e.dataset.v;
    (S._yoy || (S._yoy = {}))[f] = !S._yoy[f];
    render();
  },
  view(e) {
    S.view = e.dataset.v;
    render();
    window.scrollTo(0, 0);
  },
  member(e) {
    S.member = e.dataset.v;
    render();
  },
  fpanel(e) {
    S.fp = !S.fp;
    const p = $('#fpan');
    if (p) p.classList.toggle('open', S.fp);
    e.setAttribute('aria-expanded', String(S.fp));
  },
  fchip(e) {
    const l = e.dataset.k === 'c' ? S.fcats : S.faccts,
      v = e.dataset.v,
      i = l.indexOf(v);
    i < 0 ? l.push(v) : l.splice(i, 1);
    txRefresh();
  },
  theme(e) {
    setTheme(e.dataset.v, e);
    setTimeout(() => {
      if (S.view === 'settings') render();
    }, 60);
  },
  ftype(e) {
    S.ftype = e.dataset.v;
    txRefresh();
  },
  sort(e) {
    const k = e.dataset.v;
    S.sort = S.sort.k === k ? { k, dir: -S.sort.dir } : { k, dir: -1 };
    renderTxRows();
  },
  memwipe() {
    mwDialog();
  },
  mwgo() {
    const id = $('#mwm').value,
      rm = $('#mwr').checked;
    wipeMember(id, rm);
  },
  pgprev() {
    S.page--;
    renderTxRows();
    $('#txrows').scrollIntoView({ block: 'start' });
  },
  pgnext() {
    S.page++;
    renderTxRows();
    $('#txrows').scrollIntoView({ block: 'start' });
  },
  import() {
    $('#file').click();
  },
  addhold() {
    holdForm();
  },
  close() {
    closeModal();
  },
  edithold(e) {
    holdForm(S.hold.find(h => h.id === e.dataset.id));
  },
  holdsave(e) {
    const n = $('#hname').value.trim();
    if (!n) return toast('Give it a name');
    const o = {
      name: n,
      type: $('#htype').value,
      m: $('#hm').value,
      invested: +$('#hinv').value || 0,
      value: +$('#hval').value || +$('#hinv').value || 0,
      fy: $('#hfy').value === '' ? undefined : +$('#hfy').value,
      maturity: $('#hmat').value || undefined,
      cur: $('#hcur').value === S.cur ? undefined : $('#hcur').value
    };
    if ($('#hfk')) o.fk = $('#hfk').value || undefined;
    const id = e.dataset.id,
      was = id && S.hold.find(h => h.id === id);
    if (was) {
      if (was.value !== o.value && was.asof) o.asof = today();
      Object.assign(was, o);
    } else S.hold.push({ id: uid(), ...o });
    save();
    closeModal();
    render();
    toast('Saved');
  },
  taxcsv() {
    taxCsv();
  },
  holdinfo(e) {
    holdInfo(e.dataset.id);
  },
  fladd(e) {
    const h = S.hold.find(x => x.id === e.dataset.id),
      d = $('#fld').value,
      v = parseFloat($('#fla').value),
      k = $('#flk').value;
    if (!d || d > today()) return toast('Choose a date that is not in the future');
    if (!(v > 0)) return toast('Enter an amount');
    h.fl = E.mergeFl(h.fl, [{ d, k, a: k === 'b' ? v : -v }], '9999', '0000');
    save();
    render();
    holdInfo(h.id);
  },
  fldel(e) {
    const h = S.hold.find(x => x.id === e.dataset.id);
    h.fl.splice(+e.dataset.n, 1);
    if (!h.fl.length) delete h.fl;
    save();
    render();
    holdInfo(h.id);
  },
  holddel(e) {
    mark('deleting an investment');
    S.hold = S.hold.filter(h => h.id !== e.dataset.id);
    save();
    closeModal();
    render();
    toast('Deleted', { undo: 1 });
  },
  stmtgo() {
    doStmt();
  },
  impcancel() {
    nextImportOrRender();
  },
  impgo() {
    doImport();
  },
  holdgo() {
    doHold();
  },
  fundgo() {
    doFund();
  },
  pwok() {
    const v = $('#pw').value;
    window.__pw && window.__pw(v);
  },
  pwcancel() {
    window.__pw && window.__pw(null);
    closeModal();
  },
  cmd() {
    openCmd();
  },

  mdel(e) {
    const id = e.dataset.id;
    if (S.tx.some(t => t.m === id) || S.hold.some(h => h.m === id) || S.accts.some(a => a.member === id))
      return toast('Reassign this member’s accounts and investments first');
    S.members = S.members.filter(m => m.id !== id);
    if (S.member === id) S.member = 'all';
    save();
    render();
  },
  madd() {
    const n = $('#newm').value.trim();
    if (!n) return;
    S.members.push({ id: uid(), name: n, color: MCOL[S.members.length % MCOL.length] });
    save();
    render();
    const i = $('#newm');
    if (i) i.focus();
  },
  cpy(e) {
    const t = S.tx.find(x => x.id === e.dataset.id);
    if (t) copyText([t.d, t.desc, t.amt.toFixed(2), t.cat, acctOf(t.acct).name, memOf(t.m).name].join('\t'), 'Transaction copied');
  },
  copytsv() {
    const a = txFiltered();
    copyText(
      'Date\tDescription\tCategory\tAccount\tMember\tAmount\n' +
        a
          .map(t => [t.d, xcell(t.desc), xcell(t.cat), xcell(acctOf(t.acct).name), xcell(memOf(t.m).name), t.amt.toFixed(2)].join('\t'))
          .join('\n'),
      `${a.length} rows copied. Paste into Excel or Sheets`
    );
  },
  bkshow() {
    $('#bkarea').innerHTML =
      '<div class="fld" ><input type="file" id="bkfile" accept=".json" aria-label="Backup file"><textarea aria-label="Backup text" id="bktxt" rows="5" placeholder="Choose a backup file, or paste it here"></textarea></div><button class="btn sm primary" data-act="bkgo">Restore</button>';
  },
  async bkdl() {
    try {
      saveFile('wealth-ledger-backup-' + iso(new Date()) + '.json', JSON.stringify(await backupObj(true), null, 1), 'application/json');
      bkDone();
      toast(lockMeta ? 'Encrypted backup saved' : 'Backup file saved');
      if ($('#bkbn')) render();
    } catch (e) {
      toast('Download was blocked, use Copy backup');
    }
  },
  async bkcopy() {
    const j = JSON.stringify(await backupObj(true));
    bkDone();
    copyText(j, lockMeta ? 'Encrypted backup copied' : 'Backup copied');
  },
  async bkgo() {
    try {
      await restoreObj(JSON.parse($('#bktxt').value));
    } catch (e) {
      toast('That backup could not be read');
    }
  },
  unlock() {
    doUnlock();
  },
  recmake() {
    makeRec();
  },
  reccopy() {
    const k = $('#reckey').textContent;
    try {
      navigator.clipboard.writeText(k);
      toast('Copied');
    } catch (e) {
      toast('Select the key and copy it by hand');
    }
  },
  recdl() {
    saveFile(
      'wealth-ledger-recovery-key.txt',
      `Wealth Ledger recovery key\n\n${$('#reckey').textContent}\n\nKeep this away from the device. It sets a new passcode in the browser that holds your data, and opens your backup files if that is switched on in Settings, Security.\n`,
      'text/plain'
    );
  },

  recdone() {
    closeModal();
    const f = afterRec;
    afterRec = null;
    if (f) setTimeout(f, 100);
  },
  lockrec() {
    lockRec = !lockRec;
    $('#lockpw').value = '';
    $('#lockpw').placeholder = lockRec ? 'Recovery key' : 'Passcode';
    $('#lockpw').type = lockRec ? 'text' : 'password';
    $('#lockrec').textContent = lockRec ? 'Use my passcode instead' : 'Forgot passcode? Use recovery key';
    $('#lockerr').textContent = '';
    $('#lockpw').focus();
  },
  locknow() {
    lockNow();
  },
  chglock() {
    secForm();
  },
  synckeep() {
    syncResolve(false);
  },
  syncpull() {
    syncResolve(true);
  },
  syncconnect() {
    syncConnect();
  },
  syncnow() {
    syncNow(true);
  },
  syncoff() {
    sy.on = false;
    sy.never = true;
    sy.tok = null;
    sy.err = '';
    saveMeta();
    render();
    toast('Sync turned off. The copy on your server stays there.');
  },
  gatego() {
    gateGo();
  },
  gatefetch() {
    gateRestore();
  },
  secgo() {
    secGo();
  },
  lockreset(e) {
    if (!e.dataset.sure) {
      e.dataset.sure = 1;
      e.textContent = 'Click again to erase everything on this device';
      return;
    }
    kvTx(t => ['state', 'meta', ...COPIES.map(c => c[0])].forEach(t.del)).then(() => {
      LS.del('state');
      location.reload();
    });
  },
  vadd() {
    vForm();
  },
  vedit(e) {
    vForm(S.vault.find(v => v.id === e.dataset.id));
  },
  vsave(e) {
    const l = $('#vl').value.trim(),
      v = $('#vv').value.trim();
    if (!l || !v) return toast('Add a name and a number');
    const o = { kind: $('#vk').value, m: $('#vm').value, label: l, value: v, note: $('#vn').value.trim() };
    const id = e.dataset.id;
    if (id)
      Object.assign(
        S.vault.find(x => x.id === id),
        o
      );
    else S.vault.push({ id: uid(), ...o });
    save();
    closeModal();
    render();
    toast('Saved to the Vault');
  },
  vdel(e) {
    S.vault = S.vault.filter(v => v.id !== e.dataset.id);
    save();
    closeModal();
    render();
  },
  vrev(e) {
    const id = e.dataset.id;
    REV[id] = REV[id] > Date.now() ? 0 : Date.now() + 15000;
    const el = $('#v-' + id),
      v = S.vault.find(x => x.id === id);
    if (el && v) el.outerHTML = vItem(v);
    if (REV[id])
      setTimeout(() => {
        const e2 = $('#v-' + id);
        if (e2 && !(REV[id] > Date.now())) e2.outerHTML = vItem(v);
      }, 15200);
  },
  vcopy(e) {
    const v = S.vault.find(x => x.id === e.dataset.id);
    if (!v) return;
    copyText(v.value, 'Copied. Clipboard clears in 30 seconds');
    setTimeout(() => {
      try {
        navigator.clipboard.writeText(' ');
      } catch (x) {}
    }, 30000);
  },
  async wipe() {
    S.tx = [];
    S.hold = [];
    S.uploads = [];
    S.vault = [];
    S.accts = [];
    S.rules = {};
    S.rates = {};
    S.hist = {};
    S.pf = {};
    S._last = null;
    undoS = null;
    S.member = 'all';
    S.members = [{ id: 'me', name: 'Me', color: MCOL[0] }];
    sy.on = false;
    sy.tok = null;
    booted = true;
    S._other = {};
    await flush(true);
    closeModal();
    render();
    toast('All data deleted');
  },
  clear(e) {
    if (e.dataset.sure) {
      A.wipe();
    } else {
      e.dataset.sure = 1;
      e.textContent = 'Click again to delete everything';
    }
  }
};
Object.assign(A, {
  undo() {
    undo();
  },
  copies() {
    copiesDialog();
  },
  copyuse(e) {
    useCopy(e.dataset.v);
  },
  lastx() {
    S._last = null;
    render();
  },
  pstep(e) {
    S.off = Math.max(0, S.off + +e.dataset.v);
    render();
  },
  range(e) {
    S.range = e.dataset.v;
    S.off = 0;
    render();
  },
  more() {
    openCmd('', ['Go to']);
  },
  fab() {
    A.add();
  },
  /* jumps that land on exactly the payments behind a number */
  flow(e) {
    const k = e.dataset.v,
      all = CATS.map(c => c[0]);
    const f = { inc: ['Income'], inv: ['Investments'], recv: [RECV], mv: ['Transfers'], sp: all.filter(c => !NONSPEND.has(c)) }[k];
    jump({ fcats: f });
  },
  cat(e) {
    jump({ fcats: [e.dataset.v] });
  },
  cardcat(e) {
    jump({ fcats: [e.dataset.v], faccts: [e.dataset.id] });
  },
  catm(e) {
    gotoTx({ fcats: [e.dataset.v], ffrom: e.dataset.m + '-01', fto: monthEnd(e.dataset.m) });
  },
  dates(e) {
    gotoTx({ ffrom: e.dataset.from, fto: e.dataset.to });
  },
  payee(e) {
    gotoTx({ q: `"${e.dataset.v.toLowerCase()}"` });
  },
  acctx(e) {
    gotoTx({ faccts: [e.dataset.id], q: '', ffrom: (bounds() || { mn: '' }).mn });
  },
  srcview(e) {
    S.member = 'all';
    gotoTx({ fsrc: e.dataset.id });
  },
  txopen(e) {
    const t = S.tx.find(x => x.id === e.dataset.id);
    if (!t) return;
    gotoTx({ ffrom: t.d, fto: t.d, xo: t.id });
    setTimeout(() => {
      const r = $('#t-' + t.id);
      if (r) r.scrollIntoView({ block: 'center' });
    }, 30);
  },
  anaopen(e) {
    S.view = 'ana';
    S.ana = e.dataset.v;
    render();
    scrollTo(0, 0);
  },
  xrow(e) {
    const r = e.closest('.txr'),
      o = !r.classList.contains('open');
    document.querySelectorAll('.txr.open').forEach(x => {
      x.classList.remove('open');
      x.firstElementChild.setAttribute('aria-expanded', 'false');
    });
    S.xo = o ? e.dataset.id : null;
    if (!o) return;
    const t = HTX().find(x => x.id === e.dataset.id),
      d = r.querySelector('.txd>div');
    if (!d.innerHTML) {
      const ac = acctOf(t.acct);
      d.innerHTML = txDetail(
        t,
        ac,
        t.xf && S.tx.find(x => x.id !== t.id && x.xf === t.xf),
        t.src && S.uploads.find(u => u.id === t.src),
        (l, v) => `<div><small>${l}</small><p>${v}</p></div>`
      );
    }
    r.classList.add('open');
    e.setAttribute('aria-expanded', 'true');
  },
  fclear() {
    clearFilters();
    txRefresh();
  },
  /* data page */
  dtab(e) {
    S.dtab = e.dataset.v;
    S.view = 'up';
    closeModal();
    render();
    scrollTo(0, 0);
  },
  paste() {
    pasteDlg();
    $('#ptxt').focus();
  },
  pastego() {
    const t = $('#ptxt').value;
    if (t.trim().split('\n').length < 2) return toast('Paste the header row and at least one payment');
    closeModal();
    takeFiles([new File([t], pasteN(), { type: 'text/csv' })]);
  },
  famdlg() {
    famDlg();
  },
  famgo() {
    const ks = [...document.querySelectorAll('.famk:checked')].map(c => c.value);
    if (!ks.length) return toast('Tick at least one');
    mark('family transfers');
    const n = ks.reduce((a, k) => a + applyRule(k, 'Transfers'), 0);
    save();
    closeModal();
    render();
    toast(`${plur(n, 'payment')} now count as transfers`, { undo: 1 });
  },
  srt(e) {
    sortOne(e.dataset.k, e.dataset.v);
  },
  dups() {
    dupDlg();
  },
  dupdel(e) {
    mark('removing a copy');
    S.tx = S.tx.filter(t => t.id !== e.dataset.id);
    fixXf();
    save();
    render();
    dupDlg();
  },
  dupkeep(e) {
    S.tx.find(t => t.id === e.dataset.id).nd = 1;
    save();
    render();
    dupDlg();
  },
  dupall() {
    mark('removing copies');
    const ids = new Set(E.duplicates(S.tx).map(p => p[1].id));
    S.tx = S.tx.filter(t => !ids.has(t.id));
    fixXf();
    save();
    closeModal();
    render();
    toast(`Removed ${plur(ids.size, 'copy', 'copies')}`, { undo: 1 });
  },
  updel(e) {
    removeImport(e.dataset.id);
  },
  imptab(e) {
    readImp();
    S.imp.tab = e.dataset.v;
    keep(txDialog);
  },
  fdpaid(e) {
    const h = S.hold.find(x => x.id === e.dataset.id);
    mark('deposit paid out');
    S.hold = S.hold.filter(x => x !== h);
    save();
    render();
    toast(`${h.name} removed`, { undo: 1 });
  },
  /* accounts */
  setbal(e) {
    acctForm(S.accts.find(a => a.id === e.dataset.id));
  },
  acctnew(e) {
    if (S.ax) axRead();
    acctForm(null, e.dataset.v === 'card' ? { type: 'card' } : {});
  },
  sbsave(e) {
    acctSave(e.dataset.id);
  },
  acctdel(e) {
    const a = S.accts.find(x => x.id === e.dataset.id),
      n = (TXA().get(a.id) || []).length;
    if (!e.dataset.sure) {
      e.dataset.sure = 1;
      e.textContent = n ? `Delete it and ${plur(n, 'payment')}?` : 'Delete it?';
      return;
    }
    mark('deleting an account');
    S.tx = S.tx.filter(t => t.acct !== a.id);
    S.accts = S.accts.filter(x => x !== a);
    fixXf();
    save();
    closeModal();
    render();
    toast(`${a.name} deleted`, { undo: 1 });
  },
  /* add and edit a payment */
  add() {
    if (S.view === 'tx' && S.faccts.length === 1) {
      const a = S.accts.find(x => x.id === S.faccts[0]);
      return a ? payForm({ m: a.member, acct: a.id }) : payForm({});
    }
    payForm({});
    $('#tamt')?.focus();
  },
  axt(e) {
    axRead();
    S.ax.type = e.dataset.v;
    S.ax.cat = '';
    if (e.dataset.v === 'mv' && !S.ax.to) {
      const o = S.accts.find(a => a.id !== S.ax.acct);
      S.ax.to = o ? o.id : '';
    }
    keep(() => payForm());
  },
  axm(e) {
    axRead();
    S.ax.m = e.dataset.v;
    S.ax.acct = '';
    S.ax.cur = '';
    keep(() => payForm());
  },
  axa(e) {
    axRead();
    const a0 = acur(S.accts.find(a => a.id === S.ax.acct));
    S.ax.acct = e.dataset.v;
    if (S.ax.cur === a0) S.ax.cur = '';
    S.ax.chg = '';
    keep(() => payForm());
  },
  axc(e) {
    axRead();
    S.ax.cat = e.dataset.v;
    keep(() => payForm());
  },
  axd(e) {
    $('#tdate').value = addDays(today(), -e.dataset.v);
  },
  txsave(e) {
    txSave(e.dataset.v === 'more');
  },
  txedit(e) {
    const t = S.tx.find(x => x.id === e.dataset.id);
    if (!t) return;
    payForm({
      id: t.id,
      type: t.amt > 0 ? 'in' : 'out',
      amt: String(t.fx ? t.fx.a : Math.abs(t.amt)),
      cur: t.fx ? t.fx.c : '',
      chg: t.fx ? String(Math.abs(t.amt)) : '',
      desc: t.desc,
      d: t.d,
      nt: t.nt || '',
      cat: t.cat,
      m: t.m,
      acct: t.acct
    });
  },
  txdel(e) {
    const t = S.tx.find(x => x.id === e.dataset.id);
    mark('deleting a payment');
    if (t.xf) unlinkXf(t);
    S.tx = S.tx.filter(x => x !== t);
    save();
    closeModal();
    render();
    toast('Payment deleted', { undo: 1 });
  },
  onlyone() {
    const u = undoS;
    if (!u || !u.one) return;
    const { id, cat } = u.one;
    const m = S.member;
    applyState(JSON.parse(u.json));
    S.member = m;
    const t = S.tx.find(x => x.id === id);
    if (t) t.cat = cat;
    save();
    renderTxRows();
    renderChrome();
    toast('Changed only this payment', { undo: 1 });
  },
  dlcsv() {
    const a = txFiltered(),
      q = v => `"${xcell(v).replace(/"/g, '""')}"`,
      line = t =>
        [
          t.d,
          q(t.desc),
          q(t.cat),
          q(acctOf(t.acct).name),
          q(memOf(t.m).name),
          (t.nat ?? t.amt).toFixed(2),
          t.cu || S.cur,
          t.amt.toFixed(2),
          q(t.nt || '')
        ].join(',');
    saveFile(
      `payments-${today()}.csv`,
      '\ufeff' + [`Date,Description,Category,Account,Owner,Amount,Currency,Amount in ${S.cur},Note`, ...a.map(line)].join('\n'),
      'text/csv'
    );
    toast(`${plur(a.length, 'payment')} saved`);
  },

  /* settings */
  settings(e) {
    settings(e && e.dataset && e.dataset.v);
  },
  sgo(e) {
    settings(e.dataset.v);
  },
  sback() {
    S.sq = '';
    S.view = S.back || 'overview';
    render();
    scrollTo(0, 0);
  },
  ratesave(e) {
    const c = e.dataset.v,
      r = parseFloat($('#rt-' + c).value);
    if (!(r > 0)) return toast('Enter a rate above 0');
    E.setRate(S.rates, c, today(), r);
    save();
    render();
    toast(`1 ${c} = ${r} ${S.cur} from today`);
  },
  ratedel(e) {
    delete S.rates[e.dataset.v];
    save();
    render();
  },
  rateadd() {
    const c = $('#ncur').value,
      r = parseFloat($('#ncr').value);
    if (!(r > 0)) return toast(`Enter how much 1 ${c} is worth in ${S.cur}`);
    E.setRate(S.rates, c, today(), r);
    save();
    render();
    toast(`${c} added`);
  },
  curconv(e) {
    const r = parseFloat($('#cdr').value);
    if (!(r > 0)) return toast('Enter the rate');
    convertHome(e.dataset.v, r);
    closeModal();
    render();
    toast(`Totals are in ${S.cur} now`, { undo: 1 });
  },
  curlabel(e) {
    mark('currency change');
    S.cur = e.dataset.v;
    save();
    closeModal();
    render();
    toast(`Amounts are shown as ${S.cur}`, { undo: 1 });
  },
  ruledel(e) {
    const k = e.dataset.v;
    mark('forgetting a rule');
    delete S.rules[k];
    for (const t of S.tx) if (ruleKey(t.desc, t.amt) === k && !t.xf) t.cat = categorize(t.desc, t.amt);
    regular();
    save();
    render();
    toast('Forgotten', { undo: 1 });
  }
});
/** From a number to its payments, keeping the period and person on screen. */
function jump(o) {
  const rg = getRange();
  clearFilters();
  Object.assign(S, o);
  if (rg && S.range !== 'all') {
    S.ffrom = rg.from;
    S.fto = rg.end;
  }
  S.fp = false;
  S.view = 'tx';
  render();
  scrollTo(0, 0);
}
function sortOne(k, cat) {
  if (!cat) return;
  mark(`sorting ${pretty(k.replace('+', ''))}`);
  const n = applyRule(k, cat);
  save();
  render();
  toast(cat === RECV ? 'Kept out of income' : cat === 'Other' ? 'Left as Other' : `${plur(n, 'payment')} moved to ${cat}`, { undo: 1 });
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (t && A[t.dataset.act]) {
    A[t.dataset.act](t, e);
  } else if (e.target.id === 'modal' && !$('[data-act=pwok]')) closeModal();
});
const C = {
  perpage(el) {
    S.limit = +el.value;
    S.pf.per = S.limit;
    S.page = 0;
    save();
    renderTxRows();
  },
  iacct(el) {
    readImp();
    S.imp.acct = el.value;
    S.imp.how = '';
    S.imp.over = {};
    keep(txDialog);
  },
  impmap() {
    readImp();
    S.imp.over = {};
    keep(txDialog);
  },
  mwsel() {
    mwDialog($('#mwm').value, $('#mwr').checked);
  },
  stbank(el) {
    const i = S.imp;
    if (!i || !i.stmt) return;
    const m = $('#imem');
    if (m) i.mem = m.value;
    i.stmt.bank = canonBank(el.value);
    i.stmt.bankSure = true;
    i.bankHint = '';
    stmtDialog();
  },
  mname(el) {
    const m = S.members.find(x => x.id === el.dataset.id);
    m.name = el.value.trim() || m.name;
    save();
    render();
  },
  pwmeter(el) {
    const n = strength(el.value),
      m = $(el.id === 'gpw1' ? '#gpm' : '#pwm');
    m.style.width = n * 25 + '%';
    m.style.background = n >= 3 ? 'var(--in)' : n === 2 ? 'var(--warn)' : 'var(--out)';
  },
  bkevery(el) {
    bk.every = +el.value;
    saveMeta();
    toast(bk.every ? `Backup reminder every ${bk.every} days` : 'Backup reminders are off');
  },
  autolock(el) {
    autoLockMin = +el.value;
    saveMeta();
    toast(autoLockMin ? `Auto-lock after ${autoLockMin} min` : 'Auto-lock is off');
  },
  htype(el) {
    const f = $('#hfy');
    if (!f.value && LIMITS[el.value]) f.placeholder = 'Up to ' + money(LIMITS[el.value]);
  },
  stpick(el) {
    S.imp.pick[+el.dataset.n] = el.checked;
  },
  sthold(el) {
    S.imp.hold = el.checked;
  }
};
Object.assign(C, {
  cat(el) {
    const t = S.tx.find(x => x.id === el.dataset.id),
      cat = el.value;
    mark('category change');
    if (t.xf) {
      const p = S.tx.find(x => x !== t && x.xf === t.xf);
      unlinkXf(t);
      t.xn = 1;
      if (p) p.xn = 1;
    }
    const k = ruleKey(t.desc, t.amt);
    t.cat = cat;
    undoS.one = { id: t.id, cat };
    const n = applyRule(k, cat);
    save();
    renderTxRows();
    renderChrome();
    toast(n ? `Moved ${n + 1} “${pretty(mkey(t.desc))}” payments to ${cat}` : 'Category updated', {
      undo: 1,
      alt: n ? ['Only this one', 'onlyone'] : null
    });
  },
  srt(el) {
    sortOne(el.dataset.k, el.value);
  },
  rulec(el) {
    mark('rule change');
    applyRule(el.dataset.k, el.value);
    save();
    render();
    toast('Updated', { undo: 1 });
  },
  cur(el) {
    curDialog(el.value);
    el.value = S.cur;
  },
  fdate(el) {
    S[el.dataset.k] = el.value;
    S.page = 0;
    renderTxRows();
    const c = $('.fbtn');
    if (c) {
      const n = txFilterN();
      c.innerHTML = `${svg(ICON.filter, 16)}Filters${n ? `<span class="cnt">${n}</span>` : ''}`;
    }
  },
  setsec(el) {
    settings(el.value);
  },
  upddaily(el) {
    upd.daily = el.checked;
    keepUpd();
  },
  pref(el) {
    const v = el.dataset.k === 'per' ? +el.value : el.value;
    S.pf[el.dataset.k] = v;
    if (el.dataset.k === 'per') S.limit = v;
    if (el.dataset.k === 'range') {
      S.range = v;
      S.off = 0;
    }
    save();
    toast('Saved');
  },
  fundmem(el) {
    S.imp.mem = el.value;
    keep(fundDialog);
  },
  taxfy(el) {
    S.taxFy = +el.value;
    render();
  },
  recbk(el) {
    lockMeta.recbk = el.checked || undefined;
    saveMeta();
    toast(el.checked ? 'New backup files open with the recovery key too' : 'New backup files open with the passcode only');
  },
  mcolor(el) {
    S.members.find(x => x.id === el.dataset.id).color = el.value;
    save();
    render();
  },
  sbre() {
    const g = i => $('#' + i).value,
      v = g('sbv');
    keep(() => acctForm(S._af, { type: g('sbt'), cur: g('sbc2'), name: g('sbn'), bank: g('sbb'), no: g('sbno'), member: g('sbm') }));
    $('#sbv').value = v;
  },
  axre() {
    axRead();
    if ($('#tcur') && document.activeElement === $('#tcur')) S.ax.chg = '';
    keep(() => payForm());
  },
  axcat(el) {
    axRead();
    S.ax.cat = el.value;
    keep(() => payForm());
  },
  impinc(el) {
    S.imp.over[+el.dataset.n] = el.checked;
    readImp();
    keep(txDialog);
  }
});
function readImp() {
  const i = S.imp;
  if (!i || i.kind !== 'tx') return;
  const v = (id, k) => {
    const e = $('#' + id);
    if (e) i.map[k] = +e.value;
  };
  v('mdate', 'date');
  v('mdesc', 'desc');
  v('mamt', 'amt');
  v('mbal', 'bal');
  v('mdeb', 'debit');
  v('mcre', 'credit');
  const g = (id, k) => {
    const e = $('#' + id);
    if (e) i[k] = e.type === 'checkbox' ? e.checked : e.value;
  };
  g('iorder', 'order');
  g('iflip', 'flip');
  g('inm', 'nm');
  g('ity', 'acctType');
  g('imem', 'mem');
  g('icur', 'cur');
  g('iacct', 'acct');
  const d = $('#modal details.cols');
  if (d) i.colsOpen = d.open;
}
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset && t.dataset.change && C[t.dataset.change]) {
    C[t.dataset.change](t);
  } else if (t.id === 'fysel') {
    if (t.value) {
      const [k, o] = t.value.split('|');
      S.range = k;
      S.off = +(o || 0);
      render();
    }
  } else if (t.id === 'bkfile') {
    t.files[0] &&
      t.files[0].text().then(x => {
        $('#bktxt').value = x;
      });
  } else if (t.id === 'file') {
    const f = [...t.files];
    t.value = '';
    takeFiles(f);
  }
});
let qT;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') {
    S.q = t.value;
    S.page = 0;
    clearTimeout(qT);
    qT = setTimeout(renderTxRows, S.tx.length > 4000 ? 140 : 0);
  } else if (t.id === 'sq') {
    S.sq = t.value;
    if (S.view !== 'settings') S.view = 'settings';
    render();
  } else if (t.id === 'logq') {
    filterLog(t.value);
  } else if (t.id === 'rq') {
    S._rq = t.value;
    const p = t.selectionStart;
    render();
    const n = $('#rq');
    n.focus();
    n.setSelectionRange(p, p);
  } else if (t.id === 'tdesc' && S.ax && S.ax.type !== 'mv' && !S.ax.cat) {
    const c = t.value ? categorize(t.value, S.ax.type === 'in' ? 1 : -1) : '',
      on = $('#axc');
    if (on) {
      S.ax.desc = t.value;
      const chip = (act, v, o, x, s) =>
        `<button type="button" class="fchip" ${s ? `style="--c:${s}"` : ''} aria-pressed="${o}" data-act="${act}" data-v="${esc(v)}">${x}</button>`;
      on.innerHTML = axCats(S.ax, c, topCatsOf(S.ax.type), chip);
    }
  } else if (t.id === 'tamt' && $('#tchg')) {
    const r = fxGuess($('#tcur').value, acur(S.accts.find(a => a.id === S.ax.acct)), $('#tdate').value || today());
    if (r) $('#tchg').value = t.value ? Math.round(t.value * r * 100) / 100 : '';
  } else if (t.dataset && t.dataset.change === 'pwmeter') C.pwmeter(t);
});
document.addEventListener('keydown', e => {
  const inF = /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || ''),
    open = !$('#modal').hidden;
  if (e.key === 'Escape' && open && !$('[data-act=pwok]') && !$('[data-act=recdone]')) {
    if (S.imp) A.impcancel();
    else closeModal();
  }
  if (e.key === 'Enter') {
    const id = e.target.id;
    if (id === 'pw') A.pwok();
    else if (id === 'lockpw') doUnlock();
    else if (id === 'gpw1' || id === 'gpw2') gateGo();
    else if (/^t(amt|desc|note|chg)$/.test(id) && S.ax) {
      e.preventDefault();
      txSave(false);
    } else if (id === 'newm') A.madd();
    else if (id === 'pwc' || id === 'pw1' || id === 'pw2') {
      const b = $('#secgo');
      if (b) b.click();
    }
  }
  if (e.key === 'Tab' && open) {
    const f = [...$('#modal').querySelectorAll('button:not([disabled]),input:not([disabled]),select,textarea,summary,a[href]')].filter(
      x => x.offsetParent
    );
    if (f.length) {
      const a = f[0],
        z = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === $('#modal .sheet'))) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    }
  }
  if (!inF && !open && $('#cmd').hidden && booted && $('#lock').hidden && $('#gate').hidden && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (e.key === 'n') {
      e.preventDefault();
      A.add();
    } else if (e.key === 'i') {
      e.preventDefault();
      A.import();
    }
  }
});
/* Files or a copied table pasted anywhere start an import. */
addEventListener('paste', e => {
  if (!booted || !$('#modal').hidden || /INPUT|TEXTAREA/.test((e.target || {}).tagName || '')) return;
  const d = e.clipboardData;
  if (!d) return;
  if (d.files && d.files.length) {
    e.preventDefault();
    return takeFiles([...d.files]);
  }
  const t = d.getData('text/plain') || '';
  if (t.trim().split('\n').length >= 2 && /\t/.test(t)) {
    e.preventDefault();
    takeFiles([new File([t], pasteN(), { type: 'text/csv' })]);
  }
});
/* Installed app: open a statement with Wealth Ledger from the file manager (launchQueue), or share one to it on Android (sw.js keeps it until we take it). */
let waiting = [];
const takeWaiting = () => {
  if (booted && waiting.length) {
    const f = waiting;
    waiting = [];
    takeFiles(f);
  }
};
if ('launchQueue' in window)
  launchQueue.setConsumer(async p => {
    if (!p.files || !p.files.length) return;
    waiting.push(...(await Promise.all(p.files.map(h => h.getFile()))));
    takeWaiting();
  });
async function takeShared() {
  try {
    if (!('caches' in window) || !location.protocol.startsWith('http') || !(await caches.has('pf-shared'))) return;
    const c = await caches.open('pf-shared');
    for (const r of await c.keys()) {
      const x = await c.match(r);
      if (x) waiting.push(new File([await x.blob()], decodeURIComponent(x.headers.get('x-name') || 'shared.pdf')));
    }
    await caches.delete('pf-shared');
    takeWaiting();
  } catch (e) {
    console.error(e);
  }
}
takeShared();
/* tooltips + chart highlight */
const tip = $('#tip');
function tipMove(e) {
  const t = e.target.closest && e.target.closest('[data-tip]');
  if (!t) {
    tip.style.opacity = 0;
    return;
  }
  tip.innerHTML = t.getAttribute('data-tip');
  tip.style.opacity = 1;
  const w = tip.offsetWidth,
    h = tip.offsetHeight;
  let x = e.clientX + 14,
    y = e.clientY + 14;
  if (x + w > innerWidth - 8) x = e.clientX - w - 14;
  if (y + h > innerHeight - 8) y = e.clientY - h - 14;
  tip.style.left = Math.max(8, x) + 'px';
  tip.style.top = Math.max(8, y) + 'px';
}
document.addEventListener('pointermove', e => {
  const h = e.target.closest && e.target.closest('.hit');
  document.querySelectorAll('.guide').forEach(g => (g.style.opacity = 0));
  if (h) {
    const g = h.closest('svg').querySelector('.guide');
    if (g) {
      g.setAttribute('x1', h.dataset.x);
      g.setAttribute('x2', h.dataset.x);
      g.style.opacity = 0.8;
    }
  }
});
document.addEventListener('pointermove', tipMove);
document.addEventListener('pointerdown', tipMove);
document.addEventListener('pointerleave', () => (tip.style.opacity = 0));
document.addEventListener('pointerover', e => {
  const s = e.target.closest && e.target.closest('[data-seg]');
  const d = $('[data-donut]');
  if (!d || !d._d) return;
  d.querySelectorAll('.seg').forEach(c => (c.style.opacity = s && c.dataset.seg !== s.dataset.seg ? 0.25 : 1));
  document.querySelectorAll('.lrow[data-seg]').forEach(r => r.classList.toggle('hi', !!s && r.dataset.seg === s.dataset.seg));
  const c = d.querySelector('.ctr');
  if (c) {
    const it = s && d._d.items.find(x => x[0] === s.dataset.seg);
    c.innerHTML = it
      ? `<small>${esc(it[0])}</small><b class="num">${compact(it[1])}</b>`
      : `<small>${esc(d._d.center[0])}</small><b class="num">${esc(d._d.center[1])}</b>`;
  }
});
/* drag and drop */
let dc = 0;
const dz = $('#drop');
addEventListener('dragenter', e => {
  if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) {
    dc++;
    dz.hidden = false;
  }
});
addEventListener('dragleave', () => {
  dc = Math.max(0, dc - 1);
  if (!dc) dz.hidden = true;
});
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault();
  dc = 0;
  dz.hidden = true;
  if (e.dataTransfer.files.length) takeFiles([...e.dataTransfer.files]);
});
let rt;
addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => {
    CH.forEach(([id, fn]) => {
      const el = document.getElementById(id);
      if (el && el._W !== el.clientWidth) {
        el._W = el.clientWidth;
        fn(el);
      }
    });
  }, 120);
});
/* command palette events */
$('#cmdq').addEventListener('input', () => {
  cmdSel = 0;
  drawCmd();
});
$('#cmdq').addEventListener('keydown', e => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    cmdSel = Math.min(cmdList.length - 1, cmdSel + 1);
    drawCmd();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    cmdSel = Math.max(0, cmdSel - 1);
    drawCmd();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    runCmd(cmdSel);
  } else if (e.key === 'Escape') closeCmd();
});
$('#cmdl').addEventListener('click', e => {
  const b = e.target.closest('.ci');
  if (b) runCmd(+b.dataset.i);
});
$('#cmd').addEventListener('click', e => {
  if (e.target.id === 'cmd') closeCmd();
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.act === 'xrow') {
    e.preventDefault();
    A.xrow(e.target);
  }
});
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    $('#cmd').hidden ? openCmd() : closeCmd();
  } else if (
    e.key === '/' &&
    !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '') &&
    $('#cmd').hidden &&
    $('#modal').hidden
  ) {
    e.preventDefault();
    openCmd();
  }
});
try {
  if (/Mac|iPhone|iPad/.test(navigator.platform)) {
    $('.search kbd').textContent = '⌘K';
    $('.search').setAttribute('aria-label', 'Search or jump to… ⌘K');
  }
} catch (e) {}

/* theme */
const TK = 'pocketbook.theme';
let themeMode = 'system';
try {
  themeMode = localStorage.getItem(TK) || 'system';
} catch (e) {}
const TMODES = ['light', 'dark', 'tlight', 'tdark'];
function paintTheme() {
  const r = document.documentElement;
  if (!TMODES.includes(themeMode)) themeMode = 'light';
  r.setAttribute('data-theme', themeMode === 'tdark' || themeMode === 'dark' ? 'dark' : 'light');
  themeMode === 'tlight' || themeMode === 'tdark'
    ? r.setAttribute('data-sb', themeMode === 'tdark' ? 'dark' : 'light')
    : r.removeAttribute('data-sb');
  const tb = $('#themebtn');
  if (tb) {
    const d = effTheme() === 'dark';
    tb.classList.toggle('dark', d);
    tb.setAttribute('aria-label', d ? 'Switch to light theme' : 'Switch to dark theme');
  }
}
function effTheme() {
  return themeMode === 'dark' || themeMode === 'tdark' ? 'dark' : 'light';
}
function setTheme(mode, btn) {
  if (mode === themeMode) return;
  const go = () => {
    themeMode = mode;
    try {
      localStorage.setItem(TK, mode);
    } catch (e) {}
    paintTheme();
  };
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const b = btn.getBoundingClientRect(),
      st = document.documentElement.style;
    st.setProperty('--tx', b.left + b.width / 2 + 'px');
    st.setProperty('--ty', b.top + b.height / 2 + 'px');
    document.startViewTransition(go);
  } else go();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-theme-toggle]');
  if (b) setTheme({ light: 'dark', dark: 'light', tlight: 'tdark', tdark: 'tlight' }[themeMode] || 'dark', b);
});
paintTheme();
/* Same-origin update check: version.json is replaced when a new release is deployed. No third-party requests. */
async function checkUpdate() {
  try {
    const r = await fetch('version.json?' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw 0;
    const v = String((await r.json()).version || '');
    if (/^\d+\.\d+\.\d+$/.test(v) && v !== VERSION) showUpdate(v);
  } catch (e) {}
}
let updAvail = '',
  instEv = null;
const standalone = () => {
  try {
    return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  } catch (e) {
    return false;
  }
};
if (!DESK) {
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    instEv = e;
    try {
      renderChrome();
      if (S.view === 'settings') render();
    } catch (x) {}
  });
  addEventListener('appinstalled', () => {
    instEv = null;
    toast('Wealth Ledger is installed');
    try {
      renderChrome();
    } catch (x) {}
  });
}
async function installApp() {
  if (instEv) {
    const e = instEv;
    instEv = null;
    try {
      e.prompt();
      await e.userChoice;
    } catch (x) {}
    try {
      renderChrome();
    } catch (x) {}
    return;
  }
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  modal(
    `<h2>Install Wealth Ledger</h2><div class="muted">${ios ? 'In Safari tap <b>Share</b>, then <b>Add to Home Screen</b>.' : 'In Chrome or Edge open the browser menu (three dots) and choose <b>Install Wealth Ledger</b> or <b>Add to Home screen</b>. The install icon in the address bar does the same.'}<br>Firefox on a computer cannot install web apps. Use the desktop download from the Releases page instead.</div><div class="acts"><button class="btn primary" data-act="close">Got it</button></div>`
  );
}
function agoTxt(t) {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
}
function showUpdate(v) {
  updAvail = v;
  try {
    renderChrome();
  } catch (e) {}
  if ($('#upd')) return;
  const d = document.createElement('div');
  d.id = 'upd';
  d.setAttribute('role', 'status');
  d.innerHTML = `<span>Wealth Ledger <b>v${esc(v)}</b> is available.</span><button class="btn sm primary" data-act="reload">Reload</button><button class="btn sm" data-act="updx" aria-label="Dismiss">Later</button>`;
  document.body.appendChild(d);
}
if (location.protocol.startsWith('http')) {
  setTimeout(() => {
    checkUpdate();
    dailyCheck();
  }, 4000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
