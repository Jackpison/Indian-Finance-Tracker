/* Encrypted sync to your own server, backup files, undo. */
'use strict';

/* ---------- encrypted sync to your own server (sync.php) ----------
   The server gets the same encrypted backup object a download would contain, plus a token derived from the passcode.
   It cannot read the data. A push is refused if the server holds something this browser has not seen. */
const sy = { on: false, never: false, rev: 0, last: 0, asalt: '', tok: null, busy: false, err: '', t: null, autoTried: false };
const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
async function syncToken(pass, asalt) {
  const km = await crypto.subtle.importKey('raw', TE.encode(pass), 'PBKDF2', false, ['deriveBits']);
  const salt = TE.encode(asalt + '|sync-auth');
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' }, km, 256));
}
/* The PHP helpers live in server/ on tidy installs and next to index.html on older ones; remember whichever answers. */
let SRV = 'server/';
/* Desktop app (desktop/): the window cannot reach the network itself (strict CSP). Calls to your own server go through the app's
   main process, to the address you set in Settings, and come back looking like a normal fetch answer. */
const DESK = window.pfDesktop || null;
async function deskFetch(name, opt) {
  opt = opt || {};
  let form = null,
    body = opt.body;
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    form = {};
    body.forEach((v, k) => {
      form[k] = String(v);
    });
    body = null;
  }
  if (!DESK.server()) throw new Error('no-server');
  const r = await DESK.call(name, {
    method: opt.method || 'GET',
    contentType: (opt.headers || {})['Content-Type'] || '',
    body: typeof body === 'string' ? body : null,
    form
  });
  return {
    status: r.status,
    ok: r.status >= 200 && r.status < 300,
    headers: { get: () => 'application/json' },
    json: async () => JSON.parse(r.text),
    text: async () => r.text
  };
}
const isJson = r => /json/.test(r.headers.get('content-type') || '');
async function srvFetch(name, opt) {
  if (DESK) return deskFetch(name, opt);
  const r = await fetch(SRV + name, opt);
  if (r.status !== 404 || !SRV || isJson(r)) return r;
  const r2 = await fetch(name, opt);
  if (r2.status !== 404 || isJson(r2)) {
    SRV = '';
    return r2;
  }
  return r;
}
async function syncCall(body) {
  let r;
  try {
    r = await srvFetch('sync.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store'
    });
  } catch (e) {
    throw new Error(DESK && !DESK.server() ? 'Set your server address in Settings first' : 'Could not reach sync.php on your server');
  }
  let j = null;
  try {
    j = await r.json();
  } catch (e) {}
  if (!j)
    throw new Error(
      r.status === 404
        ? 'sync.php is not on your server yet. Re-upload the latest release.'
        : 'The server did not answer properly (HTTP ' + r.status + ')'
    );
  if (!r.ok) {
    const e = new Error(j.error || 'HTTP ' + r.status);
    e.status = r.status;
    e.j = j;
    throw e;
  }
  return j;
}
async function syncPush(o = {}) {
  if (!lockKey || (!sy.tok && !o.newTok)) return;
  const empty = !S.tx.length && !S.hold.length && !S.vault.length && !S.accts.length;
  if (empty && sy.rev) return;
  const blob = await backupObj();
  const j = await syncCall({
    a: 'push',
    token: o.oldTok || sy.tok,
    newtoken: o.newTok || undefined,
    asalt: sy.asalt,
    base: sy.rev,
    blob,
    force: o.force ? 1 : undefined
  });
  sy.rev = j.rev;
  sy.last = Date.now();
  sy.err = '';
  await saveMeta();
}
function hasData() {
  return S.tx.length || S.hold.length || S.accts.length || S.vault.length;
}
/* Turned on by itself when the passcode is known, there is data to protect and sync.php answers on the same site.
   If the server already holds a copy it is left alone: Settings, Sync to your server, lets you choose. */
async function autoSync() {
  if (
    sy.on ||
    sy.never ||
    sy.autoTried ||
    !syncPass ||
    !lockKey ||
    !hasData() ||
    !(/^https?:/.test(location.protocol) || (DESK && DESK.server()))
  )
    return;
  sy.autoTried = true;
  try {
    const info = await syncCall({ a: 'info' });
    if (info.exists) {
      sy.err = '';
      return;
    }
    sy.asalt = b64(crypto.getRandomValues(new Uint8Array(18))).replace(/[+\/=]/g, 'x');
    sy.tok = await syncToken(syncPass, sy.asalt);
    sy.on = true;
    sy.rev = 0;
    await syncPush();
    await saveMeta();
    toast('Your data is also kept, encrypted, on your server');
    render();
  } catch (e) {
    sy.on = false;
    sy.tok = null;
  }
}
function syncSoon() {
  if (!sy.on && !sy.never && !sy.autoTried) {
    autoSync();
    return;
  }
  if (!sy.on || !sy.tok || frozen || sy.noSoon) return;
  clearTimeout(sy.t);
  sy.t = setTimeout(syncNow, 4000);
}
async function syncCheck() {
  if (!sy.on) {
    autoSync();
    return;
  }
  if (!sy.tok) return;
  try {
    const j = await syncCall({ a: 'info' });
    if (j.exists && j.rev > sy.rev) syncConflict(j.rev);
    else syncSoon();
  } catch (e) {
    sy.err = e.message;
  }
}
async function syncNow(manual) {
  if (!sy.on || !sy.tok || sy.busy || !booted || frozen) return;
  sy.busy = true;
  try {
    sy.noSoon = true;
    try {
      await flush();
    } finally {
      sy.noSoon = false;
    }
    await syncPush();
    if (manual) toast('Synced to your server');
  } catch (e) {
    if (e.status === 409) {
      sy.err = 'conflict';
      syncConflict(e.j.rev);
    } else {
      sy.err = e.message;
      if (manual) toast(e.message);
    }
  } finally {
    sy.busy = false;
    if ($('#syncst')) $('#syncst').innerHTML = syncStatus();
  }
}
function syncStatus() {
  if (!sy.on) return '<span class="tg warn">Off</span>';
  if (sy.err === 'conflict') return '<span class="tg warn">Needs your choice</span>';
  if (sy.err) return `<span class="tg warn" title="${esc(sy.err)}">Problem</span>`;
  return `<span class="tg ok">On</span>`;
}
function syncConflict(rev) {
  modal(
    `<h2>Your server has newer data</h2><p class="sub">Another device saved changes to your server since this browser last synced (revision ${rev}). Nothing has been overwritten. Choose which copy to keep.</p><div class="acts"><button class="btn" data-act="synckeep">Keep this device's data</button><button class="btn primary" data-act="syncpull">Use the server's data</button></div>`
  );
}
async function syncPullApply() {
  const j = await syncCall({ a: 'pull', token: sy.tok }),
    b = j.blob;
  const k = await tryKey(syncPass, b.lock);
  if (!k) throw new Error('The server copy was made with a different passcode');
  applyState(JSON.parse(await decStr(k, b)));
  S.member = 'all';
  sy.rev = j.rev;
  sy.last = Date.now();
  sy.err = '';
  save();
  await saveMeta();
}
let syncPass = '';
async function syncConnect() {
  sy.never = false;
  const pw = await askSecret('Connect sync', 'Enter your passcode to connect this browser to your server.');
  closeModal();
  if (pw == null) return;
  const k = await tryKey(pw, lockMeta);
  if (!k) return toast('Wrong passcode');
  toast('Connecting…');
  try {
    const info = await syncCall({ a: 'info' });
    syncPass = pw;
    if (!info.exists) {
      sy.asalt = b64(crypto.getRandomValues(new Uint8Array(18))).replace(/[+\/=]/g, 'x');
      sy.tok = await syncToken(pw, sy.asalt);
      sy.on = true;
      sy.rev = 0;
      await syncPush();
      toast('Sync is on. Your encrypted data is now on your server.');
    } else {
      sy.asalt = info.asalt;
      sy.tok = await syncToken(pw, sy.asalt);
      sy.on = true;
      sy.rev = info.rev;
      await syncCall({ a: 'pull', token: sy.tok });
      const has = S.tx.length || S.hold.length || S.accts.length;
      if (!has) {
        await syncPullApply();
        toast('Sync is on. Your data was restored from the server.');
      } else {
        await saveMeta();
        modal(
          `<h2>Your server already has data</h2><p class="sub">It holds revision ${info.rev}. This browser also has data. Pick which to keep. The other copy is replaced, and your server keeps its last few versions.</p><div class="acts"><button class="btn" data-act="synckeep">Keep this device's data</button><button class="btn primary" data-act="syncpull">Use the server's data</button></div>`
        );
        render();
        return;
      }
    }
    await saveMeta();
  } catch (e) {
    sy.on = false;
    sy.tok = null;
    toast(e.message);
  }
  render();
}
async function syncResolve(useServer) {
  try {
    if (useServer) {
      await syncPullApply();
      toast("Using the server's data");
    } else {
      const j = await syncCall({ a: 'info' });
      sy.rev = j.rev;
      await syncPush({ force: 1 });
      toast('Your data replaced the server copy');
    }
    sy.err = '';
    closeModal();
  } catch (e) {
    toast(e.message);
  }
  render();
}
async function backupObj(file) {
  const data = JSON.parse(snapshot());
  /* A backup file can carry the passcode, encrypted with the recovery key, when that is switched on. The copy sent to a server never does. */
  if (lockMeta && lockKey)
    return {
      format: 'ift-backup-1',
      enc: true,
      lock: {
        salt: lockMeta.salt,
        iter: lockMeta.iter,
        check: lockMeta.check,
        ...(file && lockMeta.recbk && lockMeta.rec ? { rec: lockMeta.rec } : {})
      },
      ...(await encStr(lockKey, JSON.stringify(data)))
    };
  return { format: 'ift-backup-1', enc: false, data };
}
function askSecret(title, sub) {
  return new Promise(res => {
    modal(
      `<h2>${esc(title)}</h2><p class="sub">${esc(sub)}</p><div class="fld"><label for="pw">Passcode</label><input id="pw" type="password" autocomplete="off"></div><div class="acts"><button class="btn" data-act="pwcancel">Cancel</button><button class="btn primary" data-act="pwok">Continue</button></div>`
    );
    window.__pw = res;
    setTimeout(() => $('#pw') && $('#pw').focus(), 30);
  });
}
async function restoreObj(j) {
  let data;
  if (j && j.format === 'ift-backup-1') {
    if (j.enc) {
      const rk = j.lock.rec,
        pw = await askSecret(
          'Encrypted backup',
          rk
            ? 'Enter the passcode this backup was made with, or the recovery key you had then.'
            : 'Enter the passcode this backup was made with.'
        );
      closeModal();
      if (pw == null) return;
      let k = await tryKey(pw, j.lock);
      if (!k && rk) {
        const p2 = await recPass(pw, rk);
        if (p2) k = await tryKey(p2, j.lock);
      }
      if (!k) {
        toast(rk ? 'Neither the passcode nor the recovery key fits this backup' : 'Wrong passcode for this backup');
        return;
      }
      data = JSON.parse(await decStr(k, j));
    } else data = j.data;
  } else data = j;
  const had = S.tx.length || S.accts.length;
  if (had) mark('restore');
  try {
    applyState(data);
  } catch (e) {
    if (!e.say) console.error(e);
    return toast(why(e, 'This file could not be read. Nothing was changed.'));
  }
  S._last = null;
  S.member = 'all';
  booted = true;
  save();
  closeModal();
  render();
  toast(S._bad ? `Backup restored without ${plur(S._bad, 'damaged payment')}` : 'Backup restored', { undo: 1 });
  delete S._bad;
}
/* Undo: the whole data set as it was before the last big change (an import, a removal, a bulk edit). Kept in memory only. */
let undoS = null;
const mark = label => {
  undoS = { json: snapshot(), label };
};
function undo() {
  if (!undoS) return toast('Nothing to undo');
  const u = undoS;
  undoS = null;
  const m = S.member;
  applyState(JSON.parse(u.json));
  S.member = S.members.some(x => x.id === m) ? m : 'all';
  S._last = null;
  save();
  closeModal();
  render();
  toast('Undone: ' + u.label);
}
