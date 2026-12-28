/* The search box (Ctrl K). */
'use strict';

/* ---------- search everywhere (Ctrl K or /) ---------- */
let cmdSel = 0,
  cmdList = [],
  cmdGroups = null;
const GI = {
  Do: '<path d="M13 2L3 14h8l-1 8 10-12h-8z"/>',
  Show: ICON.people,
  Payments: ICON.tx,
  Add: ICON.plus,
  Accounts: ICON.bal,
  Settings: ICON.gear
};
/** "450 lunch meera hdfc" typed in the search box becomes a filled-in payment. */
function quickAdd(q) {
  const m = q.trim().match(/^(?:add |spent |\+ ?)?(\d[\d,]*(?:\.\d{1,2})?)\s+(.*[a-z].*)$/i);
  if (!m) return null;
  let w = m[2].split(/\s+/),
    mem = null,
    ac = null,
    cur = '';
  w = w.filter(x => {
    const y = x.toLowerCase().replace(/^@/, '');
    if (!cur && E.CURS.includes(y.toUpperCase())) {
      cur = y.toUpperCase();
      return false;
    }
    const p = S.members.find(k => k.name.toLowerCase() === y);
    if (p && !mem) {
      mem = p;
      return false;
    }
    return true;
  });
  w = w.filter(x => {
    const y = x.toLowerCase(),
      c = S.accts.filter(a => !a.closed && (!mem || a.member === mem.id) && (a.name.toLowerCase().split(/\s+/).includes(y) || a.no === y));
    if (c.length && (!ac || c.includes(ac)) && y !== 'card') {
      ac = c.length === 1 || !ac ? c[0] : ac;
      return false;
    }
    return true;
  });
  const desc = w.join(' ') || (ac ? ac.name : '');
  return { amt: m[1].replace(/,/g, ''), desc, cur, m: mem ? mem.id : ac ? ac.member : undefined, acct: ac ? ac.id : undefined };
}
function cmdItems(q) {
  const go = k => () => {
      S.view = k;
      render();
      scrollTo(0, 0);
    },
    nav = TABS.map(([k, l, ic]) => ({ g: 'Go to', t: l, i: ic, run: go(k) })),
    sets = SETS.map(([k, l, ic, , , d]) => ({
      g: 'Settings',
      t: l,
      i: ICON[ic],
      kw: d,
      run: () => settings(k)
    }));
  const act = [
    ['Add a payment', () => A.add(), 'expense spent income transfer'],
    ['Import statements', () => A.import(), 'upload file pdf csv'],
    ['Paste rows from a bank page or Excel', () => A.paste(), 'import'],
    ['Sort payments without a category', () => A.dtab({ dataset: { v: 'sort' } }), 'uncategorised unsorted'],
    ['Check for missing statements', () => A.dtab({ dataset: { v: 'check' } }), 'gaps data'],
    ['Add an account or card', () => A.acctnew({ dataset: {} }), ''],
    ['Add an investment', () => holdForm(), ''],
    ['Download a backup', () => A.bkdl(), ''],
    ...(undoS ? [[`Undo ${undoS.label}`, undo, '']] : []),
    ...(lockMeta ? [['Lock now', lockNow, '']] : []),
    ['Theme: Light', () => setTheme('light', $('#themebtn')), 'half'],
    ['Theme: Dark', () => setTheme('dark', $('#themebtn')), 'half'],
    ['Theme: Total light', () => setTheme('tlight', $('#themebtn')), ''],
    ['Theme: Total dark', () => setTheme('tdark', $('#themebtn')), '']
  ].map(([t, run, kw]) => ({ g: 'Do', t, kw, run }));
  const mem =
      S.members.length > 1
        ? [
            {
              g: 'Show',
              t: 'Everyone',
              run: () => {
                S.member = 'all';
                render();
              }
            },
            ...S.members.map(m => ({
              g: 'Show',
              t: m.name + ' only',
              run: () => {
                S.member = m.id;
                render();
              }
            }))
          ]
        : [],
    acc = S.accts.map(a => ({
      g: 'Accounts',
      t: a.name,
      i: a.type === 'card' ? ICON.cards : ICON.bal,
      sub: memOf(a.member).name,
      kw: `${a.bank || ''} ${a.no || ''}`,
      run: () => A.acctx({ dataset: { id: a.id } })
    }));
  const qq = q.trim().toLowerCase();
  if (!qq) return cmdGroups ? [...nav, ...act, ...mem, ...sets] : [...act.slice(0, 6), ...nav, ...mem, ...sets];
  const w = qq.split(/\s+/),
    hit = x => w.every(a => (x.t + ' ' + (x.kw || '') + ' ' + (x.sub || '')).toLowerCase().includes(a)),
    out = [],
    qa = quickAdd(q);
  if (!cmdGroups && S.tx.length) {
    const o = E.parseQuery(q, today());
    if (o.any) {
      const r = searchTx(o).sort((a, b) => (a.d < b.d ? 1 : -1)),
        v = r.reduce((a, t) => a + t.amt, 0);
      r.slice(0, 7).forEach(t =>
        out.push({
          g: 'Payments',
          t: t.desc,
          sub: `${fd(t.d)} · ${txAmt(t)} · ${memOf(t.m).name}`,
          run: () => A.txopen({ dataset: { id: t.id } })
        })
      );
      if (r.length)
        out.push({
          g: 'Payments',
          t: `See all ${plur(r.length, 'match', 'matches')}`,
          sub: `${sgn(v)} in total`,
          i: ICON.search,
          run: () => {
            S.member = 'all';
            gotoTx({ q });
          }
        });
    }
  }
  if (!cmdGroups && qa)
    out.push({
      g: 'Add',
      t: `Add ${money(+qa.amt, qa.amt.includes('.') ? 2 : 0, qa.cur || undefined)} for “${qa.desc}”`,
      sub: [qa.m && memOf(qa.m).name, qa.acct && acctOf(qa.acct).name].filter(Boolean).join(' · '),
      run: () => payForm(Object.fromEntries(Object.entries(qa).filter(x => x[1])))
    });
  return [...[...nav, ...act, ...mem, ...acc, ...sets].filter(hit).slice(0, 8), ...out];
}
function drawCmd() {
  cmdList = cmdItems($('#cmdq').value);
  if (cmdGroups) cmdList = cmdList.filter(x => cmdGroups.includes(x.g) || x.g === 'Settings');
  cmdSel = Math.min(cmdSel, Math.max(0, cmdList.length - 1));
  let last = '';
  $('#cmdl').innerHTML = cmdList.length
    ? cmdList
        .map((x, i) => {
          const h = x.g !== last ? `<div class="cg" role="presentation">${esc(x.g)}</div>` : '';
          last = x.g;
          return (
            h +
            `<button class="ci" role="option" data-i="${i}" aria-selected="${i === cmdSel}">${svg(x.i || GI[x.g] || '', 18)}<span class="ct">${esc(x.t)}</span>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</button>`
          );
        })
        .join('')
    : '<div class="empty">Nothing found</div>';
  const s = $('#cmdl .ci[aria-selected=true]');
  if (s) s.scrollIntoView({ block: 'nearest' });
}
function openCmd(q = '', groups = null) {
  cmdGroups = groups;
  cmdSel = 0;
  $('#cmd').hidden = false;
  $('#cmdq').value = q;
  drawCmd();
  setTimeout(() => $('#cmdq').focus(), 20);
}
function closeCmd() {
  $('#cmd').hidden = true;
}
function runCmd(i) {
  const x = cmdList[i];
  if (!x) return;
  closeCmd();
  x.run();
}
