/* Reading files: CSV, Excel, OFX, PDF text; the import dialog; duplicates and transfers. */
'use strict';

/* ---------- parsing ---------- */
function parseCSV(text, delim) {
  const rows = [];
  let r = [],
    f = '',
    q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else q = false;
      } else f += c;
    } else if (c === '"') q = true;
    else if (c === delim) {
      r.push(f);
      f = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      r.push(f);
      f = '';
      rows.push(r);
      r = [];
    } else f += c;
  }
  if (f !== '' || r.length) {
    r.push(f);
    rows.push(r);
  }
  return rows;
}
const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
function parseDate(s, order, defY) {
  s = String(s ?? '')
    .trim()
    .replace(/\s+\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?$/i, '')
    .replace(/T.*$/, '');
  if (!s) return null;
  let m, y, mo, d;
  const ok = () => (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(mo)}-${pad(d)}` : null);
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) {
    y = +m[1];
    mo = +m[2];
    d = +m[3];
    return ok();
  }
  if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/))) {
    y = +m[3];
    if (y < 100) y += 2000;
    if (order === 'mdy') {
      mo = +m[1];
      d = +m[2];
    } else {
      d = +m[1];
      mo = +m[2];
    }
    return ok();
  }
  if ((m = s.match(/^(\d{1,2})[ \-\/.]([A-Za-z]{3,9})\.?[ ,\-\/.]*(\d{2,4})?$/))) {
    mo = MON.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    if (!mo) return null;
    d = +m[1];
    y = m[3] ? +m[3] : defY;
    if (y < 100) y += 2000;
    return ok();
  }
  if ((m = s.match(/^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,?(?: (\d{2,4}))?$/))) {
    mo = MON.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    if (!mo) return null;
    d = +m[2];
    y = m[3] ? +m[3] : defY;
    if (y < 100) y += 2000;
    return ok();
  }
  if (defY && (m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})$/))) {
    y = defY;
    if (order === 'mdy') {
      mo = +m[1];
      d = +m[2];
    } else {
      d = +m[1];
      mo = +m[2];
    }
    return ok();
  }
  return null;
}
function num(s) {
  if (typeof s === 'number') return s;
  if (s == null) return NaN;
  s = String(s).trim();
  if (!s || /^[-–—]+$/.test(s)) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(s)) neg = true;
  if (/\bDR\b|\bD$/i.test(s)) neg = true;
  if (s.includes('-') || s.includes('−')) neg = true;
  s = s.replace(/[^0-9.,]/g, '');
  if (!s) return NaN;
  const lc = s.lastIndexOf(','),
    ld = s.lastIndexOf('.');
  if (lc > -1 && ld > -1) {
    s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lc > -1) {
    s = /,\d{1,2}$/.test(s) && (s.match(/,/g) || []).length === 1 ? s.replace(',', '.') : s.replace(/,/g, '');
  }
  const v = parseFloat(s);
  return isNaN(v) ? NaN : neg ? -v : v;
}
function guessOrder(vals) {
  let dm = 0,
    md = 0;
  for (const v of vals) {
    const m = String(v).match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) dm++;
    else if (+m[2] > 12) md++;
  }
  return dm > md ? 'dmy' : md > dm ? 'mdy' : S.order || 'dmy';
}
function prepTable(rows) {
  rows = rows.map(r => r.map(c => (c == null ? '' : String(c).trim()))).filter(r => r.some(c => c));
  let hi = -1;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const r = rows[i],
      j = r.join('|').toLowerCase();
    if (
      r.filter(Boolean).length >= 3 &&
      /date|txn/.test(j) &&
      /amount|debit|credit|withdraw|deposit|narration|description|particular|dr|cr/.test(j)
    ) {
      hi = i;
      break;
    }
  }
  if (hi < 0)
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const j = rows[i].join('|').toLowerCase();
      if (
        rows[i].filter(Boolean).length >= 3 &&
        /qty|quantity|units|isin|instrument|symbol|scheme/.test(j) &&
        /ltp|avg|invested|current|nav|value|price/.test(j)
      ) {
        hi = i;
        break;
      }
    }
  if (hi < 0) {
    const w = Math.max(...rows.slice(0, 20).map(r => r.length), 1);
    return {
      header: Array.from({ length: w }, (_, i) => `Column ${i + 1}`),
      pre: '',
      rows: rows.filter(r => r.filter(Boolean).length >= 2)
    };
  }
  const header = rows[hi];
  return {
    header,
    pre: rows
      .slice(0, hi)
      .map(r => r.filter(Boolean).join(' '))
      .join('\n'),
    rows: rows.slice(hi + 1).filter(r => r.filter(Boolean).length >= 2)
  };
}
function detectKind(t) {
  const j = t.header.join('|').toLowerCase();
  if (
    /qty|quantity|units|isin|instrument|scheme/.test(j) &&
    /ltp|avg|invested|current|nav|market value|cur\.? val/.test(j) &&
    !/\bdate\b|narration|debit|credit|withdraw/.test(j)
  )
    return 'hold';
  return 'tx';
}
function detectMap(t) {
  const h = t.header.map(x => x.toLowerCase()),
    f = re => h.findIndex(x => re.test(x));
  const m = {
    date: f(/txn date|transaction date|value date|^date|date/),
    desc: f(/narration|description|particular|detail|payee|merchant|memo|remarks|transaction remarks/),
    debit: f(/withdraw|debit|paid out|money out|\bdr\b/),
    credit: f(/deposit|credit|paid in|money in|\bcr\b/),
    amt: -1,
    bal: f(/balance|\bbal\b/)
  };
  m.amt = h.findIndex(
    (x, i) => /amount|amt|value/.test(x) && !/balance|closing|date|\bdt\b/.test(x) && i !== m.debit && i !== m.credit && i !== m.date
  );
  if ((m.debit >= 0 || m.credit >= 0) && m.amt >= 0 && !/^amount$/.test(h[m.amt])) m.amt = -1;
  if (m.debit >= 0 && m.credit >= 0 && m.debit === m.credit) {
    m.credit = -1;
  }
  const rows = t.rows.slice(0, 60),
    w = t.header.length;
  if (m.date < 0) {
    let b = 0;
    for (let c = 0; c < w; c++) {
      const n = rows.filter(r => parseDate(r[c], 'dmy', 2026)).length;
      if (n > b) {
        b = n;
        m.date = c;
      }
    }
  }
  if (m.amt < 0 && m.debit < 0 && m.credit < 0) {
    let b = 0;
    for (let c = 0; c < w; c++) {
      if (c === m.date || c === m.bal) continue;
      const n = rows.filter(r => !isNaN(num(r[c])) && /\d/.test(r[c])).length;
      if (n > b) {
        b = n;
        m.amt = c;
      }
    }
  }
  if (m.desc < 0) {
    let b = 0;
    for (let c = 0; c < w; c++) {
      if ([m.date, m.amt, m.debit, m.credit, m.bal].includes(c)) continue;
      const l = rows.reduce((a, r) => a + (r[c] || '').length, 0);
      if (l > b) {
        b = l;
        m.desc = c;
      }
    }
  }
  return m;
}
function buildTx(imp) {
  const { table: t, map: m } = imp;
  const order = imp.order;
  const out = [];
  let bad = 0;
  for (const r of t.rows) {
    const d = parseDate(r[m.date], order, imp.defY);
    if (!d) {
      if (r.filter(Boolean).length > 2) bad++;
      continue;
    }
    let a = NaN;
    if (m.debit >= 0 || m.credit >= 0) {
      const dv = m.debit >= 0 ? Math.abs(num(r[m.debit]) || 0) : 0,
        cv = m.credit >= 0 ? Math.abs(num(r[m.credit]) || 0) : 0;
      if (dv || cv) a = cv - dv;
    }
    if (isNaN(a) && m.amt >= 0) a = num(r[m.amt]);
    if (isNaN(a) || a === 0) {
      bad++;
      continue;
    }
    if (imp.flip) a = -a;
    let desc = (m.desc >= 0 ? r[m.desc] : '') || r.filter((c, i) => i !== m.date && isNaN(num(c))).join(' ');
    desc = desc.replace(/\s+/g, ' ').trim() || 'Transaction';
    if (E.NOTPAY.test(desc)) continue;
    const b = m.bal >= 0 ? cellBal(r[m.bal]) : undefined;
    out.push({ d, desc, amt: Math.round(a * 100) / 100, ...(b !== undefined ? { b } : {}) });
  }
  return { txs: out, bad };
}
function buildHold(imp) {
  const t = imp.table,
    h = t.header.map(x => x.toLowerCase()),
    f = re => h.findIndex(x => re.test(x));
  const c = {
    name: f(/instrument|symbol|scheme|company|name|security/),
    qty: f(/qty|quantity|units/),
    avg: f(/avg|average|buy|cost price|purchase/),
    ltp: f(/ltp|nav|price|cmp|close/),
    inv: f(/invested|investment|cost value|buy value|amount invested/),
    val: f(/current value|cur\.? val|market value|present value|current amount|value/)
  };
  const o = [];
  for (const r of t.rows) {
    const name = r[c.name];
    if (!name || /^total/i.test(name)) continue;
    const q = c.qty >= 0 ? num(r[c.qty]) : NaN;
    let inv = c.inv >= 0 ? Math.abs(num(r[c.inv])) : NaN,
      val = c.val >= 0 ? Math.abs(num(r[c.val])) : NaN;
    if (isNaN(inv) && !isNaN(q) && c.avg >= 0) inv = q * Math.abs(num(r[c.avg]));
    if (isNaN(val) && !isNaN(q) && c.ltp >= 0) val = q * Math.abs(num(r[c.ltp]));
    if (isNaN(val) && !isNaN(inv)) val = inv;
    if (isNaN(inv) && !isNaN(val)) inv = val;
    if (isNaN(val) || !val) continue;
    const fund = /fund|growth|direct|plan|inf\w{9}|index|etf|scheme|elss|sip/i.test(name + ' ' + r.join(' '));
    o.push({
      name: name.replace(/\s+/g, ' '),
      type: /gold|sgb/i.test(name) ? 'Gold' : fund ? 'Mutual Funds' : 'Stocks',
      invested: Math.round(inv),
      value: Math.round(val)
    });
  }
  return o;
}
const loaded = {};
/* Libraries are vendored in /vendor (no third-party requests, strict CSP). */
function loadScript(file) {
  return (
    loaded[file] ||
    (loaded[file] = new Promise((res, rej) => {
      const el = document.createElement('script');
      el.src = 'vendor/' + file + '?v=' + VERSION;
      el.onload = res;
      el.onerror = () => {
        el.remove();
        delete loaded[file];
        rej(new Error('Could not load vendor/' + file + '. Make sure the vendor folder was uploaded.'));
      };
      document.head.appendChild(el);
    }))
  );
}
function askPassword(file, wrong) {
  return new Promise(res => {
    modal(`<h2>This PDF is password protected</h2><p class="sub">${esc(file)}. Banks usually set the password to a mix of your name, date of birth or card digits. It stays in your browser.</p>${wrong ? '<p class="out">That password did not work. Try again.</p>' : ''}
  <div class="fld"><label for="pw">Password</label><input id="pw" type="password" autocomplete="off"></div><div class="acts"><button class="btn" data-act="pwcancel">Skip file</button><button class="btn primary" data-act="pwok">Unlock</button></div>`);
    window.__pw = res;
    $('#pw')?.focus();
  });
}
async function pdfRows(file, buf) {
  await loadScript('pdf.min.js');
  /* PDFs are read in a worker, so the page stays usable meanwhile. A page opened from disk may not start one and reads them itself. */
  if (location.protocol === 'file:') await loadScript('pdf.worker.min.js');
  if (!window.pdfjsWorker && window['pdfjs-dist/build/pdf.worker']) window.pdfjsWorker = window['pdfjs-dist/build/pdf.worker'];
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js?v=' + VERSION;
  const task = pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false });
  task.onPassword = async (update, reason) => {
    const pw = await askPassword(file.name, reason === 2);
    if (pw == null) {
      task.destroy();
      return;
    }
    update(pw);
  };
  const doc = await task.promise;
  closeModal();
  const lines = [],
    pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const pg = await doc.getPage(p),
      tc = await pg.getTextContent();
    const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: i.transform[5], w: i.width, s: i.str }));
    pages.push(items);
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows = [];
    for (const it of items) {
      const r = rows.find(r => Math.abs(r.y - it.y) < 3);
      if (r) r.it.push(it);
      else rows.push({ y: it.y, it: [it] });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.it.sort((a, b) => a.x - b.x);
      let s = '',
        px = null;
      for (const it of r.it) {
        if (px !== null) s += it.x - px > 6 ? '  ' : it.x - px > 1 ? ' ' : '';
        s += it.s;
        px = it.x + it.w;
      }
      lines.push({ t: s.trim(), y: r.y, p });
    }
  }
  let stmt = null;
  try {
    stmt = window.PFStmt ? PFStmt.parse(pages) : null;
  } catch (e) {
    console.error(e);
  }
  const text = lines.map(l => l.t).join('\n'),
    ym = text.match(/\b(20\d{2})\b/g),
    defY = ym ? +ym.sort((a, b) => ym.filter(v => v === b).length - ym.filter(v => v === a).length)[0] : new Date().getFullYear();
  const dre =
    /^\s*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[ \-][A-Za-z]{3,9}[ \-,]*\d{0,4}|[A-Za-z]{3,9}\.? \d{1,2},? ?\d{0,4}|\d{1,2}[\/.]\d{1,2})(?=\s|$)/;
  const are = /(\(?-?[₹$]?\s?\d[\d,]*\.\d{2}\)?-?\s?(?:CR|DR|Cr|Dr|cr|dr)?)/g,
    hasAmt = /\d[\d,]*\.\d{2}/;
  const recs = [],
    others = [];
  for (const l of lines) {
    const dm = l.t.match(dre);
    let rest = '',
      am = [];
    if (dm) {
      rest = l.t.slice(dm[0].length).replace(/^\s*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}[\/.]\d{1,2})\s+/, '');
      am = [...rest.matchAll(are)];
    }
    if (dm && am.length) recs.push({ l, dm, rest, am, pre: [], post: [] });
    else others.push(l);
  }
  /* narrations often wrap onto lines above or below the row that holds the date and amounts */
  for (const o of others) {
    if (hasAmt.test(o.t) || dre.test(o.t)) continue;
    let best = null,
      bd = 13;
    for (const r of recs)
      if (r.l.p === o.p) {
        const d = Math.abs(r.l.y - o.y);
        if (d < bd) {
          bd = d;
          best = r;
        }
      }
    if (best) (o.y > best.l.y ? best.pre : best.post).push(o);
  }
  const out = [];
  let prevBal = null;
  for (const r of recs) {
    const first = r.am[0];
    const inline = r.rest.slice(0, first.index);
    const desc = [...r.pre.sort((a, b) => b.y - a.y).map(x => x.t), inline, ...r.post.sort((a, b) => b.y - a.y).map(x => x.t)]
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (E.NOTPAY.test(desc)) {
      /* not a payment, but an opening balance tells whether the first payment went in or out */
      if (!/total/i.test(desc)) prevBal = Math.abs(num(r.am[r.am.length - 1][0]));
      continue;
    }
    if (desc.length < 2) continue;
    const raw = first[0].trim(),
      v = Math.abs(num(raw));
    if (!v) continue;
    let sign;
    if (/CR\b/i.test(raw)) sign = 1;
    else if (/DR\b/i.test(raw) || /^\(|-/.test(raw)) sign = -1;
    if (r.am.length >= 2) {
      const bal = Math.abs(num(r.am[r.am.length - 1][0]));
      if (sign == null && prevBal != null) sign = bal < prevBal ? -1 : bal > prevBal ? 1 : null;
      prevBal = bal;
    }
    if (sign == null)
      sign = /deposit|salary|credit|refund|interest|received|reversal|cashback|payment (thank|received)/i.test(desc) ? 1 : -1;
    out.push([r.dm[1].trim(), desc, String(sign * v), r.am.length >= 2 ? r.am[r.am.length - 1][0] : '']);
  }
  return { header: ['Date', 'Description', 'Amount', 'Balance'], rows: out, defY, stmt, text };
}
async function fileHash(f) {
  try {
    const h = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
    return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('');
  } catch (e) {
    return f.name + '|' + f.size;
  }
}
/* ---------- one file, read into { name, kind, … }: kind is tx (rows), stmt (bank PDF with accounts) or hold (investments) ---------- */
const cellBal = v => {
  const n = num(v);
  return isNaN(n) ? undefined : /\bcr\b/i.test(String(v)) ? Math.abs(n) : n;
};
async function ingest(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  let table,
    defY = new Date().getFullYear(),
    meta = {},
    pre = '';
  try {
    if (ext === 'pdf') {
      const r = await pdfRows(file, await file.arrayBuffer());
      if (r.stmt && r.stmt.nps) {
        const st = r.stmt;
        return {
          name: file.name,
          kind: 'hold',
          who: st.who,
          holds: st.holdings.map(h => ({
            name: `NPS Tier ${st.tier} ••${String(h.number).slice(-4)}`,
            type: 'NPS',
            invested: h.invested,
            value: h.value,
            asof: h.asof || undefined
          })),
          hash: await fileHash(file),
          size: file.size
        };
      }
      if (r.stmt && r.stmt.cas) {
        const c = r.stmt;
        if (!c.funds.length)
          throw new Error(
            c.why === 'depository'
              ? 'This is a depository (NSDL or CDSL) statement, which has no purchase history. Use the detailed statement from CAMS or KFintech.'
              : 'This is the summary kind of fund statement. Ask CAMS or KFintech for the detailed one, which lists every payment.'
          );
        return { name: file.name, kind: 'fund', cas: c, hash: await fileHash(file), size: file.size };
      }
      if (r.stmt) return { name: file.name, kind: 'stmt', stmt: r.stmt, hash: await fileHash(file), size: file.size };
      if (!r.rows.length)
        throw new Error('No payments found in this PDF. It may be a scanned image. Try the Excel or CSV export from your bank.');
      table = { header: r.header, rows: r.rows };
      defY = r.defY;
      pre = r.text;
      meta = E.readMeta(r.text);
    } else if (ext === 'xlsx' || ext === 'xls') {
      await loadScript('xlsx.full.min.js');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      let best = [];
      for (const n of wb.SheetNames) {
        const r = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
        if (r.length > best.length) best = r;
      }
      table = prepTable(best);
      pre = table.pre;
      meta = E.readMeta(pre);
    } else if (ext === 'ofx' || ext === 'qfx') {
      const tx = await file.text(),
        G = t => (tx.match(new RegExp('<' + t + '>([^<\\r\\n]*)', 'i')) || [])[1] || '';
      const rows = [...tx.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)].map(m => {
        const g = t => (m[1].match(new RegExp('<' + t + '>([^<\\r\\n]*)', 'i')) || [])[1] || '';
        const d = g('DTPOSTED');
        return [`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, g('NAME') + ' ' + g('MEMO'), g('TRNAMT')];
      });
      table = { header: ['Date', 'Description', 'Amount'], rows };
      const lb = tx.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]*)[\s\S]*?<DTASOF>(\d{8})/i) || [];
      meta = {
        type: /<CCSTMT/i.test(tx) ? 'card' : 'bank',
        no: G('ACCTID').replace(/\D/g, '').slice(-4) || undefined,
        cur: G('CURDEF').trim().toUpperCase() || undefined,
        bal: lb[1] ? parseFloat(lb[1]) : undefined,
        balOn: lb[2] ? `${lb[2].slice(0, 4)}-${lb[2].slice(4, 6)}-${lb[2].slice(6)}` : undefined,
        sure: true
      };
    } else {
      const tx = await file.text();
      const l = tx.split(/\r?\n/).slice(0, 30).join('\n');
      const dl = [
        ['\t', (l.match(/\t/g) || []).length],
        [';', (l.match(/;/g) || []).length],
        [',', (l.match(/,/g) || []).length]
      ].sort((a, b) => b[1] - a[1])[0][0];
      table = prepTable(parseCSV(tx, dl));
      pre = table.pre;
      meta = E.readMeta(pre);
    }
    if (!table.rows.length) throw new Error('No rows found in this file.');
  } catch (e) {
    toast(e.message || 'Could not read the file');
    console.error(e);
    return { name: file.name, err: e.message || 'Could not read the file' };
  }
  const kind = detectKind(table),
    imp = { name: file.name, table, kind, defY, meta, bank: bankIn(pre + ' ' + file.name), hash: await fileHash(file), size: file.size };
  if (kind === 'tx') {
    imp.map = detectMap(table);
    imp.order = guessOrder(table.rows.map(r => r[imp.map.date]));
    imp.flip = false;
    imp.acctType = meta.sure ? meta.type : /card|credit/i.test(file.name) ? 'card' : 'bank';
    const pr = buildTx(imp),
      run = E.checkRunning(pr.txs),
      pos = pr.txs.filter(t => t.amt > 0).length;
    if (run && run.flip) imp.flip = true;
    else if (
      !(run && run.usable) &&
      imp.map.debit < 0 &&
      imp.map.credit < 0 &&
      pr.txs.length >= 8 &&
      pos / pr.txs.length > 0.95 &&
      imp.acctType === 'card'
    )
      imp.flip = true;
    matchAcct(imp);
  } else imp.holds = buildHold(imp);
  return imp;
}
/** The bank that issued a CSV or Excel file, from the lines above the table or the file name. */
const BKN =
  /\b(icici|hdfc|sbi|state bank of india|axis|kotak|idfc first|yes bank|bank of baroda|punjab national|canara|union bank|indusind|federal bank|bank of india|idbi|standard chartered|hsbc|rbl|au small finance|citi|amex|american express|emirates nbd|adcb|dbs|ocbc|wise|revolut|chase|barclays)\b/i;
const bankIn = s => {
  const m = String(s)
    .replace(/[_\-.]/g, ' ')
    .match(BKN);
  return m ? canonBank(m[1]) : '';
};
/* Which account the file belongs to: the number printed in it, a file imported before, balances that carry on, or payments already there. */
function matchAcct(i) {
  const { txs } = buildTx(i),
    run = E.checkRunning(txs),
    m = i.meta,
    pr = S.uploads.find(u => u.hash === i.hash && u.acct);
  i.how = '';
  i.acct = '';
  const by = m.no && S.accts.filter(a => a.no === m.no && a.type === (m.type || a.type) && (!a.bank || !i.bank || a.bank === i.bank));
  if (by && by.length === 1) {
    i.acct = by[0].id;
    i.how = `the file is for account ••${m.no}`;
  } else if (pr && S.accts.some(a => a.id === pr.acct)) {
    i.acct = pr.acct;
    i.how = 'you imported this file into it before';
  } else if (!m.no) {
    const g = E.guessAccount(txs, run, S.accts, TXA());
    if (g) {
      i.acct = g.id;
      i.how = g.why;
    }
  }
  if (!i.acct && (m.no || !S.accts.length)) i.acct = 'new';
  i.nm = i.nm || `${i.bank || ''} ${i.acctType === 'card' ? 'Card' : 'Savings'}${m.no ? ' ••' + m.no : ''}`.trim();
  i.cur = m.cur && E.CURS.includes(m.cur) ? m.cur : S.cur;
}
const pasteN = () => 'Pasted rows ' + today() + '.csv';
async function takeFiles(files) {
  if (!booted || frozen) return;
  let bad = [],
    n = files.length,
    k = 0;
  for (const f of files) {
    toast(n > 1 ? `Reading ${++k} of ${n}: ${f.name}` : 'Reading ' + f.name + '…', { busy: 1 });
    let i;
    try {
      i = await ingest(f);
    } catch (e) {
      console.error(e);
      i = { name: f.name, err: 'Could not read the file' };
    }
    if (i && !i.err) S.queue.push(i);
    else if (i) bad.push(i);
  }
  if (bad.length && (bad.length > 1 || S.queue.length)) toast(`Could not read ${bad.map(b => b.name).join(', ')}`);
  if (!S.queue.length && !S.imp) return;
  if (!bad.length) hideToast();
  S.qn = (S.imp ? S.qn || 1 : 0) + S.queue.length;
  S.qi = S.imp ? S.qi : 0;
  if ($('#modal').hidden) nextImport();
}
function adoptBank(i) {
  if (i.kind !== 'stmt') return;
  const st = i.stmt;
  st.bank = canonBank(st.bank);
  const seen = new Set();
  for (const s of st.sections) {
    const l4 = String(s.number || '').slice(-4);
    if (!l4) continue;
    for (const a of S.accts) if (a.no === l4 && a.bank) seen.add(canonBank(a.bank));
  }
  const has = st.sections.some(s => findAcct(s.number, st.bank) && findAcct(s.number, st.bank).bank);
  if (seen.size === 1 && !has) {
    const b = [...seen][0];
    if (b !== st.bank) {
      i.bankHint = `The statement read as ${st.bank || 'no bank'}, but you already have this account number under ${b}, so ${b} is used. Change it below if that is wrong.`;
      st.bank = b;
      st.bankSure = true;
    }
  } else if (!st.bankSure && !has) i.bankHint = 'This statement does not clearly name its bank. Please check it below before importing.';
}
function nextImport() {
  const i = S.queue.shift();
  if (!i) {
    S.imp = null;
    closeModal();
    return;
  }
  S.imp = i;
  S.qi = (S.qi || 0) + 1;
  adoptBank(i);
  showImport();
}
const showImport = () => {
  const i = S.imp;
  i.kind === 'hold' ? holdDialog() : i.kind === 'fund' ? fundDialog() : i.kind === 'stmt' ? stmtDialog() : txDialog();
};
const colSel = (id, t, cur) =>
  `<select id="${id}" data-change="impmap"><option value="-1">none</option>${t.header.map((h, i) => `<option value="${i}" ${i === cur ? 'selected' : ''}>${esc(h || 'Column ' + (i + 1))}</option>`).join('')}</select>`;
const impHead = (i, sub) =>
  `${S.qn > 1 ? `<div class="qn">File ${S.qi} of ${S.qn}</div>` : ''}<h2>Check before importing</h2><p class="sub"><b>${esc(i.name)}</b><br>${sub}</p>`;
const factL = l =>
  `<ul class="facts">${l
    .filter(Boolean)
    .map(([k, t]) => `<li class="${k}">${svg(k === 'ok' ? ICON.check : k === 'warn' ? ICON.warn : ICON.info, 15)}<span>${t}</span></li>`)
    .join('')}</ul>`;
const priorOf = i => S.uploads.find(u => u.hash === i.hash),
  priorTxt = p =>
    `<b>You already imported this exact file on ${new Date(p.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.</b> Doing it again adds no payments twice.`;
/** How this file joins up with what is already there: the balance before it, or the days in between. */
function joinTxt(a, run, from) {
  if (!a || !run || !run.usable) return null;
  const st = (a.st || []).filter(s => s.t < from).sort((x, y) => (x.t < y.t ? 1 : -1))[0];
  if (!st || st.c == null) return null;
  const d = Math.round((run.opening - st.c) * 100) / 100;
  return Math.abs(d) < 0.5
    ? ['ok', 'It starts exactly where the last statement ended, so nothing is missing in between.']
    : [
        'warn',
        `The last statement ended on ${money2(st.c, a.cur)} (${fd(st.t)}) but this one starts on ${money2(run.opening, a.cur)}. A statement in between is missing.`
      ];
}
const ST = { new: ['New', 'ok'], same: ['Already there', ''], similar: ['Looks the same', 'warn'] };
function txPlan(i) {
  const { txs, bad } = buildTx(i),
    a = S.accts.find(x => x.id === i.acct);
  i.txs = txs;
  i.run = E.checkRunning(txs);
  i.plan = E.planImport(a ? TXA().get(a.id) || [] : [], txs);
  i.over = i.over || {};
  return { a, bad };
}
const willAdd = (i, r, n) => (i.over[n] != null ? i.over[n] : r.st === 'new');
function txDialog() {
  const i = S.imp,
    { a, bad } = txPlan(i),
    txs = i.txs,
    P = i.plan,
    add = P.filter((r, n) => willAdd(i, r, n)),
    cn = k => P.filter(r => r.st === k).length,
    ds = txs.map(t => t.d).sort(),
    run = i.run,
    isNew = i.acct === 'new',
    cu = a ? acur(a) : i.cur,
    m = i.meta,
    prior = priorOf(i);
  const inn = add.reduce((x, r) => x + (r.t.amt > 0 ? r.t.amt : 0), 0),
    out = add.reduce((x, r) => x - (r.t.amt < 0 ? r.t.amt : 0), 0),
    view = i.tab || (add.length ? 'new' : 'all'),
    shown = P.map((r, n) => [r, n]).filter(([r]) => view === 'all' || (view === 'new') === (r.st === 'new')),
    uns = add.filter(r => [RECV, 'Other'].includes(categorize(r.t.desc, r.t.amt))).length;
  modal(
    `${impHead(i, 'Read on this device. Nothing is uploaded anywhere.')}
  <div class="frm"><div class="fld full"><label for="iacct">Which account is this?</label><select id="iacct" data-change="iacct"><option value="" ${i.acct ? '' : 'selected'} disabled>Choose an account…</option>${S.accts
    .filter(x => !x.closed || x.id === i.acct)
    .map(x => `<option value="${x.id}" ${i.acct === x.id ? 'selected' : ''}>${esc(x.name)} · ${esc(memOf(x.member).name)}</option>`)
    .join(
      ''
    )}<option value="new" ${isNew ? 'selected' : ''}>New account${isNew ? ': ' + esc(i.nm) : '…'}</option></select>${a && i.how ? `<small class="faint">Picked because ${esc(i.how)}.</small>` : !i.acct ? '<small class="out">The file does not say which account it is from.</small>' : ''}</div>
   ${
     isNew
       ? `<div class="fld"><label for="inm">Account name</label><input id="inm" value="${esc(i.nm || '')}" placeholder="e.g. HDFC Regalia card"></div><div class="fld"><label for="ity">Type</label>${sel(
           'ity',
           [
             ['bank', 'Bank account'],
             ['card', 'Credit card']
           ],
           i.acctType
         )}</div><div class="fld"><label for="imem">Belongs to</label>${sel('imem', stmtOwnerOpts(), i.mem || (S.member !== 'all' ? S.member : S.members.length === 1 ? S.members[0].id : ''))}</div><div class="fld"><label for="icur">Currency</label>${sel('icur', curOpts(), i.cur)}</div>`
       : ''
   }</div>
  ${factL([
    prior && ['info', priorTxt(prior)],
    txs.length
      ? [
          'ok',
          `<b>${plur(txs.length, 'payment')}</b> from ${fspan(ds[0], ds[ds.length - 1])}${bad ? `, ${plur(bad, 'other row')} skipped` : ''}`
        ]
      : ['warn', 'No payments found. Check the columns below.'],
    run && run.usable && !run.verified && !run.bad.length
      ? ['info', `Only one row, so there is nothing to check it against. Balance after it: <b>${money2(run.closing, cu)}</b>.`]
      : !run
        ? ['info', 'The file has no balance column, so it cannot be proven complete.']
        : run.verified
          ? [
              'ok',
              `Every row matches the running balance: ${money2(run.opening, cu)} at the start, <b>${money2(run.closing, cu)}</b> at the end.`
            ]
          : run.usable
            ? [
                'warn',
                `${plur(run.bad.length, 'row')} do not match the running balance (first on ${fd(run.bad[0].d)}). Rows may be missing in the file.`
              ]
            : ['warn', 'The balance column does not add up with these amounts. Check the columns and signs below.'],
    joinTxt(a, run, ds[0]),
    m.due != null && [
      'ok',
      `Card bill: <b>${money2(m.due, cu)}</b> due${m.dueDate ? ' on ' + esc(m.dueDate) : ''}${m.limit ? `, limit ${money(m.limit, 0, cu)}` : ''}`
    ],
    cn('similar') && [
      'info',
      `${plur(cn('similar'), 'payment')} with the same day and amount ${cn('similar') === 1 ? 'is' : 'are'} already there under another description, so ${cn('similar') === 1 ? 'it is' : 'they are'} left out. Tick to add anyway.`
    ],
    uns && ['info', `${plur(uns, 'new payment')} will need a category from you. You can sort them right after.`]
  ])}
  <div class="segc" role="group" aria-label="Show">${[
    ['new', `New ${cn('new')}`],
    ['old', `Already there ${cn('same') + cn('similar')}`],
    ['all', `All ${P.length}`]
  ]
    .map(([k, l]) => `<button type="button" class="${view === k ? 'on' : ''}" data-act="imptab" data-v="${k}">${l}</button>`)
    .join('')}</div>
  <div class="scroll prev"><table class="tbl"><tbody>${
    shown
      .slice(0, 200)
      .map(
        ([r, n]) =>
          `<tr class="${willAdd(i, r, n) ? '' : 'off'}"><td><input type="checkbox" data-change="impinc" data-n="${n}" ${willAdd(i, r, n) ? 'checked' : ''} aria-label="Import ${esc(r.t.desc)}"></td><td class="nw2">${fd(r.t.d)}</td><td class="ell" title="${esc(r.t.desc)}">${esc(r.t.desc)}</td><td><span class="tg" style="--c:${CC[categorize(r.t.desc, r.t.amt)]}">${esc(categorize(r.t.desc, r.t.amt))}</span></td><td><span class="tg ${ST[r.st][1]}">${ST[r.st][0]}</span></td><td class="r num ${r.t.amt > 0 ? 'in' : ''}">${money2(r.t.amt, cu)}</td></tr>`
      )
      .join('') || '<tr><td class="muted">Nothing here.</td></tr>'
  }</tbody></table></div>${shown.length > 200 ? `<p class="faint">Showing the first 200 of ${shown.length}.</p>` : ''}
  <details class="cols" ${!txs.length || (run && !run.usable) || i.colsOpen ? 'open' : ''}><summary>Columns, dates and signs</summary><div class="frm"><div class="fld"><label for="mdate">Date column</label>${colSel('mdate', i.table, i.map.date)}</div><div class="fld"><label for="mdesc">Description column</label>${colSel('mdesc', i.table, i.map.desc)}</div><div class="fld"><label for="mamt">Amount column</label>${colSel('mamt', i.table, i.map.amt)}</div><div class="fld"><label for="mbal">Balance column</label>${colSel('mbal', i.table, i.map.bal)}</div><div class="fld"><label for="mdeb">Money out column</label>${colSel('mdeb', i.table, i.map.debit)}</div><div class="fld"><label for="mcre">Money in column</label>${colSel('mcre', i.table, i.map.credit)}</div><div class="fld"><label for="iorder">Dates are written</label>${sel(
    'iorder',
    [
      ['dmy', 'Day / Month / Year'],
      ['mdy', 'Month / Day / Year']
    ],
    i.order,
    'data-change="impmap"'
  )}</div>
   <div class="fld full"><label class="chk"><input type="checkbox" id="iflip" data-change="impmap" ${i.flip ? 'checked' : ''}> Reverse signs. Tick when purchases show as money in, usual for card files.</label></div></div></details>
  <div class="acts sticky"><span class="faint">${add.length ? `+${money(inn, 0, cu)} in · −${money(out, 0, cu)} out` : ''}</span><span class="grow"></span><button class="btn" data-act="impcancel">Skip</button><button class="btn primary" data-act="impgo" ${txs.length ? '' : 'disabled'}>${add.length ? `Import ${plur(add.length, 'payment')}` : 'Import (adds nothing new)'}</button></div>`,
    'wide'
  );
}
const ownerByName = w => {
  const ws = String(w || '')
    .toLowerCase()
    .split(/\s+/);
  const m = S.members.find(x => ws.includes(x.name.toLowerCase()));
  return m && m.id;
};
function holdDialog() {
  const i = S.imp;
  modal(
    `${impHead(i, 'A holdings file. Entries with the same name and owner are updated, new ones are added.')}
  <div class="frm"><div class="fld"><label for="imem">Owner</label>${sel('imem', memberOpts(), (S.member !== 'all' && S.member) || ownerByName(i.who) || S.members[0].id)}</div></div>${i.who ? `<p class="faint">The statement is in the name of ${esc(i.who)}. Check the owner above.</p>` : ''}
  ${factL([i.holds.length ? ['ok', `<b>${plur(i.holds.length, 'holding')}</b> worth ${money(i.holds.reduce((a, h) => a + h.value, 0))}`] : ['warn', 'The columns were not recognised.']])}
  <div class="scroll prev"><table class="tbl"><thead><tr><th>Name</th><th>Type</th><th class="r">You put in</th><th class="r">Worth now</th></tr></thead><tbody>${i.holds
    .slice(0, 100)
    .map(
      h =>
        `<tr><td class="ell">${esc(h.name)}</td><td><span class="tg">${h.type}</span></td><td class="r num">${money(h.invested)}</td><td class="r num">${money(h.value)}</td></tr>`
    )
    .join('')}</tbody></table></div>
  <div class="acts sticky"><span class="grow"></span><button class="btn" data-act="impcancel">Skip</button><button class="btn primary" data-act="holdgo" ${i.holds.length ? '' : 'disabled'}>Update investments</button></div>`,
    'wide'
  );
}

/* ---- transfers between your own accounts ---- */
function unlinkXf(t) {
  if (!t.xf) return;
  const p = S.tx.find(x => x !== t && x.xf === t.xf);
  for (const x of p ? [t, p] : [t]) {
    x.cat = x.xo || categorize(x.desc, x.amt);
    delete x.xf;
    delete x.xo;
  }
}
function fixXf() {
  const ids = new Map();
  for (const t of S.tx) if (t.xf) (ids.get(t.xf) || ids.set(t.xf, []).get(t.xf)).push(t);
  for (const l of ids.values()) if (l.length !== 2) for (const t of l) unlinkXf(t);
}
/* Same amount out of one account and into another within 3 days. Across currencies: the same value within 3%, only when there is one candidate. */
function matchTransfers() {
  S._rv = (S._rv || 0) + 1;
  const src = HTX(),
    raw = t => (t.nat != null ? Object.getPrototypeOf(t) : t),
    min = S.cur === 'INR' ? 500 : 5,
    cur = new Map(S.accts.map(a => [a.id, acur(a)])),
    pool = src.filter(t => !t.xf && !t.xn && Math.abs(t.amt) >= min && t.cat !== 'Investments'),
    out = pool.filter(t => t.amt < 0).sort((a, b) => (a.d < b.d ? -1 : 1)),
    used = new Set();
  let n = 0;
  const ins = new Map(),
    k = t => cur.get(t.acct) + Math.abs(t.nat ?? t.amt).toFixed(2);
  for (const t of pool) if (t.amt > 0) (ins.get(k(t)) || ins.set(k(t), []).get(k(t))).push(t);
  const link = (o, i) => {
    const id = uid();
    used.add(i.id);
    used.add(o.id);
    for (const t of [raw(o), raw(i)]) {
      t.xo = t.cat;
      t.cat = 'Transfers';
      t.xf = id;
    }
    n++;
  };
  for (const o of out) {
    const l = ins.get(k(o));
    if (!l) continue;
    const c = l
      .filter(i => !used.has(i.id) && i.acct !== o.acct && Math.abs(daysBetween(o.d, i.d)) <= 3)
      .map(i => [Math.abs(daysBetween(o.d, i.d)), i])
      .sort((a, b) => a[0] - b[0]);
    if (!c.length || (c.length > 1 && c[0][0] === c[1][0])) continue;
    link(o, c[0][1]);
  }
  if (new Set(cur.values()).size > 1) {
    const fin = pool.filter(t => t.amt > 0);
    for (const o of out) {
      if (used.has(o.id)) continue;
      const c = fin.filter(
        i =>
          !used.has(i.id) &&
          cur.get(i.acct) !== cur.get(o.acct) &&
          Math.abs(daysBetween(o.d, i.d)) <= 3 &&
          Math.abs(i.amt + o.amt) <= -o.amt * 0.03
      );
      if (c.length === 1) link(o, c[0]);
    }
  }
  S._rv++;
  return n;
}
function xfCount() {
  return S.tx.filter(t => t.xf).length / 2;
}
/** Saves what a statement proves: the days it covers, its first and last balance, and whether every row added up. */
function addProof(a, p) {
  a.st = (a.st || []).filter(s => !(s.f === p.f && s.t === p.t));
  a.st.push(p);
  a.st.sort((x, y) => (x.t < y.t ? -1 : 1));
}
const setBal = (a, v, d, src) => {
  if (v != null && d && (!a.balAsOf || d >= a.balAsOf)) {
    a.bal = v;
    a.balAsOf = d;
    a.balSrc = src;
  }
};
function addRows(i, a, plan, inc, src, catOf) {
  let added = 0,
    dup = 0;
  plan.forEach((r, n) => {
    if (!inc(r, n)) {
      dup++;
      if (r.with && r.with.b == null && r.t.b != null) r.with.b = r.t.b;
      return;
    }
    S.tx.push({
      id: uid(),
      d: r.t.d,
      desc: r.t.desc,
      amt: r.t.amt,
      acct: a.id,
      m: a.member,
      cat: catOf(r.t),
      src,
      ...(r.t.b != null ? { b: r.t.b } : {}),
      ...(r.st !== 'new' ? { nd: 1 } : {})
    });
    added++;
  });
  return { added, dup };
}
const importNote = o =>
  [
    `Added ${o.added} transactions`,
    o.dup ? `skipped ${o.dup} duplicates` : '',
    o.holds ? `updated ${o.holds} investments` : '',
    o.removed ? `removed ${plur(o.removed, 'closed deposit')}` : '',
    o.kept ? 'kept newer investment data' : '',
    o.xm ? `matched ${plur(o.xm, 'transfer')} between your accounts` : ''
  ].filter(Boolean);
function finishImport(o) {
  regular();
  save();
  const nt = importNote(o);
  S._last = {
    t: `${o.where}${o.from ? ': ' + fspan(o.from, o.to) : ''}`,
    bits: [...nt, o.proof || ''].filter(Boolean),
    src: o.src,
    added: o.added
  };
  toast(nt.join(', '));
  if (['settings', 'upd', 'vault'].includes(S.view)) S.view = 'up';
  S.dtab = 'check';
  nextImportOrRender();
}
function doImport() {
  readImp();
  const i = S.imp,
    m = i.meta;
  if (!i.acct) return toast('Choose which account this file is from');
  let a = S.accts.find(x => x.id === i.acct);
  if (!a) {
    if (!i.mem) return toast('Choose who this account belongs to');
    if (i.cur !== S.cur && rate(i.cur) == null) toast(`Set a rate for ${i.cur} in Settings, Currencies`);
  }
  txPlan(i);
  mark(`import of ${i.name}`);
  const src = uid();
  if (!a) {
    a = {
      id: uid(),
      name: (i.nm || '').trim() || (i.acctType === 'card' ? 'Credit card' : 'Bank account'),
      type: i.acctType,
      member: i.mem,
      cur: i.cur === S.cur ? undefined : i.cur,
      src
    };
    S.accts.push(a);
  }
  if (!a.no && m.no) a.no = m.no;
  if (!a.bank && i.bank) a.bank = i.bank;
  const ds = i.txs.map(t => t.d).sort(),
    from = ds[0],
    to = ds[ds.length - 1],
    run = i.run,
    { added, dup } = addRows(
      i,
      a,
      i.plan,
      (r, n) => willAdd(i, r, n),
      src,
      t => categorize(t.desc, t.amt)
    );
  if (run && run.usable) {
    addProof(a, { f: from, t: to, o: run.opening, c: run.closing, v: run.verified ? 1 : 0, src });
    setBal(a, run.closing, to, src);
  }
  if (m.bal != null) setBal(a, m.bal, m.balOn || to, src);
  if (m.type === 'card' && a.type === 'card') {
    if (m.limit) a.limit = m.limit;
    const dd = m.dueDate && parseDate(m.dueDate, 'dmy'),
      sd = (m.date && parseDate(m.date, 'dmy')) || to;
    if (dd) {
      a.due = +dd.slice(8);
      if (!a.dueOn || dd >= a.dueOn) {
        a.dueOn = dd;
        a.dueAmt = m.due;
      }
    }
    if (m.due != null && !(run && run.usable)) setBal(a, -m.due, sd, src);
  }
  S.uploads.unshift({
    id: src,
    name: i.name,
    kind: 'tx',
    at: Date.now(),
    hash: i.hash,
    acct: a.id,
    added,
    dup,
    total: i.txs.length,
    from,
    to,
    ok: run ? (run.verified ? 1 : 0) : undefined
  });
  const xm = matchTransfers();
  finishImport({ where: a.name, from, to, added, dup, xm, src, proof: run && run.verified ? 'every row matches the running balance' : '' });
}
