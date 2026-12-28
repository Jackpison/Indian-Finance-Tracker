/* Settings, updates, currencies, deleting data. */
'use strict';

/* ---- backup reminder ---- */
function bkDays() {
  return bk.last ? Math.floor((Date.now() - bk.last) / 864e5) : null;
}
function bkDue() {
  if (!S.tx.length || !bk.every) return false;
  if (Date.now() < bk.snooze) return false;
  if (!bk.last) {
    if (!bk.since) {
      bk.since = Date.now();
      saveMeta();
      return false;
    }
    return Date.now() - bk.since > 7 * 864e5;
  }
  return Date.now() - bk.last > bk.every * 864e5;
}
function bkBanner() {
  if (saveFail)
    return `<div class="banner bad"><div><b>Could not save to this browser.</b> Storage may be full or blocked. Download a backup now so nothing is lost.</div><button class="btn primary sm" data-act="bkdl">Download backup</button></div>`;
  if (!bkDue()) return '';
  const d = bkDays();
  return `<div class="banner" id="bkbn"><div><b>Back up your data.</b> ${d == null ? 'You have not made a backup yet.' : `Your last backup was ${d} day${d === 1 ? '' : 's'} ago.`} Everything lives only in this browser, so a cleared cache or a lost device would take it with it.</div><div class="dna"><button class="btn primary sm" data-act="bkdl">Download backup</button><button class="btn sm" data-act="bksnooze">Remind me in a week</button></div></div>`;
}
function bkDone() {
  bk.last = Date.now();
  bk.snooze = 0;
  saveMeta();
}
/* A statement can be read with the wrong bank; rename it on accounts and on deposits/PPF read from statements. */
function renameBank(from, to, mem) {
  to = canonBank(to);
  let n = 0;
  const f = String(from || '').toLowerCase();
  if (!f || !to) return 0;
  const fix = (o, k) => {
    if ((o.bank || '').toLowerCase() !== f) return;
    o.bank = to;
    if (o[k].toLowerCase().startsWith(f)) o[k] = to + o[k].slice(f.length);
    n++;
  };
  for (const x of S.accts) if (!mem || x.member === mem) fix(x, 'name');
  for (const h of S.hold) if (!mem || h.m === mem) fix(h, 'name');
  return n;
}

function guideDlg() {
  modal(`<h2>Install &amp; hosting guide</h2><p class="sub">Wealth Ledger is one page. It needs no database and no server code, so any web host works.</p>
<div class="sec"><h2>cPanel (shared hosting)</h2></div>
<ol class="steps"><li>On a computer, download the repository ZIP from GitHub, or run <code>scripts/make-zip.sh</code> to build the ZIP.</li>
<li>In cPanel open <b>File Manager</b>, go to <code>public_html</code>, and create a folder such as <code>finance</code>.</li>
<li>Open the folder, click <b>Upload</b>, add the ZIP, then right-click it and choose <b>Extract</b>.</li>
<li>Make sure <code>index.html</code>, <code>assets/</code> and <code>vendor/</code> sit directly in that folder. Turn on <b>Show Hidden Files</b> in File Manager settings to see <code>.htaccess</code>.</li>
<li>In cPanel open <b>SSL/TLS Status</b> and run AutoSSL for the domain. The passcode lock needs HTTPS.</li>
<li>Visit <code>yourdomain.com/finance/</code>.</li>
<li>Optional: use <b>Directory Privacy</b> to add a username and password to the folder.</li></ol>
<div class="sec"><h2>Updating</h2></div><p class="muted" style="margin:0">Download the new ZIP from the GitHub Releases page and extract it over the old files, or set up automatic FTPS deploys or the one-click <code>update.php</code> (see the README, Releases and updates). Your data is never touched. Settings, Check for updates tells you when the site has a new version.</p>
<div class="sec"><h2>Cloudflare Access (optional)</h2></div>
<p class="muted" style="margin:0">Put the site behind Zero Trust: <b>Zero Trust, Access, Applications, Add, Self-hosted</b>, enter the domain and path, then add a policy that allows only your email addresses. You can skip this and use a passcode instead. They work well together.</p>
<div class="sec"><h2>Other options</h2></div>
<p class="muted" style="margin:0">GitHub Pages, Netlify, Vercel, Cloudflare Pages, Docker with nginx, Caddy, or simply open <code>index.html</code> from your computer. Ready-made files are in the <code>deploy/</code> folder. A public GitHub Pages site is public to everyone, so use a passcode and import your own data only on a site you control.</p>
<div class="note" style="margin-top:12px"><b>Your data never leaves the browser.</b> It lives on the device you import it on. Use Settings, Backup and restore, or Sync, to move it to another device.</div>
<div class="acts"><button class="btn primary" data-act="close">Done</button></div>`);
}
/* ---------- settings: one section per page, menu on the left, search across all of them ---------- */
const themeName = () => ({ light: 'Light', dark: 'Dark', tlight: 'Total light', tdark: 'Total dark' })[themeMode] || 'Light';
const SETS = [
  ['general', 'General', 'gear', '#5B7CFA', 'Your app', 'How it looks, what opens first, and installing it', themeName],
  ['family', 'Family', 'people', '#19A7CE', 'Your app', 'The people whose money is tracked here', () => String(S.members.length)],
  [
    'money',
    'Money',
    'coin',
    '#C98A00',
    'Your app',
    'Currencies and rates, and what the app learned about who you pay',
    () => (noRate().length ? ['warn', 'Rate missing'] : S.cur)
  ],
  [
    'security',
    'Security',
    'shield',
    '#12936A',
    'Keep safe',
    'Passcode, recovery key and auto-lock',
    () => (lockMeta && lockMeta.rec ? ['ok', 'On'] : ['warn', 'No recovery key'])
  ],
  [
    'backup',
    'Backup and sync',
    'box',
    '#E8792B',
    'Keep safe',
    'A backup file, and an encrypted copy on your own server for your other devices',
    () =>
      sy.on && sy.err
        ? ['warn', 'Check sync']
        : !bk.last
          ? ['warn', 'Never']
          : [bkDue() ? 'warn' : 'ok', bkDays() === 0 ? 'Today' : bkDays() + ' d ago']
  ],
  [
    'data',
    'Data tools',
    'wrench',
    '#6B7A90',
    'Upkeep',
    'Check, repair or delete what is stored',
    () => {
      const n = S.tx.length ? mustFix().length : 0;
      return n ? ['warn', n + ' to check'] : '';
    }
  ],
  [
    'updates',
    'Updates and help',
    'upd',
    '#0F9C8C',
    'Upkeep',
    'New versions, what changed in each one, and the hosting guide',
    () => (updNew() ? ['warn', 'New'] : 'v' + VERSION)
  ]
];
/* Names used by links elsewhere in the app: the section they are in now, and the part of it to scroll to. */
const SPOTS = { sync: 'backup', currency: 'money', rules: 'money', danger: 'data', appearance: 'general', about: 'updates' };
const setSt = f => {
  const v = f();
  return !v ? '' : Array.isArray(v) ? `<em class="st2 ${v[0]}">${esc(v[1])}</em>` : `<em class="st2">${esc(v)}</em>`;
};
function setNav() {
  let g = '';
  return SETS.map(([k, l, ic, c, gr, , st]) => {
    const h = gr !== g ? `<div class="navh">${gr}</div>` : '';
    g = gr;
    return (
      h +
      `<button data-act="sgo" data-v="${k}"><i class="tl" style="--c:${c}">${svg(ICON[ic], 15)}</i><span>${l}</span>${setSt(st)}</button>`
    );
  }).join('');
}
const setHead = (k, extra = '') => {
  const s = SETS.find(x => x[0] === k);
  return `<div class="shead"><i class="tl big" style="--c:${s[3]}">${svg(ICON[s[2]], 22)}</i><div><h1>${s[1]}</h1><p>${s[5]}</p></div>${extra || setSt(s[6])}</div>`;
};
const setMob = () =>
  `<div class="setmob"><button class="btn icon" data-act="sback" aria-label="Back to app">${svg(ICON.left, 18)}</button><select data-change="setsec" aria-label="Settings section">${SETS.map(([k, l]) => `<option value="${k}" ${S.sec === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
const row = (ic, c, t, d, ctl, o = {}) =>
  `<div class="srow${o.wide ? ' wide' : ''}"${o.k ? ` data-k="${o.k}"` : ''}><i class="tl" style="--c:${c}">${svg(ICON[ic], 16)}</i><div class="st"><b>${t}</b>${d ? `<span>${d}</span>` : ''}</div>${ctl ? `<div class="sc">${ctl}</div>` : ''}</div>`;
const sbtn = (l, act, cls = '', x = '') => `<button class="btn sm ${cls}" data-act="${act}"${x}>${l}</button>`,
  /** A card of rows with a heading; id is a name from SPOTS. */
  box = (t, h, id) => `${t ? `<h2 class="sgh"${id ? ` id="set-${id}"` : ''}>${t}</h2>` : ''}<div class="scard">${h}</div>`;
function currencyPart() {
  const L = usedCurs().filter(c => c !== S.cur);
  return (
    box(
      'Currencies',
      row(
        'coin',
        '#C98A00',
        'Show totals in',
        'Every account keeps its own currency. This one is used for net worth, income, spending and charts.',
        sel('scur', curOpts(), S.cur, 'data-change="cur"')
      ),
      'currency'
    ) +
    box(
      'Exchange rates',
      L.map(c => {
        const l = S.rates[c] || [],
          r = rate(c),
          x = l[l.length - 1],
          n = S.accts.filter(a => acur(a) === c).length;
        return row(
          'coin',
          r == null ? '#D64545' : '#6B7A90',
          `1 ${c}`,
          r == null
            ? 'No rate yet. Amounts in this currency count as zero in totals.'
            : `Since ${fd(x.d)}${l.length > 1 ? ` · ${plur(l.length, 'rate')} on record, each payment uses the one of its day` : ''}${n ? ` · ${plur(n, 'account')}` : ''}`,
          `<input class="rt" type="number" step="any" min="0" inputmode="decimal" id="rt-${c}" value="${r || ''}" aria-label="1 ${c} in ${S.cur}"><span class="faint">${S.cur}</span>${sbtn('Save', 'ratesave', '', ` data-v="${c}"`)}${n ? '' : sbtn('Remove', 'ratedel', '', ` data-v="${c}"`)}`
        );
      }).join('') +
        row(
          'plus',
          '#12936A',
          'Add a currency',
          'Accounts and cards can use it straight away',
          `${sel(
            'ncur',
            E.CURS.filter(c => !usedCurs().includes(c)),
            'USD',
            'aria-label="Currency"'
          )}<input class="rt" id="ncr" type="number" step="any" min="0" inputmode="decimal" placeholder="1 = ? ${S.cur}" aria-label="Rate in ${S.cur}">${sbtn('Add', 'rateadd', 'primary')}`
        )
    ) +
    `<p class="snote">Rates are typed by you, because this app never contacts another service. A new rate applies from today on; earlier payments keep the rate of their day. Paying abroad with a card also saves the rate from what you were charged.</p>`
  );
}
function rulesPart() {
  const q = (S._rq || '').toLowerCase(),
    R = Object.entries(S.rules)
      .filter(([k]) => !q || k.toLowerCase().includes(q))
      .sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    cn = {};
  for (const t of S.tx) {
    const k = ruleKey(t.desc, t.amt);
    cn[k] = (cn[k] || 0) + 1;
  }
  const n = unsortedN();
  return (
    (n
      ? box(
          '',
          row(
            'tag',
            '#E05A9B',
            `${plur(n, 'payment')} still to sort`,
            'One answer per payee',
            sbtn('Sort them', 'dtab', 'primary', ' data-v="sort"')
          )
        )
      : '') +
    box(
      'What it learned about your payees',
      (Object.keys(S.rules).length > 8
        ? `<div class="srow"><div class="st"><input id="rq" type="search" placeholder="Find a payee" value="${esc(S._rq || '')}" aria-label="Find a payee"></div></div>`
        : '') +
        (R.slice(0, 200)
          .map(
            ([k, c]) =>
              `<div class="srow"><span class="dot" style="--c:${CC[c] || '#999'}"></span><div class="st"><b>${esc(pretty(k.replace('+', '')))}</b><span>${k.endsWith('+') ? 'money in' : 'money out'} · ${plur(cn[k] || 0, 'payment')}</span></div><div class="sc"><select data-change="rulec" data-k="${esc(k)}" aria-label="Category for ${esc(k)}">${catOpts(c)}</select><button class="btn icon sm" data-act="ruledel" data-v="${esc(k)}" aria-label="Forget ${esc(k)}">${svg(ICON.x, 14)}</button></div></div>`
          )
          .join('') ||
          row(
            'tag',
            '#6B7A90',
            'Nothing yet',
            'When you change the category of a payment, the app remembers it for that payee and lists it here.',
            ''
          )),
      'rules'
    ) +
    '<p class="snote">Forgetting one puts its payments back to the automatic category.</p>'
  );
}
function syncBox() {
  return (
    (DESK
      ? box(
          'Your server',
          row(
            'bal',
            '#6B7A90',
            'Server address',
            'The web address of your own site, starting with https. Sync talks only to this address.',
            `<input id="srvurl" placeholder="Your site address" value="${esc(DESK.server())}" aria-label="Server address">${sbtn('Save', 'srvsave', 'primary')}`,
            { wide: 1 }
          )
        )
      : '') +
    box(
      'Sync between your devices',
      row(
        'sync',
        '#0E93B4',
        'Encrypted copy on your own hosting',
        'Encrypted here before it is sent, so the server only holds unreadable data. Your other devices open it with the same passcode.',
        `<span id="syncst">${syncStatus()}</span>${sy.on ? sbtn('Sync now', 'syncnow', 'primary') + sbtn('Turn off', 'syncoff') : sbtn('Connect', 'syncconnect', 'primary')}`
      ) +
        (sy.on
          ? row(
              'cal',
              '#6B7A90',
              'Last synced',
              sy.last
                ? new Date(sy.last).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) + ' · revision ' + sy.rev
                : 'Not yet',
              ''
            )
          : ''),
      'sync'
    ) +
    (sy.err && sy.err !== 'conflict' ? `<p class="snote out">${esc(sy.err)}</p>` : '') +
    '<p class="snote">On another device: open your site, type the same passcode and choose “Restore from it”. It needs sync.php on your hosting, which comes in the release ZIP.</p>'
  );
}
const SECF = {
  general: () =>
    box(
      'Look',
      `<div class="srow wide"><i class="tl" style="--c:#9B6BFF">${svg(ICON.palette, 16)}</i><div class="st"><b>Theme</b><span>Light and Dark put the menu in the opposite tone. The Total ones use one tone everywhere. The sun and moon button at the top switches within the pair you pick.</span></div><div class="themes" role="group" aria-label="Appearance">${[
        ['light', 'Light', 'dark menu'],
        ['dark', 'Dark', 'light menu'],
        ['tlight', 'Total light', 'one tone'],
        ['tdark', 'Total dark', 'one tone']
      ]
        .map(
          ([k, l, d]) =>
            `<button class="tt" data-act="theme" data-v="${k}" aria-pressed="${themeMode === k}"><span class="tp tp-${k}"><i></i><b></b></span><strong>${l}</strong><small>${d}</small></button>`
        )
        .join('')}</div></div>`,
      'appearance'
    ) +
    box(
      'Opening',
      row(
        'overview',
        '#5B7CFA',
        'Opens on',
        'The page you see after unlocking',
        sel(
          'pstart',
          [
            ['overview', 'Overview'],
            ['tx', 'Transactions'],
            ['bal', 'Accounts'],
            ['ana', 'Analytics']
          ],
          S.pf.start || 'overview',
          'data-change="pref" data-k="start"'
        )
      ) +
        row(
          'cal',
          '#E8792B',
          'Usual period',
          'Which period Overview and Analytics start with',
          sel(
            'prange',
            RANGES.filter(r => r[0] !== '10y'),
            S.pf.range || '3m',
            'data-change="pref" data-k="range"'
          )
        ) +
        row(
          'tx',
          '#12936A',
          'Payments per page',
          'In Transactions',
          sel('pper', [25, 50, 100, 200], S.pf.per || 50, 'data-change="pref" data-k="per"')
        )
    ) +
    (DESK
      ? ''
      : box(
          'On this device',
          row(
            'app',
            '#9B6BFF',
            'Install as an app',
            'Opens in its own window with an icon on your desktop or home screen, and works offline. On Android you can then share a statement from another app straight to Wealth Ledger.',
            standalone() ? '<span class="tg ok">Installed</span>' : sbtn('Install app', 'appinstall', 'primary'),
            { k: 'home screen' }
          )
        )),
  family: () =>
    box(
      '',
      S.members
        .map(m => {
          const c = memCounts(m.id);
          return `<div class="srow"><label class="mcol" style="--c:${m.color}"><input type="color" value="${m.color}" data-change="mcolor" data-id="${m.id}" aria-label="Colour for ${esc(m.name)}"></label><div class="st"><input class="plain" value="${esc(m.name)}" data-change="mname" data-id="${m.id}" aria-label="Member name"><span>${plur(c.ac, 'account')} · ${plur(c.tx, 'payment')}${c.hold ? ` · ${plur(c.hold, 'investment')}` : ''}</span></div><div class="sc">${S.members.length > 1 ? sbtn('Remove', 'mdel', 'danger', ` data-id="${m.id}"`) : ''}</div></div>`;
        })
        .join('') +
        `<div class="srow"><i class="tl" style="--c:#19A7CE">${svg(ICON.plus, 16)}</i><div class="st"><input id="newm" placeholder="Name of a family member" aria-label="Name of a family member"></div><div class="sc">${sbtn('Add', 'madd', 'primary')}</div></div>`
    ) + '<p class="snote">Who a payment belongs to follows the owner of its account. Change an owner on the Accounts page.</p>',
  money: () => currencyPart() + rulesPart(),
  security: () =>
    box(
      '',
      row(
        'lock',
        '#12936A',
        'Passcode',
        'Everything is encrypted on this device with AES-256-GCM. The passcode is never stored, so nobody can look it up for you.',
        sbtn('Change', 'chglock') + sbtn('Lock now', 'locknow')
      ) +
        row(
          'shield',
          '#0E93B4',
          'Recovery key',
          lockMeta && lockMeta.rec
            ? 'A recovery key exists. It unlocks the data in this browser if you forget the passcode. Making a new one replaces it.'
            : 'No recovery key yet. Without one, a forgotten passcode means the data in this browser is lost.',
          sbtn(lockMeta && lockMeta.rec ? 'Make a new key' : 'Make a recovery key', 'recmake', lockMeta && lockMeta.rec ? '' : 'primary')
        ) +
        row(
          'box',
          '#E8792B',
          'Recovery key opens backup files',
          'Then a forgotten passcode does not lock you out on a new device, as long as you have a backup file and the key. It also means anyone holding both can read your data, so keep them apart.',
          `<label class="sw"><input type="checkbox" data-change="recbk" ${lockMeta && lockMeta.recbk ? 'checked' : ''} ${lockMeta && lockMeta.rec ? '' : 'disabled'} aria-label="Recovery key opens backup files"><i></i></label>`,
          { k: 'forgot passcode new browser' }
        ) +
        row(
          'cal',
          '#6B7A90',
          'Auto-lock',
          'Lock after being idle',
          sel(
            'alk',
            [
              ['1', '1 min'],
              ['5', '5 min'],
              ['15', '15 min'],
              ['30', '30 min'],
              ['0', 'Never']
            ],
            String(autoLockMin),
            'data-change="autolock"'
          )
        )
    ),
  backup: () => {
    const d = bkDays(),
      late = !bk.last || bkDue();
    return (
      `<div class="scard bkh ${late ? 'warn' : 'ok'}"><i class="ring2">${svg(late ? ICON.warn : ICON.check, 24)}</i><div class="st"><b>${bk.last ? (late ? 'Time for a new backup' : 'You are backed up') : 'No backup yet'}</b><span>${bk.last ? `Last one ${d === 0 ? 'today' : plur(d, 'day') + ' ago'}. ` : ''}${plur(S.tx.length, 'payment')} and ${plur(S.accts.length, 'account')} are on this device. The file is encrypted with your passcode.</span></div><div class="sc"><button class="btn primary" data-act="bkdl">Back up now</button></div></div>` +
      box(
        'Backup files',
        row(
          'restore',
          '#5B7CFA',
          'Restore',
          'Replaces what is here with a backup file. You can undo it until you close the app.',
          sbtn('Restore…', 'bkshow'),
          { k: 'import backup json' }
        ) +
          row('clock', '#0E93B4', 'Automatic copies', 'This browser also keeps a few earlier copies by itself', sbtn('Show', 'copies')) +
          row('copy', '#6B7A90', 'Copy the backup as text', 'For a password manager or a note', sbtn('Copy', 'bkcopy')) +
          row(
            'cal',
            '#E8792B',
            'Remind me',
            'How often to nudge you for a new one',
            `<select data-change="bkevery" aria-label="Reminder interval">${[
              [7, 'Every week'],
              [30, 'Every month'],
              [90, 'Every 3 months'],
              [0, 'Never']
            ]
              .map(([v, l]) => `<option value="${v}" ${bk.every === v ? 'selected' : ''}>${l}</option>`)
              .join('')}</select>`
          ) +
          row(
            'data',
            '#12936A',
            'Browser storage',
            persisted === true
              ? 'Protected. The browser will not clear this data by itself.'
              : persisted === false
                ? 'Not protected. A browser can clear site data when it needs space, so keep regular backups.'
                : 'This browser does not say whether it protects the data.',
            `<span class="tg ${persisted ? 'ok' : 'warn'}">${persisted ? 'Protected' : 'Back up often'}</span>`
          )
      ) +
      '<div id="bkarea"></div>' +
      syncBox()
    );
  },
  data: () =>
    box(
      'Check and repair',
      row(
        'data',
        '#12936A',
        'Gaps and doubles',
        'Missing months, statements that do not join up and payments counted twice',
        sbtn('Open data check', 'dtab', 'primary', ' data-v="check"')
      ) +
        row(
          'swap',
          '#0E93B4',
          'Transfers between your accounts',
          `The same amount out of one account and into another within 3 days is not spending. ${xfCount() ? `${plur(xfCount(), 'pair')} matched so far.` : 'None matched yet.'}`,
          sbtn('Find transfers', 'xfind') + (xfCount() ? sbtn('Remove links', 'xfundo') : '')
        ) +
        row(
          'bal',
          '#5B7CFA',
          'Wrong bank name',
          'Renames the bank on every account, deposit and PPF, then merges doubles',
          `<input id="bkfrom" placeholder="Wrong, e.g. SBI" aria-label="Wrong bank name"><input id="bkto" placeholder="Right, e.g. ICICI" aria-label="Right bank name">${sbtn('Rename', 'bkfix')}`,
          { wide: 1, k: 'fix a bank name' }
        )
    ) +
    box(
      'Delete',
      row(
        'people',
        '#E8792B',
        "Delete one person's data",
        'Removes the payments, accounts, investments, vault items and import history of one person. Everyone else stays.',
        sbtn('Choose a person…', 'memwipe', 'danger')
      ) +
        row(
          'trash',
          '#D64545',
          'Delete everything',
          'Empties this browser. Download a backup first.',
          sbtn('Delete everything', 'clear', 'danger', ' id="clr"')
        ),
      'danger'
    ),
  updates: () => updView()
};
function settingsView() {
  const q = (S.sq || '').trim();
  if (!q) return `${setMob()}<div class="setp">${setHead(S.sec)}${SECF[S.sec]()}</div>`;
  return `${setMob()}<div class="setp find"><div class="shead"><div><h1>Results for “${esc(q)}”</h1></div></div>${SETS.filter(
    s => SECF[s[0]]
  )
    .map(s => `<section data-sec="${s[0]}"><h2 class="sgh">${s[1]}</h2>${SECF[s[0]]()}</section>`)
    .join('')}<p class="muted none" hidden>No setting matches.</p></div>`;
}
/** While searching: hide every row that does not match. */
function filterSettings() {
  const p = $('.setp.find');
  if (!p) return;
  const w = S.sq.toLowerCase().trim().split(/\s+/);
  let any = 0;
  p.querySelectorAll('section').forEach(s => {
    const nm = (SETS.find(x => x[0] === s.dataset.sec) || []).join(' ').toLowerCase();
    let n = 0;
    s.querySelectorAll('.srow,.bkh').forEach(r => {
      const t = (
          nm +
          ' ' +
          r.textContent +
          ' ' +
          (r.dataset.k || '') +
          [...r.querySelectorAll('input')].map(i => i.value).join(' ')
        ).toLowerCase(),
        ok = w.every(x => t.includes(x));
      r.hidden = !ok;
      if (ok) n++;
    });
    s.querySelectorAll('.scard').forEach(
      c =>
        (c.hidden =
          ![...c.querySelectorAll('.srow')].some(r => !r.hidden) && !(c.classList.contains('bkh') && !c.querySelector('.srow') && n))
    );
    s.querySelectorAll('.snote').forEach(x => (x.hidden = true));
    s.hidden = !n;
    any += n;
  });
  $('.setp .none').hidden = !!any;
}
function settings(sec) {
  closeModal();
  if (sec) S.sec = SPOTS[sec] || sec;
  S.sq = '';
  S.view = 'settings';
  render();
  const spot = SPOTS[sec] && $('#set-' + sec);
  if (spot) spot.scrollIntoView({ block: 'start' });
  else scrollTo(0, 0);
}
/* Changing the home currency: either the label was wrong all along, or totals should be converted. */
function curDialog(to) {
  const from = S.cur,
    n = S.accts.length + S.hold.length,
    multi = usedCurs().length > 1,
    r = rate(to);
  if (!n && !S.tx.length) {
    S.cur = to;
    save();
    return render();
  }
  modal(`<h2>Show totals in ${to}?</h2><p class="sub">Your accounts are kept in ${multi ? 'their own currencies' : from}. Choose what you mean.</p>
  <div class="pickc"><div><b>Convert my totals to ${to}</b><p class="muted">Accounts stay in ${multi ? 'their currencies' : from}. Net worth, spending and charts are shown in ${to}.</p><div class="fld"><label for="cdr">1 ${to} in ${from}</label><input id="cdr" type="number" step="any" min="0" inputmode="decimal" value="${r || ''}" placeholder="Today's rate"></div><button class="btn primary" data-act="curconv" data-v="${to}">Convert</button></div></div>
  ${multi ? '' : `<div class="pickc"><div><b>The amounts were in ${to} all along</b><p class="muted">Only the currency sign changes, no number does.</p><button class="btn" data-act="curlabel" data-v="${to}">Change the sign only</button></div></div>`}<div class="acts"><button class="btn" data-act="close">Cancel</button></div>`);
}
function convertHome(to, r) {
  const from = S.cur,
    d = today();
  mark('currency change');
  for (const a of S.accts) if (!a.cur) a.cur = from;
  for (const h of S.hold) if (!h.cur) h.cur = from;
  if (r && r !== rate(to)) E.setRate(S.rates, to, d, r);
  const f = 1 / rate(to);
  S.rates = E.rebaseRates(S.rates, from, to, f, d);
  for (const k in S.hist) for (const m in S.hist[k]) S.hist[k][m] *= f;
  S.cur = to;
  for (const x of [...S.accts, ...S.hold]) if (x.cur === to) delete x.cur;
  save();
}
function memCounts(id) {
  const ac = S.accts.filter(a => a.member === id).length;
  return {
    tx: S.tx.filter(t => t.m === id).length,
    ac,
    hold: S.hold.filter(h => h.m === id).length,
    vault: S.vault.filter(v => v.m === id).length
  };
}
function mwDialog(sel0, rm0) {
  const id = sel0 || S.members[0].id,
    c = memCounts(id),
    m = S.members.find(x => x.id === id);
  modal(`<h2>Delete one person's data</h2><p class="sub">Removes only what belongs to the person you choose. Everyone else's data stays. Download a backup first if you are unsure. You can undo it until you close the app.</p>
  <div class="frm"><div class="fld full"><label for="mwm">Person</label>${sel(
    'mwm',
    S.members.map(x => [x.id, x.name]),
    id,
    'data-change="mwsel"'
  )}</div></div>
  <div class="note"><div><b>${esc(m.name)}</b> has <b>${c.tx.toLocaleString('en-IN')}</b> transactions, <b>${c.ac}</b> accounts and cards, <b>${c.hold}</b> investments and <b>${c.vault}</b> vault items. Their import history is removed too, so the same files can be imported again.</div></div>
  <label class="chk"><input type="checkbox" id="mwr" ${rm0 ? 'checked' : ''} ${S.members.length < 2 ? 'disabled' : ''}> Also remove ${esc(m.name)} from the family</label>
  <div class="acts"><button class="btn" data-act="close">Cancel</button><button class="btn" data-act="bkdl">Download backup first</button><button class="btn danger" data-act="mwgo">Delete ${esc(m.name)}'s data</button></div>`);
}
function wipeMember(id, removePerson) {
  const m = S.members.find(x => x.id === id);
  if (!m) return;
  mark(`deleting ${m.name}'s data`);
  const accIds = new Set(S.accts.filter(a => a.member === id).map(a => a.id));
  for (const t of S.tx) if (t.m === id && t.xf) unlinkXf(t);
  S.tx = S.tx.filter(t => t.m !== id && !accIds.has(t.acct));
  S.accts = S.accts.filter(a => a.member !== id);
  S.hold = S.hold.filter(h => h.m !== id);
  S.vault = S.vault.filter(v => v.m !== id);
  S.uploads = S.uploads.filter(u => !(u.acct && accIds.has(u.acct)) && !(u.accts && u.accts.length && u.accts.every(x => accIds.has(x))));
  if (removePerson && S.members.length > 1) S.members = S.members.filter(x => x.id !== id);
  if (S.member === id || !S.members.some(x => x.id === S.member)) S.member = 'all';
  save();
  settings('danger');
  toast(`Deleted ${m.name}'s data`, { undo: 1 });
}
