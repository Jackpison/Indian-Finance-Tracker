/* Encrypted storage in this browser: IndexedDB, passcode, lock, recovery key, passcode changes. */
'use strict';

/* ---------- storage: IndexedDB, optional AES-256-GCM passcode lock ---------- */
const CAN_CRYPTO = !!(window.crypto && crypto.subtle);
const b64 = buf => {
  const u = new Uint8Array(buf);
  let o = '';
  for (let i = 0; i < u.length; i += 0x8000) o += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(o);
};
const ub64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
/* One IndexedDB store of named records. localStorage stands in only when the browser has no IndexedDB at all (some private windows). */
let _db = null;
const getDB = () =>
  _db ||
  (_db = new Promise((res, rej) => {
    const r = indexedDB.open('portfolio-db', 1); /* the name from before the app was renamed: changing it would lose the data */
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => {
      r.result.onclose = r.result.onversionchange = () => {
        r.result.close();
        _db = null; /* the browser closed it: the next call opens it again */
      };
      res(r.result);
    };
    r.onerror = () => rej(r.error);
  }));
const LS = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem('ift.' + k)) || undefined;
    } catch (e) {
      return undefined;
    }
  },
  set(k, v) {
    localStorage.setItem('ift.' + k, JSON.stringify(v));
  },
  del(k) {
    try {
      localStorage.removeItem('ift.' + k);
    } catch (e) {}
  }
};
/**
 * Runs fn in one read-write transaction: everything in it is stored, or nothing is.
 * fn gets { get(key, callback), set(key, value), del(key), stop() }. Resolves to false when fn called stop(), rejects when the write failed.
 */
async function kvTx(fn) {
  let db;
  try {
    db = await getDB();
  } catch (e) {
    _db = null;
    let stopped = false;
    const todo = [];
    fn({
      get: (k, cb) => cb(LS.get(k)),
      set: (k, v) => todo.push(() => LS.set(k, v)),
      del: k => todo.push(() => LS.del(k)),
      stop: () => (stopped = true)
    });
    if (!stopped) todo.forEach(f => f());
    return !stopped;
  }
  return new Promise((res, rej) => {
    const t = db.transaction('kv', 'readwrite'),
      o = t.objectStore('kv');
    let stopped = false,
      broke = null;
    t.oncomplete = () => res(true);
    t.onabort = () => (stopped ? res(false) : rej(broke || t.error || new Error('The browser stopped the save')));
    fn({
      get(k, cb) {
        o.get(k).onsuccess = e => {
          try {
            cb(e.target.result);
          } catch (x) {
            broke = x;
            try {
              t.abort();
            } catch (y) {} /* already stopped */
          }
        };
      },
      set: (k, v) => o.put(v, k),
      del: k => o.delete(k),
      stop() {
        stopped = true;
        t.abort();
      }
    });
  });
}
async function kvGet(k) {
  try {
    const db = await getDB();
    return await new Promise((res, rej) => {
      const q = db.transaction('kv').objectStore('kv').get(k);
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  } catch (e) {
    return LS.get(k);
  }
}
const kvSet = (k, v) =>
  kvTx(t => t.set(k, v)).catch(e => {
    console.error('Could not save', k, e);
    return false;
  });
const canonBank = b =>
  window.PFStmt
    ? PFStmt.canonBank(b)
    : String(b || '')
        .trim()
        .toUpperCase();
const TE = new TextEncoder(),
  TD = new TextDecoder();
async function deriveKey(pass, salt, iter) {
  const km = await crypto.subtle.importKey('raw', TE.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt'
  ]);
}
async function encStr(key, str) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), ct: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, TE.encode(str))) };
}
async function decStr(key, r) {
  return TD.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(r.iv) }, key, ub64(r.ct)));
}
async function tryKey(pass, lm) {
  try {
    const key = await deriveKey(pass, ub64(lm.salt), lm.iter);
    if ((await decStr(key, lm.check)) === 'ift-ok') return key;
  } catch (e) {}
  return null;
}
/* Recovery key: 25 random characters. It encrypts a copy of the passcode kept only in this browser's lock settings, so a forgotten passcode can be recovered here. Needs the key AND this browser's data. */
const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  recNorm = k =>
    String(k || '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
function newRecKey() {
  const u = crypto.getRandomValues(new Uint8Array(25));
  let s = '';
  for (const x of u) s += B32[x % 32];
  return s.match(/.{5}/g).join('-');
}
async function wrapRec(pw) {
  const key = newRecKey(),
    salt = crypto.getRandomValues(new Uint8Array(16)),
    iter = 100000,
    k = await deriveKey(recNorm(key), salt, iter),
    w = await encStr(k, pw);
  return { key, rec: { salt: b64(salt), iter, iv: w.iv, ct: w.ct } };
}
async function recPass(key, rec) {
  try {
    return await decStr(await deriveKey(recNorm(key), ub64(rec.salt), rec.iter), rec);
  } catch (e) {
    return null;
  }
}
let afterRec = null;
function showRecKey(key, why) {
  modal(
    `<h2>Your recovery key</h2><p class="sub">${why || 'If you ever forget your passcode, this key unlocks the data in this browser.'} It is shown <b>once</b>. Write it down or save it somewhere safe, away from this device. Anyone with it and this browser could unlock your data.</p><div class="reckey" id="reckey">${esc(key)}</div><div class="acts"><button class="btn" data-act="reccopy">Copy</button><button class="btn" data-act="recdl">Save as file</button><button class="btn primary" data-act="recdone">I have saved it</button></div>`
  );
}
let bk = { last: 0, every: 30, snooze: 0, since: 0 },
  lockMeta = null,
  lockKey = null,
  autoLockMin = 5,
  booted = false,
  saveT = null,
  savingP = Promise.resolve(),
  pendingRec = null;
/* ---------- the data format ----------
   DATA_V goes up when a change would make an older version of the app misread the data. Add the step to MIGRATE at the same time.
   Data from a newer version is never opened, so an old copy of the app cannot damage it. Keys this version does not know are kept as they are. */
const DATA_KEYS = ['tx', 'hold', 'uploads', 'vault', 'members', 'accts', 'rules', 'cur', 'order', 'rates', 'hist', 'pf', 'v'],
  DATA_V = 3,
  MIGRATE = { 2: migrate2 };
function snapshot() {
  const o = { ...S._other };
  DATA_KEYS.forEach(k => (o[k] = S[k]));
  return JSON.stringify(o);
}
/** An error whose message is meant for the person using the app. */
const sayErr = m => Object.assign(new Error(m), { say: true });
const why = (e, other) => (e && e.say ? e.message : other);
const OKID = /^[\w.:|+@-]{1,80}$/,
  okId = x =>
    x == null || (typeof x === 'string' && OKID.test(x))
      ? x
      : String(x)
          .replace(/[^\w.:|+@-]/g, '_')
          .slice(0, 80);
/**
 * Data from a file, a server or an older version, made safe to use: lists are lists, ids cannot carry markup, and a payment without
 * a real date or amount is left out (counted in S._bad) instead of breaking every page.
 */
function readData(j) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw sayErr('This does not hold any app data.');
  if ((j.v || 1) > DATA_V)
    throw sayErr('This data was saved by a newer version of the app. Update the app on this device first. Nothing was changed.');
  const o = {},
    list = k => (Array.isArray(j[k]) ? j[k].filter(x => x && typeof x === 'object') : []),
    ids = (l, ...f) => {
      for (const x of l) for (const k of f) if (x[k] !== undefined) x[k] = okId(x[k]);
      return l;
    },
    map = k => (j[k] && typeof j[k] === 'object' && !Array.isArray(j[k]) ? j[k] : {}),
    cur = c => (/^[A-Z]{3}$/.test(c) ? c : undefined);
  const tx = ids(list('tx'), 'id', 'acct', 'm', 'src', 'xf').filter(t => /^\d{4}-\d\d-\d\d$/.test(t.d) && Number.isFinite(t.amt));
  o._bad = list('tx').length - tx.length;
  for (const t of tx) {
    if (typeof t.desc !== 'string') t.desc = String(t.desc ?? '');
    if (t.cat && !Object.hasOwn(CC, t.cat)) t.cat = 'Other';
  }
  o.tx = tx;
  o.hold = ids(list('hold'), 'id', 'm');
  for (const h of o.hold) h.value = +h.value || 0;
  o.uploads = ids(list('uploads'), 'id', 'acct');
  for (const u of o.uploads) if (u.accts) u.accts = Array.isArray(u.accts) ? u.accts.map(okId) : undefined;
  o.vault = ids(list('vault'), 'id', 'm');
  o.members = ids(list('members'), 'id');
  o.members.forEach((m, i) => {
    m.name = String(m.name ?? 'Person ' + (i + 1));
    if (!/^#[0-9a-f]{3,8}$/i.test(m.color)) m.color = MCOL[i % MCOL.length];
  });
  if (!o.members.length) o.members = [{ id: 'me', name: 'Me', color: MCOL[0] }];
  o.accts = ids(list('accts'), 'id', 'member');
  for (const a of o.accts) a.name = String(a.name ?? 'Account');
  for (const x of [...o.accts, ...o.hold]) if (x.cur !== undefined && !cur(x.cur)) delete x.cur;
  for (const k of ['rules', 'rates', 'hist', 'pf']) o[k] = map(k);
  o.cur = cur(j.cur) || 'INR';
  o.order = typeof j.order === 'string' ? j.order : '';
  o.v = j.v || 1;
  o._other = Object.fromEntries(Object.entries(j).filter(([k]) => !DATA_KEYS.includes(k) && !Object.hasOwn(S, k)));
  return o;
}
/** Puts data in place of what is open. Throws, having changed nothing, when it cannot be used. */
function applyState(j) {
  Object.assign(S, readData(j || {}));
  S._rv = (S._rv || 0) + 1;
  for (const t of S.tx) if (!t.cat) t.cat = categorize(t.desc, t.amt);
  if (S.pf.range && !S._pfd) S.range = S.pf.range;
  if (S.pf.per) S.limit = S.pf.per;
  if (S.pf.start && !S._pfd && S.view === 'overview') S.view = S.pf.start;
  S._pfd = 1;
  repairData();
  /* version 3: payees have fuller names. Saved choices move first, so that the older steps find them. */
  if (S.v < 3) E.moveRules(S.rules, S.tx);
  for (let v = S.v + 1; v <= DATA_V; v++) if (MIGRATE[v]) MIGRATE[v]();
  S.v = DATA_V;
  regular();
}
/* Before 0.10 every credit nobody recognised was called Income. Those now go to "Money received" unless there is evidence of income.
   Payments you categorised yourself (a rule exists) or typed in by hand are left alone. */
function migrate2() {
  let n = 0;
  for (const t of S.tx) {
    if (t.amt <= 0 || !t.src || t.xf || (NONSPEND.has(t.cat) && t.cat !== 'Income') || S.rules[mkey(t.desc)]) continue;
    const c = categorize(t.desc, t.amt);
    if (c !== t.cat) {
      t.cat = c;
      n++;
    }
  }
  const back = regular();
  S._mig = Math.max(0, n - back);
}
/* People and firms that pay you every month are income, even when the narration does not say salary. */
function regular() {
  const l = E.regularPayers(S.tx, S.rules, S.cur === 'INR' ? 5000 : 100);
  for (const t of l) t.cat = 'Income';
  return l.length;
}
/* Tidy-up that runs whenever data is loaded: merges one account that got split by letter case, drops
   deposits that an older statement listed but a newer one no longer does. Reports what it changed. */
function repairData() {
  const r = { acct: 0, tx: 0, fd: 0 };
  for (const a of S.accts)
    if (a.bank) {
      const nb = canonBank(a.bank);
      if (nb !== a.bank) {
        const old = a.bank;
        a.bank = nb;
        if (a.name.toLowerCase().startsWith(old.toLowerCase())) a.name = nb + a.name.slice(old.length);
      }
    }
  for (const h of S.hold)
    if (h.bank) {
      const nb = canonBank(h.bank);
      if (nb !== h.bank) {
        const old = h.bank;
        h.bank = nb;
        if (h.name && h.name.toLowerCase().startsWith(old.toLowerCase())) h.name = nb + h.name.slice(old.length);
      }
    }
  const seen = new Map();
  for (const a of [...S.accts]) {
    if (!a.no || !a.bank) continue;
    const k = [a.bank, a.no, a.member, a.type].join('|'),
      f = seen.get(k);
    if (!f) {
      seen.set(k, a);
      continue;
    }
    const cnt = m => {
        const o = new Map();
        for (const t of S.tx)
          if (t.acct === m.id) {
            const q = t.d + '|' + t.amt + '|' + t.desc.toLowerCase();
            o.set(q, (o.get(q) || 0) + 1);
          }
        return o;
      },
      cf = cnt(f);
    for (const t of S.tx.filter(x => x.acct === a.id)) {
      const q = t.d + '|' + t.amt + '|' + t.desc.toLowerCase(),
        n = cf.get(q) || 0;
      if (n > 0) {
        cf.set(q, n - 1);
        if (t.xf) unlinkXf(t);
        t._del = 1;
        r.tx++;
      } else t.acct = f.id;
    }
    S.tx = S.tx.filter(t => !t._del);
    if ((a.balAsOf || '') > (f.balAsOf || '')) {
      f.bal = a.bal;
      f.balAsOf = a.balAsOf;
    }
    if (a.sub && !f.sub) f.sub = a.sub;
    if (a.limit && !f.limit) f.limit = a.limit;
    for (const u of S.uploads) {
      if (u.acct === a.id) u.acct = f.id;
      if (u.accts) u.accts = [...new Set(u.accts.map(x => (x === a.id ? f.id : x)))];
    }
    S.accts = S.accts.filter(x => x !== a);
    r.acct++;
  }
  const grp = new Map();
  for (const h of S.hold)
    if (isStmHold(h) && h.type === 'FD / RD' && h.asof) {
      const k = h.m + '|' + (h.bank || '').toLowerCase(),
        g = grp.get(k);
      if (!g || h.asof > g) grp.set(k, h.asof);
    }
  const before = S.hold.length;
  S.hold = S.hold.filter(
    h => !(isStmHold(h) && h.type === 'FD / RD' && h.asof && h.asof < grp.get(h.m + '|' + (h.bank || '').toLowerCase()))
  );
  r.fd = before - S.hold.length;
  if (r.acct || r.tx || r.fd) {
    matchTransfers();
    S._rep = r;
  }
  return r;
}
const metaRec = () => ({
  lock: lockMeta,
  autoLock: autoLockMin,
  bk,
  sync: sy.on || sy.never ? { on: sy.on ? 1 : 0, never: sy.never ? 1 : 0, rev: sy.rev, last: sy.last, asalt: sy.asalt } : null
});
const saveMeta = () => kvSet('meta', metaRec());
function save() {
  S._rv = (S._rv || 0) + 1;
  if (!booted || frozen) return;
  clearTimeout(saveT);
  saveT = setTimeout(flush, 250);
}
/* Saving is defensive: never overwrite newer data written by another tab, keep rolling automatic copies, and say so when a write fails. */
let stateTs = 0,
  frozen = false,
  saveFail = false,
  savedRv = -1,
  persisted = null;
const recN = r =>
  r && typeof r.n === 'number'
    ? r.n
    : r && !r.enc && r.json
      ? (() => {
          try {
            return JSON.parse(r.json).tx.length;
          } catch (e) {
            return 0;
          }
        })()
      : null;
function freeze() {
  frozen = true;
  modal(
    `<h2>Changed in another tab</h2><p class="sub">Wealth Ledger is open in another tab or window and saved newer data there. To protect it, this tab stopped saving. Nothing was overwritten.</p><div class="acts"><button class="btn primary" data-act="reload">Reload to continue</button></div>`
  );
}
/* What the investments are worth this month, per person, so their history builds up by itself. */
function recHist() {
  if (!S.hold.length) return;
  const o = {};
  for (const h of HH()) o[h.m] = Math.round((o[h.m] || 0) + h.value);
  S.hist[today().slice(0, 7)] = o;
}
/* Copies of the data beside the main one ('state'), so there is something to go back to. See copiesDialog(). */
const COPIES = [
  ['state.bak', 'Twin of the main copy'],
  ['state.prev', 'A little earlier'],
  ['state.day', 'Start of the last day you used it'],
  ['state.before', 'Before an app update changed the data']
];
/**
 * Writes the data now. Resolves to true when it is stored, false when it is not (the banner says so and the next change tries again).
 * newKey: the passcode has just been set or changed. The lock settings then go in the same transaction as the data they open, and copies
 * made with the old passcode are removed.
 */
async function flush(newKey) {
  clearTimeout(saveT);
  saveT = null;
  if (!booted || frozen || (lockMeta && !lockKey)) return false;
  const rv = S._rv;
  if (rv === savedRv && newKey !== true) return true; /* nothing changed since the last save */
  recHist();
  const n = S.tx.length,
    json = snapshot(),
    rec = lockMeta ? { enc: true, ...(await encStr(lockKey, json)) } : { enc: false, json };
  const write = async () => {
    let ok = false;
    try {
      ok = await kvTx(t =>
        t.get('state', cur => {
          if (cur && cur.ts > stateTs) return t.stop(); /* another tab saved something newer */
          rec.ts = Math.max(Date.now(), stateTs + 1);
          rec.n = n;
          t.set('state', rec);
          t.set('state.bak', rec);
          if (newKey === true) {
            t.set('meta', metaRec());
            for (const k of ['state.prev', 'state.day', 'state.before']) t.del(k);
          } else if (cur && recN(cur) > 0) {
            const day = new Date().toISOString().slice(0, 10);
            t.get('state.prev', p => (!p || rec.ts - (p.at || 0) > 6e5) && t.set('state.prev', { ...cur, at: rec.ts }));
            t.get('state.day', d => (!d || d.day !== day) && t.set('state.day', { ...cur, day }));
          }
        })
      );
      if (!ok) {
        freeze();
        return false;
      }
      stateTs = rec.ts;
      savedRv = rv;
      LS.del('state');
      syncSoon();
    } catch (e) {
      console.error(e);
    }
    if (saveFail === ok) {
      saveFail = !ok;
      render();
    }
    return ok;
  };
  return (savingP = savingP.then(write, write));
}
addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
});
addEventListener('pagehide', () => {
  flush();
});
/** The data in a stored record. Rejects when the key does not fit or the record is damaged. */
const readRec = async (rec, key) => JSON.parse(rec.enc ? await decStr(key, rec) : rec.json);
/** Every stored copy that holds payments, newest first. */
async function copies() {
  const l = [];
  for (const [k, l0] of COPIES) {
    const r = await kvGet(k);
    if (r && recN(r) > 0) l.push({ k, label: l0, rec: r });
  }
  return l.sort((a, b) => (b.rec.ts || 0) - (a.rec.ts || 0));
}
const stopped = (h, t) => {
  frozen = true;
  booted = true;
  modal(`<h2>${h}</h2><p class="sub">${t}</p><div class="acts"><button class="btn primary" data-act="reload">Reload</button></div>`);
};
async function boot() {
  try {
    if (navigator.storage && navigator.storage.persist) persisted = await navigator.storage.persist();
  } catch (e) {}
  const meta = (await kvGet('meta')) || {};
  lockMeta = meta.lock || null;
  if (meta.sync) Object.assign(sy, meta.sync);
  autoLockMin = meta.autoLock ?? 5;
  bk = { ...bk, ...(meta.bk || {}) };
  let rec = await kvGet('state');
  const shadow = LS.get('state'); /* versions up to 0.10 put a save here when the browser's storage was full */
  if (shadow && shadow.ts > ((rec && rec.ts) || 0)) rec = shadow;
  stateTs = (rec && rec.ts) || 0;
  if (lockMeta) {
    pendingRec = rec;
    showLock();
    return;
  }
  if (rec && rec.enc)
    return stopped(
      'Passcode settings are missing',
      'Your saved data is encrypted, but the passcode settings that unlock it were not found in this browser. Nothing was changed or deleted. Reload to try again, or restore a backup file.'
    );
  if (rec) {
    try {
      applyState(await readRec(rec));
    } catch (e) {
      console.error(e);
      return stopped(
        'Saved data could not be read',
        why(e, 'It is still on this device and was left untouched. Reload to try again, or restore a backup file.')
      );
    }
  }
  if (!recN(rec)) gateAlt = ((await copies()).find(c => !c.rec.enc) || {}).rec || null;
  showGate(recN(rec) > 0);
}
function reportRepair() {
  if (S._bad) toast(`${plur(S._bad, 'damaged payment')} without a date or amount left out`);
  delete S._bad;
  const r = S._rep;
  if (!r) return;
  delete S._rep;
  save();
  const bits = [
    r.acct ? `merged ${r.acct} duplicate account${r.acct > 1 ? 's' : ''}` : '',
    r.tx ? `removed ${r.tx} repeated transaction${r.tx > 1 ? 's' : ''}` : '',
    r.fd ? `dropped ${r.fd} closed deposit${r.fd > 1 ? 's' : ''}` : ''
  ].filter(Boolean);
  toast('Tidied your data: ' + bits.join(', '));
}
function recoverDialog(alt) {
  const n = recN(alt),
    when = alt.ts ? new Date(alt.ts).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'earlier';
  modal(
    `<h2>Recover your data?</h2><p class="sub">The main copy is empty, but an automatic copy from <b>${esc(when)}</b> with <b>${n.toLocaleString('en-IN')} transactions</b> was found on this device.</p><div class="acts"><button class="btn" data-act="close">Start empty</button><button class="btn primary" id="rcv">Restore it</button></div>`
  );
  $('#rcv').onclick = () => {
    try {
      applyState(JSON.parse(alt.json));
      save();
      closeModal();
      render();
      toast('Data restored from the automatic copy');
    } catch (e) {
      toast('That copy could not be read');
    }
  };
}
let gateAlt = null;
function showGate(hasData) {
  const g = $('#gate');
  g.hidden = false;
  $('#gatenote').textContent = hasData
    ? 'Your data on this device is not locked yet. Choose a passcode and it will be encrypted straight away.'
    : 'Everything you add is encrypted with this passcode, on this device, before it is stored.';
  setTimeout(() => {
    const a = document.activeElement;
    if (!a || a === document.body) $('#gpw1').focus();
  }, 50);
}
async function gateGo() {
  const err = m => {
    $('#gateerr').textContent = m;
  };
  if (!CAN_CRYPTO) return err('Encryption needs an HTTPS connection (or localhost).');
  const p1 = $('#gpw1').value;
  syncPass = p1;
  if (p1.length < 10) return err('Use at least 10 characters. A few words in a row work well.');
  if (p1 !== $('#gpw2').value) return err('The two passcodes do not match.');
  const b = $('#gatego');
  b.disabled = true;
  b.textContent = 'Securing…';
  try {
    await new Promise(r => setTimeout(r, 30));

    const salt = crypto.getRandomValues(new Uint8Array(16)),
      iter = 600000,
      key = await deriveKey(p1, salt, iter);
    lockMeta = { salt: b64(salt), iter, check: await encStr(key, 'ift-ok') };
    lockKey = key;
    const wr = await wrapRec(p1);
    lockMeta.rec = wr.rec;
    $('#gate').hidden = true;
    $('#gpw1').value = $('#gpw2').value = '';
    booted = true;
    if (!(await flush(true))) throw new Error('this browser did not store it. Free some space and try again.');
    lastAct = Date.now();
    render();
    reportRepair();
    {
      const ga = gateAlt;
      gateAlt = null;
      afterRec = ga ? () => recoverDialog(ga) : null;
      showRecKey(wr.key, 'Your passcode is set.');
    }
  } catch (e) {
    console.error(e);
    err('Could not create the passcode: ' + ((e && e.message) || e));
    b.disabled = false;
    b.textContent = 'Create passcode';
  }
}
async function gateRestore() {
  const err = m => {
    $('#gateerr').textContent = m;
  };
  const pw = $('#gpw1').value;
  if (!pw) return err('Type the passcode you use on your other devices in the first box, then press this again.');
  const b = $('#gatefetch');
  b.disabled = true;
  const was = b.textContent;
  b.textContent = 'Restoring…';
  try {
    const info = await syncCall({ a: 'info' });
    if (!info.exists) throw new Error('Nothing is stored on this server yet.');
    const tok = await syncToken(pw, info.asalt),
      j = await syncCall({ a: 'pull', token: tok }),
      bl = j.blob,
      key = await tryKey(pw, bl.lock);
    if (!key) throw new Error('Wrong passcode');
    applyState(JSON.parse(await decStr(key, bl)));
    lockMeta = { salt: bl.lock.salt, iter: bl.lock.iter, check: bl.lock.check };
    lockKey = key;
    Object.assign(sy, { on: true, rev: j.rev, last: Date.now(), asalt: info.asalt, tok });
    syncPass = pw;
    $('#gate').hidden = true;
    $('#gpw1').value = $('#gpw2').value = '';
    booted = true;
    sy.noSoon = true;
    try {
      await flush(true);
    } finally {
      sy.noSoon = false;
    }
    lastAct = Date.now();
    render();
    toast('Restored from your server');
  } catch (e) {
    err(e.message);
    b.disabled = false;
    b.textContent = was;
  }
}
function showLock() {
  const l = $('#lock');
  l.hidden = false;
  setTimeout(() => {
    const a = document.activeElement;
    if (!a || a === document.body) $('#lockpw').focus();
  }, 50);
}
const lfGet = () => {
    try {
      return JSON.parse(localStorage.getItem('pf.lf') || '{}');
    } catch (e) {
      return {};
    }
  },
  lfPut = o => {
    try {
      o ? localStorage.setItem('pf.lf', JSON.stringify(o)) : localStorage.removeItem('pf.lf');
    } catch (e) {}
  };
let lockFails = lfGet().n || 0,
  lockWait = lfGet().until || 0,
  lockRec = false;
/** Opens the main record, or the newest copy that this key fits. Resolves to true when it had to use a copy. */
async function openSaved(key) {
  let bad = null;
  if (pendingRec) {
    try {
      const j = await readRec(pendingRec, key);
      if ((j.v || 1) < DATA_V) await kvSet('state.before', { ...pendingRec, v: j.v || 1 });
      applyState(j);
      return false;
    } catch (e) {
      if (e.say) throw e;
      bad = e;
    }
  }
  for (const c of await copies()) {
    try {
      applyState(await readRec(c.rec, key));
      return true;
    } catch (e) {
      if (e.say) throw e;
    }
  }
  if (bad) throw bad;
  applyState({});
  return false;
}
async function doUnlock() {
  let pw = $('#lockpw').value;
  if (!pw) return;
  const err = m => {
    $('#lockerr').textContent = m;
  };
  if (Date.now() < lockWait) return err('Too many wrong attempts. Try again in ' + Math.ceil((lockWait - Date.now()) / 1000) + ' s.');
  const btn = $('#lockgo');
  btn.disabled = true;
  btn.textContent = 'Unlocking…';
  let key = null;
  if (lockRec) {
    const p2 = lockMeta.rec ? await recPass(pw, lockMeta.rec) : null;
    if (p2) {
      key = await tryKey(p2, lockMeta);
      if (key) pw = p2;
    }
  } else key = await tryKey(pw, lockMeta);
  btn.disabled = false;
  btn.textContent = 'Unlock';
  if (!key) {
    lockFails++;
    if (lockFails >= 3) lockWait = Date.now() + Math.min(900, 5 * Math.pow(2, lockFails - 3)) * 1000;
    lfPut({ n: lockFails, until: lockWait });
    const c = $('.lockcard');
    c.classList.remove('shake');
    void c.offsetWidth;
    c.classList.add('shake');
    err(
      (lockRec ? (lockMeta.rec ? 'That recovery key is not right.' : 'No recovery key was set up in this browser.') : 'Wrong passcode.') +
        (lockFails >= 3 ? ' Please wait ' + Math.ceil((lockWait - Date.now()) / 1000) + ' s before trying again.' : ' Try again.')
    );
    $('#lockpw').select();
    return;
  }
  lockFails = 0;
  lockWait = 0;
  lfPut(null);
  const usedCopy = await openSaved(key).catch(e => {
    err(why(e, 'Could not read the saved data. Nothing was deleted.'));
    return null;
  });
  if (usedCopy === null) return;
  lockKey = key;
  pendingRec = null;
  syncPass = pw;
  if (sy.on)
    try {
      sy.tok = await syncToken(pw, sy.asalt);
    } catch (e) {}
  booted = true;
  $('#lock').hidden = true;
  $('#lockpw').value = '';
  lastAct = Date.now();
  render();
  reportRepair();
  if (usedCopy) {
    save();
    toast('Your main copy could not be read, so the automatic copy was restored');
  }
  syncCheck();
  if (lockRec) {
    lockRec = false;
    setTimeout(() => {
      secForm();
      const e = $('#pwc');
      if (e) e.value = syncPass;
    }, 300);
    toast('Unlocked with your recovery key. Choose a new passcode now.');
  }
}
let lastAct = Date.now();
['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev =>
  addEventListener(
    ev,
    () => {
      lastAct = Date.now();
    },
    { passive: true }
  )
);
setInterval(() => {
  if (lockMeta && lockKey && autoLockMin > 0 && Date.now() - lastAct > autoLockMin * 60000) lockNow(true);
}, 15000);
/** Locking reloads the page, so it waits for the save. If saving does not work it asks first, and auto-lock leaves the page open. */
async function lockNow(auto) {
  if ((await flush()) || frozen) return location.reload();
  if (auto !== true)
    modal(
      '<h2>Your last changes are not saved</h2><p class="sub">This browser refuses to store them, most often because the device is full. Locking now would lose them. Download a backup first, or free some space and try again.</p><div class="acts"><button class="btn danger" data-act="reload">Lock and lose them</button><button class="btn primary" data-act="bkdl">Download a backup</button></div>'
    );
}
function strength(p) {
  let n = 0;
  if (p.length >= 8) n++;
  if (p.length >= 12) n++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) n++;
  if (/\d/.test(p)) n++;
  if (/[^A-Za-z0-9]/.test(p)) n++;
  return Math.min(4, n);
}
function secForm() {
  modal(`<h2>Change passcode</h2><p class="sub">Your data is encrypted with AES-256-GCM. The passcode is never stored. Keep the new recovery key you get after this.</p>
  ${CAN_CRYPTO ? '' : '<p class="out">This page is not on a secure (HTTPS) connection, so the browser blocks encryption. Open it over HTTPS or localhost.</p>'}
  <div class="frm"><div class="fld full"><label for="pwc">Current passcode</label><input id="pwc" type="password" autocomplete="current-password"></div>
  <div class="fld full"><label for="pw1">New passcode (10+ characters)</label><input id="pw1" type="password" autocomplete="new-password" data-change="pwmeter"><div class="meter" style="margin-top:8px"><i id="pwm"></i></div></div><div class="fld full"><label for="pw2">Repeat passcode</label><input id="pw2" type="password" autocomplete="new-password"></div></div><p id="secerr" class="out" style="min-height:1.4em;margin:8px 0 0"></p>
  <div class="acts"><button class="btn" data-act="close">Cancel</button><button class="btn primary" id="secgo" data-act="secgo">Save passcode</button></div>`);
}
async function secGo() {
  const err = m => {
    $('#secerr').textContent = m;
  };
  if (!CAN_CRYPTO) return err('Encryption needs an HTTPS connection.');
  {
    const k = await tryKey($('#pwc').value, lockMeta);
    if (!k) return err('Current passcode is wrong.');
  }
  const np = $('#pw1').value;
  if (np.length < 10) return err('Use at least 10 characters.');
  if (np !== $('#pw2').value) return err('The two passcodes do not match.');
  const oldTok = sy.on ? await syncToken($('#pwc').value, sy.asalt) : null,
    b = $('#secgo'),
    was = [lockMeta, lockKey];
  b.disabled = true;
  b.textContent = 'Securing…';
  await new Promise(r => setTimeout(r, 30));
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iter = 600000,
    key = await deriveKey(np, salt, iter),
    wr = await wrapRec(np),
    check = await encStr(key, 'ift-ok');
  lockMeta = { recbk: lockMeta && lockMeta.recbk, salt: b64(salt), iter, check, rec: wr.rec };
  lockKey = key;
  if (!(await flush(true))) {
    [lockMeta, lockKey] = was;
    if (frozen) return; /* another tab has newer data, and the dialog now says so */
    b.disabled = false;
    b.textContent = 'Save passcode';
    return err('This browser could not store the change. Your old passcode still works.');
  }
  syncPass = np;
  let note = 'Passcode changed';
  if (sy.on) {
    try {
      const nt = await syncToken(np, sy.asalt);
      await syncPush({ oldTok, newTok: nt });
      sy.tok = nt;
    } catch (e) {
      note = 'Passcode changed here. Reconnect sync in Settings: ' + e.message;
    }
  }
  closeModal();
  render();
  toast(note);
  afterRec = null;
  showRecKey(wr.key, 'Your passcode changed, so the old recovery key no longer works. This is the new one.');
}
/** Settings, Backup: the copies this browser keeps by itself, each with a button to go back to it. */
async function copiesDialog() {
  const l = (await copies()).filter(c => c.rec.ts !== stateTs);
  modal(
    `<h2>Automatic copies</h2><p class="sub">Kept in this browser, encrypted like the rest. Going back to one can be undone until you close the app.</p>${
      l
        .map(
          c =>
            `<div class="lr"><div class="lm"><b>${new Date(c.rec.ts).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</b><span class="lsub">${c.label} · ${plur(c.rec.n || 0, 'payment')}</span></div><button class="btn sm" data-act="copyuse" data-v="${c.k}">Go back to it</button></div>`
        )
        .join('') || '<p class="muted">None yet. They appear as you use the app.</p>'
    }<div class="acts"><button class="btn" data-act="close">Close</button></div>`
  );
}
async function useCopy(k) {
  try {
    const j = await readRec(await kvGet(k), lockKey);
    mark('going back to an automatic copy');
    applyState(j);
    S.member = 'all';
    save();
    closeModal();
    render();
    toast('That copy is open now', { undo: 1 });
  } catch (e) {
    toast(why(e, 'That copy could not be read. Nothing was changed.'));
  }
}
async function makeRec() {
  const pw = await askSecret('New recovery key', 'Enter your passcode to make a recovery key.');
  closeModal();
  if (pw == null) return;
  if (!(await tryKey(pw, lockMeta))) {
    toast('Wrong passcode');
    return;
  }
  const w = await wrapRec(pw);
  lockMeta.rec = w.rec;
  await saveMeta();
  afterRec = null;
  render();
  showRecKey(w.key, 'Any earlier recovery key no longer works.');
}
