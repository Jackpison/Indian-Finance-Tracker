/* Dialogs, toasts, form pieces, icons, side menu and top bar. */
'use strict';

/* ---------- ui helpers ---------- */
let toastT;
/** Hands a file to the browser's download, and frees its memory again. */
function saveFile(name, data, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function copyText(t, msg) {
  const done = () => toast(msg || 'Copied');
  const fb = () => {
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      done();
    } catch (e) {
      toast('Copy was blocked by the browser');
    }
    ta.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, fb);
  else fb();
}
/** o.undo adds an Undo button, o.alt [label, action, value] one more, o.busy keeps it open. */
function toast(m, o) {
  o = o || {};
  const t = $('#toast');
  t.innerHTML = `<span>${esc(m)}</span>${o.alt ? `<button data-act="${o.alt[1]}" data-v="${esc(o.alt[2] || '')}">${esc(o.alt[0])}</button>` : ''}${o.undo && undoS ? '<button data-act="undo">Undo</button>' : ''}`;
  t.classList.add('on');
  clearTimeout(toastT);
  if (!o.busy) toastT = setTimeout(hideToast, o.undo || o.alt ? 9000 : 3200);
}
const hideToast = () => $('#toast').classList.remove('on');
function a11yFix(root) {
  root.querySelectorAll('select:not([aria-label]),input:not([type=hidden]):not([aria-label]),textarea:not([aria-label])').forEach(el => {
    if (el.labels && el.labels.length) return;
    const r = el.closest('.srow,.fld,.lr,td,.tools') || el.parentElement;
    const t = r && r.querySelector('.st b,label,small,b');
    const x = ((t && t.textContent) || el.placeholder || el.title || '').trim();
    if (x) el.setAttribute('aria-label', x);
  });
}
let mFocus = null;
function modal(html, cls = '') {
  const m = $('#modal'),
    fresh = m.hidden,
    sc = m.scrollTop;
  if (fresh) mFocus = document.activeElement;
  m.hidden = false;
  m.innerHTML = `<div class="sheet ${cls}" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
  const sh = m.firstElementChild,
    hh = sh.querySelector('h2,h3');
  if (hh) {
    hh.id = 'mtitle';
    sh.setAttribute('aria-labelledby', 'mtitle');
  } else sh.setAttribute('aria-label', 'Dialog');
  a11yFix(sh);
  if (fresh) {
    m.scrollTop = 0;
    sh.focus({ preventScroll: true });
  } else {
    sh.classList.add('still');
    m.scrollTop = sc;
  }
}
function closeModal() {
  const m = $('#modal');
  if (m.hidden) return;
  m.hidden = true;
  m.innerHTML = '';
  S.ax = null;
  if (mFocus && mFocus.isConnected) mFocus.focus({ preventScroll: true });
  mFocus = null;
}
/** Keeps the keyboard focus on the same control when a dialog is redrawn. */
function keep(fn) {
  const e = document.activeElement,
    id = e && e.id,
    k = e && e.dataset && e.dataset.act ? `[data-act="${e.dataset.act}"][data-v="${CSS.escape(e.dataset.v || '')}"]` : '';
  fn();
  const n = id ? $('#' + CSS.escape(id)) : k ? $('#modal ' + k) : null;
  if (n) n.focus({ preventScroll: true });
}
const sel = (id, opts, cur, extra = '') =>
  `<select id="${id}" ${extra}>${opts
    .map(o => {
      const [v, l] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`;
    })
    .join('')}</select>`;
const memberOpts = () => S.members.map(m => [m.id, m.name]);
/* ---------- views ---------- */
const TABS = [
  ['overview', 'Overview', ICON.overview, 'Summary'],
  ['bal', 'Accounts', ICON.bal],
  ['inv', 'Investments', ICON.inv, 'Wealth'],
  ['ana', 'Analytics', ICON.ana],
  ['tx', 'Transactions', ICON.tx, 'Money'],
  ['cards', 'Cards', ICON.cards],
  ['rec', 'Recurring', ICON.rec],
  ['vault', 'Vault', ICON.vault, 'Yours'],
  ['up', 'Data and imports', ICON.data]
];
const HEAD = {
  overview: ['Overview', 'What came in, went out and is left'],
  bal: ['Accounts', 'What you have and owe'],
  tx: ['Transactions', 'Every payment, searchable'],
  cards: ['Cards', 'Spent, owed and due'],
  rec: ['Recurring', 'Bills and income that repeat'],
  inv: ['Investments', 'What you own and its worth'],
  ana: ['Analytics', 'Where it goes and what changes'],
  vault: ['Vault', 'Card and ID numbers, masked'],
  up: ['Data and imports', 'Add statements, check the numbers']
};
/* the data check, for the whole family, worked out once per change */
const HEALTH = memo(() => {
  const h = E.health({ ...S, tx: HTX(), hold: HH() }, today(), 'all'),
    nr = noRate();
  if (nr.length) h.unshift({ k: 'norate', sev: 3, curs: nr });
  return h;
});
const unsortedN = memo(() =>
  HEALTH()
    .filter(x => x.k === 'recv' || x.k === 'other')
    .reduce((a, x) => a + x.n, 0)
);
const mustFix = () => HEALTH().filter(x => x.sev >= 2);
/** Every period there is, in one list. A financial year is its own entry; a month or quarter further back shows as it is. */
function periodOpts(rg) {
  const o = (v, l, on) => `<option value="${v}" ${on ? 'selected' : ''}>${l}</option>`,
    back = S.off > 0 && S.range !== 'fy',
    y0 = fyStart(+rg.mx.slice(0, 4), +rg.mx.slice(5, 7));
  return (
    (back ? o('', esc(rg.label), true) : '') +
    RANGES.filter(([k]) => k !== 'fy')
      .map(([k, l]) => o(k, { m0: 'Latest month', all: l }[k] || 'Last ' + l, !back && S.range === k))
      .join('') +
    `<optgroup label="Financial years">${Array.from({ length: fyCount() }, (_, i) => o('fy|' + i, fyLabel(y0 - i), S.range === 'fy' && S.off === i)).join('')}</optgroup>`
  );
}
function renderChrome() {
  const tb = $('#tabs'),
    mode = S.view === 'settings' ? 'set' : 'main';
  const btn = (k, l, ic, x) => `<button data-act="view" data-v="${k}">${svg(ic, 18)}<span>${l}</span>${x || ''}</button>`;
  if (tb.dataset.ready !== mode) {
    tb.innerHTML =
      mode === 'main'
        ? TABS.map(
            ([k, l, ic, g]) =>
              (g ? `<div class="navh">${g}</div>` : '') + btn(k, l, ic, k === 'up' || k === 'tx' ? `<em class="nb" id="nb-${k}"></em>` : '')
          ).join('')
        : `<button class="sback" data-act="sback">${svg(ICON.left, 18)}<span>Back to app</span></button><div class="sfind">${svg(ICON.search, 16)}<input id="sq" type="search" placeholder="Find a setting" aria-label="Find a setting" value="${esc(S.sq || '')}"></div><div id="snav"></div>`;
    tb.dataset.ready = mode;
    const br = document.querySelector('.top .brand');
    if (br) {
      const c = br.cloneNode(true);
      c.classList.add('sidebrand');
      tb.prepend(c);
    }
  }
  if (mode === 'set') $('#snav').innerHTML = setNav();
  tb.querySelectorAll('button[data-v]').forEach(b => {
    const on = b.dataset.act === 'sgo' ? S.view === 'settings' && !S.sq && b.dataset.v === S.sec : b.dataset.v === S.view;
    on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  });
  {
    const n = S.tx.length ? mustFix().length : 0,
      e = $('#nb-up');
    if (e) {
      e.textContent = n || '';
      e.title = n ? plur(n, 'thing') + ' to check' : '';
    }
  }
  {
    let ft = $('#sidefoot');
    if (!ft) {
      ft = document.createElement('div');
      ft.id = 'sidefoot';
      tb.appendChild(ft);
    }
    const st = !sy.on
        ? ['off', 'Sync is off']
        : sy.err === 'conflict'
          ? ['warn', 'Sync needs your choice']
          : sy.err
            ? ['warn', 'Sync problem']
            : ['ok', sy.last ? 'Synced ' + agoTxt(sy.last) : 'Sync is on'],
      b = bounds(),
      n = S.tx.length ? mustFix().length : 0;
    ft.innerHTML =
      (b && mode === 'main'
        ? `<button class="dcard" data-act="view" data-v="up"><span class="dcr"><i class="sfd ${n ? 'warn' : 'ok'}"></i><b>${n ? plur(n, 'thing') + ' to check' : 'Numbers look complete'}</b></span><small>${BEHIND().all.share > 0.25 ? 'Statements up to ' + fd(BEHIND().all.d) : 'Data up to ' + fd(b.mx)}</small></button>`
        : '') +
      `<div class="sfl"><button class="sfrow" data-act="sgo" data-v="sync" title="Open sync settings"><i class="sfd ${st[0]}"></i><span>${st[1]}</span></button>${lockMeta ? `<button class="sflock" data-act="locknow" title="Lock now" aria-label="Lock now">${svg(ICON.lock, 16)}</button>` : ''}</div>`;
  }
  const dk = (k, l, ic) =>
    `<button class="${S.view === k ? 'on' : ''}" data-act="view" data-v="${k}">${svg(ic || ICON[k], 20)}<span>${l}</span></button>`;
  $('#dock').innerHTML =
    dk('overview', 'Home') +
    dk('tx', 'Activity') +
    `<button class="fab" data-act="add" aria-label="Add a payment">${svg(ICON.plus, 24)}</button>` +
    dk('bal', 'Accounts') +
    `<button data-act="more" class="${['cards', 'rec', 'up', 'vault', 'ana', 'inv', 'settings'].includes(S.view) ? 'on' : ''}">${svg(ICON.dots, 20)}<span>More</span></button>`;
  $('#lockbtn').hidden = !lockMeta;
  const who = !['up', 'settings'].includes(S.view) && S.members.length > 1,
    per =
      ['overview', 'ana', 'tx', 'cards'].includes(S.view) && bounds() && !(S.view === 'ana' && ['years', 'people', 'tax'].includes(S.ana));
  {
    const h = S.view === 'settings' ? null : HEAD[S.view];
    $('#ptitle').innerHTML = h
      ? `<h1>${h[0].replace(' and imports', '<i class="lng"> and imports</i>')}</h1><span>${h[1]}</span>`
      : '<b class="pt">Settings</b>';
  }
  const rg = per ? getRange() : null,
    canB = rg && S.range !== 'all' && rg.from > rg.mn;
  $('#bar').innerHTML =
    (who
      ? `<div class="mem" role="group" aria-label="Family member"><button class="pill" aria-pressed="${S.member === 'all'}" data-act="member" data-v="all">Everyone</button>${S.members.map(m => `<button class="pill" aria-pressed="${S.member === m.id}" data-act="member" data-v="${m.id}"><span class="dot" style="--c:${m.color}"></span>${esc(m.name)}</button>`).join('')}</div>`
      : '') +
    (rg
      ? `<div class="grow"></div><div class="step"><button class="btn icon sm" data-act="pstep" data-v="1" aria-label="Earlier period" ${canB ? '' : 'disabled'}>${svg(ICON.left, 16)}</button><label class="stl"><span><b>${esc(rg.label)}</b><small>${fspan(rg.from < rg.mn && S.range === 'all' ? rg.mn : rg.from, rg.end)}</small></span>${svg(ICON.down, 14)}<select id="fysel" aria-label="Period">${periodOpts(rg)}</select></label><button class="btn icon sm" data-act="pstep" data-v="-1" aria-label="Later period" ${S.off > 0 && S.range !== 'all' ? '' : 'disabled'}>${svg(ICON.right, 16)}</button></div>
   <div class="pills" role="group" aria-label="Period">${RANGES.filter(([k]) => PMAIN.includes(k))
     .map(
       ([k, l]) => `<button class="pill" aria-pressed="${S.range === k}" data-act="range" data-v="${k}">${k === 'fy' ? 'FY' : l}</button>`
     )
     .join('')}</div>`
      : '');
}
