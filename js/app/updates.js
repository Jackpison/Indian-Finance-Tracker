/* Settings, Updates and help: one timeline of versions, installing a new one, going back, and the hosting guide. */
'use strict';

/* The page asks update.php on your own server, and that asks GitHub: the browser itself never contacts another site.
   What the last check found is remembered here, so the page and the menu can show it after a reload. */
const upd = (() => {
  try {
    return JSON.parse(localStorage.getItem('pocketbook.updates')) || {};
  } catch (e) {
    return {};
  }
})(); /* { at, daily, seen: the answer of update.php } */
const keepUpd = () => {
  try {
    localStorage.setItem('pocketbook.updates', JSON.stringify(upd));
  } catch (e) {}
};
const verCmp = (a, b) => {
  const x = a.split('.'),
    y = b.split('.');
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};
/** The newer version that was found, or ''. */
function updNew() {
  if (updAvail) return updAvail;
  const l = upd.seen && upd.seen.latest;
  return l && verCmp(l, VERSION) > 0 ? l : '';
}

/* ---------- the changelog ---------- */
let LOG = null; /* null: not loaded, []: could not be read */
async function loadLog() {
  for (const f of ['assets/changelog.md', 'CHANGELOG.md']) {
    try {
      const r = await fetch(f + '?v=' + VERSION);
      if (!r.ok) continue;
      LOG = parseLog(await r.text());
      if (LOG.length) break;
    } catch (e) {}
  }
  LOG = LOG || [];
  if (S.view === 'settings' && S.sec === 'updates' && !S.sq) render();
}
/** Release notes from GitHub also hold install steps, which the page does not need. */
const cleanNotes = t =>
  t
    .replace(/^## What's new.*$/m, '')
    .split(/^## /m)[0]
    .trim();
const parseLog = md =>
  md
    .split(/^## /m)
    .slice(1)
    .map(x => {
      const m = /^\[(\d+\.\d+\.\d+)\](?: - (\d{4}-\d\d-\d\d))?.*\n([\s\S]*)$/.exec(x);
      return m && { v: m[1], d: m[2] || '', body: m[3].trim() };
    })
    .filter(Boolean);
const mdInline = t =>
  esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
/** The little Markdown a changelog uses: headings, bullets, paragraphs. Everything is escaped first. */
function mdNotes(md) {
  let o = '',
    ul = false;
  const end = () => {
    if (ul) o += '</ul>';
    ul = false;
  };
  for (const l of md.split('\n')) {
    const h = /^#{2,4} (.+)/.exec(l),
      b = /^\s*[-*] (.+)/.exec(l);
    if (b) {
      if (!ul) o += '<ul>';
      ul = true;
      o += `<li>${mdInline(b[1])}</li>`;
    } else if (l.trim()) {
      end();
      o += h ? `<h4>${mdInline(h[1])}</h4>` : `<p>${mdInline(l)}</p>`;
    }
  }
  end();
  return `<div class="notes">${o}</div>`;
}
/** One line that says what a version brought: the start of its first points. */
function logLine(body) {
  const p = body
    .split('\n')
    .filter(l => /^[-*] /.test(l))
    .map(l => l.slice(2).replace(/[*`]/g, ''));
  return p
    .slice(0, 3)
    .map(x => x.split(/[.;]\s|\.$/)[0])
    .join('; ');
}

/* ---------- the page ---------- */
const verTag = (t, c) => `<span class="tg ${c}">${t}</span>`,
  ghBtn = (tag, l) =>
    `<a class="btn sm" href="https://github.com/${esc((upd.seen && upd.seen.repo) || 'Jackpison/Wealth-Ledger')}/releases/${tag ? 'tag/v' + esc(tag) : 'latest'}" target="_blank" rel="noopener noreferrer">${l}</a>`,
  verNode = (cls, head, ctl, body) =>
    `<li class="ver ${cls}"><div class="scard"><div class="verh"><div class="st">${head}</div>${ctl ? `<div class="sc">${ctl}</div>` : ''}</div>${body ? `<div class="verb">${body}</div>` : ''}</div></li>`;
function updView() {
  if (!LOG) {
    LOG = [];
    if (location.protocol !== 'file:') loadLog(); /* a page opened from disk may not read files */
  }
  const u = S._u || {},
    a = upd.seen || {},
    web = location.protocol.startsWith('http'),
    nw = !u.done && a.latest && verCmp(a.latest, VERSION) > 0 ? a : null,
    off = u.busy || a.auth === 'none' ? 'disabled' : '',
    mine = LOG.find(x => x.v === VERSION),
    prev = !u.done && a.previous && a.previous.version !== VERSION ? a.previous : null,
    was = prev && LOG.find(x => x.v === prev.version),
    older = LOG.filter(x => x.v !== VERSION && x !== was && !(nw && x.v === nw.latest)),
    long = mine && mine.body.length > 900 && !S._un;
  const L = [];
  if (u.done)
    L.push(
      verNode(
        'new',
        `<b>Version ${esc(u.done)} ${verTag(u.back ? 'Put back' : 'Installed', 'ok')}</b><span>Reload to start using it. Your data was not touched.</span>`,
        sbtn('Reload', 'reload', 'primary'),
        ''
      )
    );
  if (nw)
    L.push(
      verNode(
        'new',
        `<b>Version ${esc(nw.latest)} ${verTag('New', 'warn')}</b><span>${nw.published ? 'Published ' + fd(nw.published) + '. ' : ''}${a.auth === 'none' ? 'Let sync run once first: installing is checked against your passcode, which your server learns from sync.' : 'Installing asks for your passcode, checks the download and keeps the current version.'}</span>`,
        ghBtn(nw.latest, 'View on GitHub') + sbtn(u.busy === 'install' ? 'Installing…' : 'Update now', 'updinstall', 'primary', ' ' + off),
        mdNotes(cleanNotes(nw.notes || ''))
      )
    );
  L.push(
    verNode(
      'me',
      `<b>Version ${VERSION} ${verTag('You are here', 'ok')}</b><span>${DESK ? 'The desktop app does not look for updates by itself. Download the newest installer and run it over this one. Your data stays.' : upd.at ? `Checked ${agoTxt(upd.at)}${nw ? '' : ', this is the newest version'}` : 'Not checked yet'}</span>`,
      DESK
        ? sbtn('Open Releases page', 'opendl', 'primary')
        : ghBtn('', 'View on GitHub') +
            sbtn(u.busy === 'check' ? 'Checking…' : 'Check now', 'updcheck', nw ? '' : 'primary', u.busy ? ' disabled' : ''),
      (u.err ? `<p class="out" role="alert">${esc(u.err)}</p>` : '') +
        (mine ? (long ? `<div class="clip">${mdNotes(mine.body)}</div>${sbtn('Show all notes', 'updnotes')}` : mdNotes(mine.body)) : '')
    )
  );
  if (prev)
    L.push(
      verNode(
        'saved',
        `<b>Version ${esc(prev.version)} ${verTag('Saved', '')}</b><span>Kept on your server ${agoTxt(prev.at * 1000)}, ${(prev.size / 1048576).toFixed(1)} MB. Going back replaces the app only, never your data.</span>`,
        sbtn(u.busy === 'back' ? 'Going back…' : 'Go back', 'updback', '', ' ' + off),
        was ? `<details><summary>What it had</summary>${mdNotes(was.body)}</details>` : ''
      )
    );
  older.forEach((x, i) =>
    L.push(
      `<li class="ver old${i < 6 ? '' : ' far'}"><details class="scard"><summary><b>${x.v}</b><span>${esc(logLine(x.body))}</span>${x.d ? `<small>${fd(x.d)}</small>` : ''}${svg(ICON.down, 16)}</summary><div class="verb">${mdNotes(x.body)}</div></details></li>`
    )
  );
  const n = older.length - 6,
    rows =
      (a.latest && !DESK
        ? row(
            'clock',
            '#0F9C8C',
            'Check once a day',
            'When you open the app, your server asks GitHub whether a new version is out. Nothing installs by itself.',
            `<label class="sw"><input type="checkbox" data-change="upddaily" ${upd.daily !== false ? 'checked' : ''} aria-label="Check once a day"><i></i></label>`
          )
        : '') +
      (((a.latest && a.previous === undefined) || /^The release has no ZIP/.test(u.err || '')) && !u.nophp
        ? row(
            'server',
            '#E8792B',
            'The updater on your server is an older one',
            'It looks for the app under its old name, so it cannot fetch versions after 0.11.0. Take <code>update.php</code> out of the release ZIP and upload it into the <code>server</code> folder once. After that it updates itself, and you get Go back.',
            ''
          )
        : '') +
      (a.layout === 'legacy' && !u.tidied
        ? row(
            'box',
            '#6B7A90',
            'Tidy up the server folder',
            'Moves sync.php, the sync data and the saved versions into one <code>server/</code> folder. Your data and sync keep working.',
            sbtn('Tidy up', 'updtidy', '', ' ' + off)
          )
        : '') +
      (!DESK && (u.nophp || !web)
        ? row(
            'server',
            '#E8792B',
            'One-time setup on your site',
            `${web ? 'This site has no updater yet: <code>update.php</code> is missing.' : 'Updates only work on a site opened over http(s), with <code>update.php</code> on it.'} That file is in the release ZIP. Upload it next to <code>index.html</code>, or into the <code>server</code> folder, and press Check now.`,
            ''
          )
        : '');
  return (
    (LOG.length
      ? `<label class="logq">${svg(ICON.search, 16)}<input id="logq" type="search" placeholder="Search every version" aria-label="Search every version"></label>`
      : '') +
    (u.tidied ? '<p class="snote in">Server folder tidied. The PHP files now live in <code>server/</code>.</p>' : '') +
    `<ol class="vers${S._ua ? ' all' : ''}">${L.join('')}</ol>` +
    (n > 0 && !S._ua ? `<div class="vmore">${sbtn(`Show ${n} older versions`, 'updall')}</div>` : '') +
    (rows ? box('Updating', rows) : '') +
    box(
      'Help',
      row(
        'book',
        '#5B7CFA',
        'Hosting guide',
        'cPanel, GitHub Pages and other hosts, and the desktop download',
        sbtn('Open guide', 'guide')
      ) +
        row(
          'shield',
          '#12936A',
          'How your data is kept',
          'Statements are read inside this browser and stored encrypted. Nothing is sent anywhere, except the encrypted copy to your own server if you turn sync on.',
          ''
        ),
      'about'
    )
  );
}
/** Typing in "Search every version" filters the timeline in place. */
function filterLog(q) {
  const w = q.toLowerCase().trim().split(/\s+/).filter(Boolean),
    l = $('.vers');
  l.classList.toggle('all', !!w.length || !!S._ua);
  l.querySelectorAll('.ver').forEach(v => {
    const t = v.textContent.toLowerCase(),
      hit = w.every(x => t.includes(x)),
      d = v.querySelector('details');
    v.hidden = !hit;
    if (d) d.open = !!w.length && hit;
  });
}

/* ---------- talking to update.php ---------- */
const UPD_ASK = {
  install: ['Install the update', 'Enter your passcode to confirm.'],
  tidy: ['Tidy the server folder', 'Enter your passcode to confirm.'],
  back: ['Go back to the saved version', 'The app on your server is replaced with the saved one. Enter your passcode to confirm.']
};
async function updAsk(act, tok) {
  const fd2 = new FormData();
  fd2.append('api', '1');
  fd2.append('do', act);
  if (tok) fd2.append('token', tok);
  const r = await srvFetch('update.php', { method: 'POST', body: fd2, cache: 'no-store' });
  let j = null;
  try {
    j = await r.json();
  } catch (e) {}
  return { status: r.status, j };
}
async function updCall(act) {
  let tok = '';
  const a = upd.seen || {};
  if (act !== 'check') {
    const pw = await askSecret(...UPD_ASK[act]);
    closeModal();
    if (pw == null) return;
    try {
      tok = a.auth === 'config' ? pw : await syncToken(pw, a.asalt);
    } catch (e) {
      S._u = { err: 'Could not check the passcode.' };
      return render();
    }
  }
  S._u = { busy: act };
  render();
  try {
    if (act === 'check') checkUpdate();
    const { status, j } = await updAsk(act, tok);
    if (status === 404 || (!j && status !== 200))
      S._u = status === 404 ? { nophp: true } : { err: 'The updater is not set up correctly on your server (' + status + ').' };
    else if (!j || j.error) S._u = { err: (j && j.error) || 'Unexpected reply from the updater.' };
    else if (act === 'check') {
      S._u = {};
      gotUpdate(j);
    } else {
      SRV = 'server/';
      S._u = act === 'tidy' ? { tidied: true } : { done: j.version, back: act === 'back' };
    }
  } catch (e) {
    S._u = { err: 'Could not reach the updater.' };
  }
  render();
}
function gotUpdate(j) {
  upd.at = Date.now();
  upd.seen = j;
  keepUpd();
}
/** Once a day after opening, if a check has worked here before and the switch is on. */
async function dailyCheck() {
  if (DESK || !upd.seen || upd.daily === false || Date.now() - upd.at < 864e5) return;
  try {
    const { j } = await updAsk('check');
    if (!j || j.error) return;
    gotUpdate(j);
    renderChrome();
    if (updNew()) toast(`Version ${j.latest} is out`, { alt: ['See what is new', 'sgo', 'updates'] });
  } catch (e) {}
}
