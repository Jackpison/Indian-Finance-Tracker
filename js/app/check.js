/* The Data and imports page: what is missing, what to sort, import history. */
'use strict';

/* ---- the data check in words: what is wrong, what it does to your numbers, and the button that fixes it ---- */
const mon = k => MONS[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4);
const listN = (a, n = 3) => a.slice(0, n).join(', ') + (a.length > n ? ` and ${a.length - n} more` : '');
function sayCheck(x) {
  const a = x.a && acctOf(x.a),
    nm = a && a.name;
  switch (x.k) {
    case 'norate':
      return {
        t: `No exchange rate for ${x.curs.join(', ')}`,
        d: 'Accounts in this currency count as zero in your totals until you give a rate.',
        b: 'Set the rate',
        act: 'sgo',
        v: 'currency'
      };
    case 'break':
      return {
        t: `${nm}: ${money(x.v, 0, acur(a))} moved between ${fd(x.from)} and ${fd(x.to)} with no statement`,
        d: 'One statement ends and the next starts on a different balance, so at least one in between is missing. Spending and income for those days are incomplete.',
        b: 'Import it',
        act: 'import'
      };
    case 'gap':
      return {
        t: `${nm}: no transactions in ${listN(x.months.map(mon))}`,
        d: 'A month with nothing between two statements usually means a statement is missing. Import it so totals stay right.',
        b: 'Import it',
        act: 'import'
      };
    case 'dup':
      return {
        t: `${plur(x.n, 'payment')} may be counted twice (${money(x.v)})`,
        d: 'Same account, day and amount, brought in by two different files.',
        b: 'Compare them',
        act: 'dups'
      };
    case 'family':
      return {
        t: `${plur(x.n, 'payment')} to or from your own family (${money(x.v)})`,
        d: 'They count as spending or as unexplained income now. If the money only changed hands at home, it is neither.',
        b: 'Look at them',
        act: 'famdlg'
      };
    case 'recv':
      return {
        t: `${plur(x.n, 'payment')} received that nobody has explained (${money(x.v)})`,
        d: 'Not counted as income until you say so. It could be a friend paying you back, a refund or real income.',
        b: 'Sort them',
        act: 'dtab',
        v: 'sort'
      };
    case 'other':
      return {
        t: `${plur(x.n, 'transaction')} without a category (${money(x.v)})`,
        d: 'They count as spending, but no chart can say on what. One answer sorts every payment to the same payee.',
        b: 'Sort them',
        act: 'dtab',
        v: 'sort'
      };
    case 'cardpay':
      return {
        t: x.cards
          ? `About ${money(x.v)} of card bills has no matching card spending`
          : `${money(x.v)} of card bills, but no card statement`,
        d: 'Paying a card bill is not spending; what you bought with the card is. Import the card statements of the last 12 months to see where this money went.',
        b: 'Import card statement',
        act: 'import'
      };
    case 'past':
      return {
        t: `${plur(x.n, 'deposit')} past maturity (${money(x.v)})`,
        d: `${listN(x.names)}. Still counted in your net worth. Renew the date, or remove it if the money was paid out.`,
        b: 'Review',
        act: 'view',
        v: 'bal'
      };
    case 'nobal':
      return {
        t: `${plur(x.n, 'account')} without a balance`,
        d: `${listN(x.accts.map(i => acctOf(i).name))}. Left out of your net worth.`,
        b: 'Set balance',
        act: 'setbal',
        id: x.accts[0]
      };
    case 'soon':
      return {
        t: `${plur(x.n, 'deposit')} maturing within 30 days (${money(x.v)})`,
        d: x.hs
          .slice(0, 3)
          .map(i => S.hold.find(h => h.id === i))
          .map(h => `${h.name} on ${fd(h.maturity)}`)
          .join(' · '),
        b: 'Open',
        act: 'view',
        v: 'inv'
      };
    case 'old':
      return {
        t: `${plur(x.n, 'account')} not updated for more than 45 days`,
        d: `${listN(x.accts.map(i => acctOf(i).name))}. Import the latest statement.`,
        b: 'Import',
        act: 'import'
      };
  }
}
const checkRow = x => {
  const c = sayCheck(x);
  return `<div class="reviewq s${x.sev}"><i class="ckd" aria-hidden="true">${svg(x.sev === 1 ? ICON.info : ICON.warn, 16)}</i><div><b>${esc(c.t)}</b><span>${esc(c.d)}</span></div><button class="btn sm" data-act="${c.act}"${c.v ? ` data-v="${c.v}"` : ''}${c.id ? ` data-id="${c.id}"` : ''}>${c.b}</button></div>`;
};
function attentionCards() {
  const l = HEALTH().filter(x => !x.a || S.member === 'all' || acctOf(x.a).member === S.member);
  if (!l.length) return '';
  const n = 3;
  return `<section class="card attn" aria-label="Needs attention"><div class="ch"><div><h2 class="h">Needs attention</h2><div class="cs">Things that make the numbers on this page less complete</div></div>${l.length > n ? `<button class="btn sm link" data-act="view" data-v="up">See all ${l.length}</button>` : ''}</div>${l.slice(0, n).map(checkRow).join('')}</section>`;
}
/** What the last import did, until you close it. */
function impBanner() {
  const l = S._last;
  if (!l) return '';
  return `<section class="card done" aria-label="Import result"><i class="ckd" aria-hidden="true">${svg(ICON.check, 18)}</i><div class="dnb"><b>${esc(l.t)}</b><span>${l.bits.map(esc).join(' · ')}</span></div><div class="dna">${l.src && l.added ? `<button class="btn sm" data-act="srcview" data-id="${l.src}">See them</button>` : ''}${unsortedN() && l.added ? `<button class="btn sm" data-act="dtab" data-v="sort">Sort ${unsortedN()} unsorted</button>` : ''}${undoS ? '<button class="btn sm" data-act="undo">Undo</button>' : ''}<button class="btn icon sm" data-act="lastx" aria-label="Close">${svg(ICON.x, 15)}</button></div></section>`;
}

/* ---------- data and imports ---------- */
function dataView() {
  const L = HEALTH(),
    n = unsortedN(),
    tab = S.dtab,
    b = bounds();
  return (
    `<div class="segc tabs2" role="group" aria-label="Data">${[
      ['check', 'Add and check'],
      ['sort', `Sort payments${n ? ` <em class="cnt">${n}</em>` : ''}`],
      ['files', `Import history${S.uploads.length ? ` <em class="cnt q">${S.uploads.length}</em>` : ''}`]
    ]
      .map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" data-act="dtab" data-v="${k}">${l}</button>`)
      .join('')}</div>` + (tab === 'sort' ? sortView() : tab === 'files' ? filesView() : checkView(L, b))
  );
}
function checkView(L, b) {
  const must = L.filter(x => x.sev >= 2),
    ks = covKeys(24),
    ac = S.accts.filter(a => !a.closed && a.sub !== 'PPF' && TXA().has(a.id)),
    proof = S.accts.reduce((x, a) => x + (a.st || []).filter(s => s.v).length, 0),
    dups = S.uploads.reduce((a, x) => a + (x.dup || 0), 0);
  return `<div class="grid"><section class="card s7 drop2"><i class="dic">${svg(ICON.up, 26)}</i><h2>Drop statements here</h2><p>PDF, Excel, CSV or OFX, several at once. Passwords on PDFs are fine. The account, bank, balance, card due date and duplicates are worked out for you, and you check everything before it is saved.</p><div class="dbt"><button class="btn primary" data-act="import">${svg(ICON.file, 16)}Choose files</button><button class="btn" data-act="paste">${svg(ICON.paste, 16)}Paste rows</button><button class="btn" data-act="add">${svg(ICON.plus, 16)}Type one in</button></div><small>You can also drop files on any page, or paste them with Ctrl+V.</small></section>
   <section class="card s5 score"><div class="hrow"><span class="word ${!b ? 'warn' : must.length ? 'warn' : 'ok'}">${!b ? 'Empty' : must.length ? plur(must.length, 'thing') + ' to check' : 'Complete'}</span></div><h2 class="h">${!b ? 'Nothing imported yet' : must.length ? 'Your totals are close, but not proven' : 'As far as your files show, nothing is missing'}</h2>
    ${b ? factL([['info', `Data from ${fd(b.mn)} to <b>${fd(b.mx)}</b>`], [proof ? 'ok' : 'info', proof ? `${plur(proof, 'statement')} proven: every row matches the bank's own balance` : 'No statement proven yet. Files with a balance column can be checked row by row.'], dups && ['ok', `${dups.toLocaleString('en-IN')} duplicate rows were recognised and left out`], xfCount() && ['ok', `${plur(xfCount(), 'transfer')} between your own accounts, not counted as spending`]]) : '<p class="muted">Once a file is in, this shows which days it covers and whether its rows match the bank\'s balance.</p>'}</section>
   ${L.length ? `<section class="card s12 attn"><div class="ch"><div><h2 class="h">What to check</h2><div class="cs">Most important first, with what each one does to your numbers</div></div></div>${L.map(checkRow).join('')}</section>` : ''}
   ${ac.length ? `<section class="card s12"><div class="ch"><div><h2 class="h">What you have, month by month</h2><div class="cs">Hover a square for details</div></div></div>${covLegend()}<div class="scroll"><div class="covg">${ac.map(a => `<button class="lm" data-act="acctx" data-id="${a.id}"><span class="ln">${esc(a.name)}</span><span class="lsub">${ownTag(a.member)}</span></button>${covStrip(a, ks)}`).join('')}<span></span><span class="covx">${ks.map((k, i) => `<small>${i % 3 === 0 ? mon(k).replace(' 20', " '") : ''}</small>`).join('')}</span></div></div></section>` : ''}</div>`;
}
/** Payments nobody has explained, one line per payee. One answer sorts all of them, now and in later imports. */
function sortGroups() {
  const g = new Map();
  for (const t of HTX())
    if ((t.cat === RECV || t.cat === 'Other') && inMember(t) && !S.rules[ruleKey(t.desc, t.amt)]) {
      const k = ruleKey(t.desc, t.amt),
        e = g.get(k) || g.set(k, { k, in: t.amt > 0, n: 0, v: 0, last: '', ex: t, ac: new Set() }).get(k);
      e.n++;
      e.v += Math.abs(t.amt);
      e.ac.add(t.acct);
      if (t.d > e.last) {
        e.last = t.d;
        e.ex = t;
      }
    }
  return [...g.values()].sort((a, b) => b.v - a.v);
}
function sortView() {
  const G = sortGroups(),
    pg = G.slice(0, 40);
  if (!G.length)
    return `<section class="card empty"><i class="dic ok">${svg(ICON.check, 26)}</i><b>Everything is sorted</b><p class="muted">New payees nobody recognises will show up here after an import.</p></section>`;
  const Q = [
    ['Income', 'Income'],
    [RECV, 'Not income'],
    ['Transfers', 'My own transfer']
  ];
  return `<section class="card s12"><div class="ch"><div><h2 class="h">${plur(G.length, 'payee')} to sort</h2><div class="cs">Largest first. One answer covers every payment to or from the same payee, now and in later imports.</div></div></div><div class="srt">${pg
    .map(
      e =>
        `<div class="srtr"><div class="lm"><b class="ln">${esc(pretty(e.k.replace('+', '')))}</b><span class="lsub">${esc(e.ex.desc.slice(0, 80))}</span><span class="lsub">${plur(e.n, 'payment')} · last ${fd(e.last)} · ${esc(acctOf(e.ex.acct).name)}${e.ac.size > 1 ? ` and ${e.ac.size - 1} more` : ''} · <button class="linkb" data-act="payee" data-v="${esc(e.k.replace('+', ''))}">see them</button></span></div><span class="num ${e.in ? 'in' : ''}">${e.in ? '+' : '−'}${money(e.v)}</span><div class="srtb">${e.in ? Q.map(([c, l]) => `<button class="btn sm" data-act="srt" data-k="${esc(e.k)}" data-v="${esc(c)}">${l}</button>`).join('') : ''}<select data-change="srt" data-k="${esc(e.k)}" aria-label="Category for ${esc(pretty(e.k))}"><option value="">${e.in ? 'Refund or other…' : 'Choose a category…'}</option>${CATS.filter(
          ([n]) => n !== RECV && n !== 'Other'
        )
          .map(([n]) => `<option>${esc(n)}</option>`)
          .join('')}${e.in ? '' : '<option value="Other">Leave as Other</option>'}</select></div></div>`
    )
    .join('')}</div>${G.length > 40 ? `<p class="faint">${G.length - 40} smaller ones follow after these.</p>` : ''}</section>`;
}
/** Payees that carry a family member's name. A shop can share a first name, so you tick the ones that are really family. */
function famDlg() {
  const x = HEALTH().find(h => h.k === 'family');
  if (!x) return closeModal();
  const g = sortGroups().filter(e => x.keys.includes(e.k));
  modal(
    `<h2>Money inside the family</h2><p class="sub">These payees share a name with someone in your family. The ticked ones become transfers, so they are neither income nor spending.</p><div class="rows">${g.map(e => `<label class="lr fam"><input type="checkbox" class="famk" value="${esc(e.k)}" checked><span class="lm"><b class="ln">${esc(pretty(e.k.replace('+', '')))}</b><span class="lsub">${esc(e.ex.desc.slice(0, 70))}</span><span class="lsub">${plur(e.n, 'payment')} · ${e.in ? 'money in' : 'money out'} · last ${fd(e.last)}</span></span><span class="num ${e.in ? 'in' : ''}">${e.in ? '+' : '−'}${money(e.v)}</span></label>`).join('')}</div><div class="acts"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="famgo">Count as transfers</button></div>`
  );
}
/** Applies a category to every payment with the same payee and direction. */
function applyRule(k, cat) {
  S.rules[k] = cat;
  let n = 0;
  for (const t of S.tx)
    if (ruleKey(t.desc, t.amt) === k && !t.xf && t.cat !== cat) {
      t.cat = cat;
      n++;
    }
  return n;
}
function filesView() {
  const u = S.uploads;
  if (!u.length)
    return empty('Nothing imported yet', 'Every file you import is listed here with what it added, and can be taken back out.');
  return `<section class="card s12"><div class="ch"><div><h2 class="h">Import history</h2><div class="cs">Removing a file takes out only what it added: its payments, balance and any deposits it created.</div></div><button class="btn sm primary" data-act="import">Import files</button></div><div class="scroll"><table class="tbl ftbl"><thead><tr><th>File</th><th>Account</th><th>Period</th><th class="r">Added</th><th class="r">Left out</th><th></th></tr></thead><tbody>${u.map(x => `<tr><td><b>${esc(x.name)}</b>${x.ok ? ' <span class="tg ok">Adds up</span>' : ''}${x.holds ? ` <span class="tg">+${x.holds} investments</span>` : ''}<small>Imported ${new Date(x.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</small></td><td>${x.kind === 'tx' ? (x.accts && x.accts.length > 1 ? x.accts.length + ' accounts' : esc(acctOf(x.acct).name)) + ' ' + ownTag(acctOf(x.acct).member) : '<span class="tg">Holdings</span>'}</td><td class="muted nw2">${x.from ? fspan(x.from, x.to) : '—'}</td><td class="r num">${x.added}${x.kind !== 'tx' ? ` · ${x.updated} updated` : ''}</td><td class="r num faint">${x.dup || 0}</td><td class="r nw2">${x.kind === 'tx' ? `<button class="btn sm" data-act="srcview" data-id="${x.id}">See</button> ` : ''}<button class="btn sm danger" data-act="updel" data-id="${x.id}">Remove</button></td></tr>`).join('')}</tbody></table></div></section>`;
}
function pasteDlg() {
  modal(
    `<h2>Paste rows</h2><p class="sub">Copy the table from your bank's website, Excel or Google Sheets, including the header row, and paste it here.</p><div class="fld"><label for="ptxt">Rows</label><textarea id="ptxt" rows="10" spellcheck="false" placeholder="Date	Description	Withdrawal	Deposit	Balance"></textarea></div><div class="acts"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="pastego">Read them</button></div>`,
    'wide'
  );
}
/** Payments that two files brought in twice, side by side. */
function dupDlg() {
  const P = E.duplicates(S.tx);
  if (!P.length) {
    closeModal();
    return toast('No possible duplicates left');
  }
  const fn = id => {
    const u = S.uploads.find(x => x.id === id);
    return u ? u.name : 'by hand';
  };
  modal(
    `<h2>Counted twice?</h2><p class="sub">Same account, day and amount in two different files. Remove the second copy, or keep both if they really are two payments.</p><div class="scroll prev">${P.slice(
      0,
      60
    )
      .map(
        ([a, b]) =>
          `<div class="dup"><div><b class="num">${money2(a.amt, acctOf(a.acct).cur)}</b><small>${fd(a.d)} · ${esc(acctOf(a.acct).name)}</small></div><div><span>${esc(a.desc)}</span><small>${esc(fn(a.src))}</small><span>${esc(b.desc)}</span><small>${esc(fn(b.src))}</small></div><div class="srtb"><button class="btn sm danger" data-act="dupdel" data-id="${b.id}">Remove copy</button><button class="btn sm" data-act="dupkeep" data-id="${b.id}">Keep both</button></div></div>`
      )
      .join(
        ''
      )}</div><div class="acts"><button class="btn danger" data-act="dupall">Remove all ${P.length} copies</button><span class="grow"></span><button class="btn primary" data-act="close">Done</button></div>`,
    'wide'
  );
}
