/*
 * Bank statement layout parser (pure functions, no DOM).
 *
 * Input: pages of positioned text items, [[{x, y, w, s}, ...], ...] (pdf.js text content).
 * Output: { bank, sections: [{ number, type, opening, closing, totals, rows: [{ d, desc, amt, bal }] }],
 *           holdings: [{ name, type, invested, value, maturity, rate }], warnings: [] }
 * Returns null when no table with separate deposit/withdrawal columns and dates is found, so
 * callers can fall back to the generic line parser.
 *
 * Why positions: statements with Deposit / Withdrawal columns say which side an amount is on only
 * by where it is printed. Reading the column removes the need to guess signs, and the running
 * balance is then used to double-check every row.
 */
(function (root) {
  'use strict';

  const AMT = /^\(?-?[₹$]?\s?\d[\d,]*\.\d{2}\)?-?(?:\s?(?:CR|DR)\.?)?$/i;
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const BANKS =
    /(ICICI|HDFC|State Bank of India|SBI|Axis|Kotak|IDFC FIRST|Yes Bank|Bank of Baroda|Punjab National|Canara|Union Bank|IndusInd|Federal Bank|Bank of India|IDBI|Standard Chartered|HSBC|RBL|AU Small Finance)/i;
  const pad = n => String(n).padStart(2, '0');

  function toNum(s) {
    const neg = /^\(.*\)$|-$|^-|dr\.?$/i.test(s.trim());
    const v = parseFloat(s.replace(/[^\d.]/g, ''));
    return neg ? -v : v;
  }

  /** dd-mm-yyyy, dd/mm/yy, dd Mon yyyy, dd-Mon-yy -> ISO date, or null. Day first, as Indian banks print it. */
  function parseDate(s) {
    s = s.trim();
    let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if (m) return iso(+m[3], +m[2], +m[1]);
    m = s.match(/^(\d{1,2})[ \-]([A-Za-z]{3})[A-Za-z]*[ \-,]*(\d{2,4})$/);
    if (m && MONTHS[m[2].toLowerCase()]) return iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
    return null;
  }
  function iso(y, mo, d) {
    if (y < 100) y += 2000;
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }

  function groupLines(items) {
    const rows = [];
    for (const it of items.slice().sort((a, b) => b.y - a.y || a.x - b.x)) {
      const r = rows.find(r => Math.abs(r.y - it.y) < 3);
      if (r) r.items.push(it);
      else rows.push({ y: it.y, items: [it] });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x);
      let s = '',
        px = null;
      for (const it of r.items) {
        if (px !== null) s += it.x - px > 6 ? '  ' : it.x - px > 1 ? ' ' : '';
        s += it.s;
        px = it.x + it.w;
      }
      r.text = s.trim();
    }
    return rows;
  }

  /** Column positions from a header line, or null if this line is not a transaction table header. */
  function readHeader(line) {
    const its = line.items;
    const find = re => its.findIndex(i => re.test(i.s.trim()));
    const dateI = find(/^(txn\s*)?date$/i),
      dep = find(/^(deposits?|credits?|cr)\b/i),
      wd = find(/^(withdrawals?|debits?|dr)\b/i),
      bal = find(/balance/i);
    if (dateI < 0 || dep < 0 || wd < 0 || bal < 0) return null;
    const span = i => {
      let right = its[i].x + its[i].w;
      for (let k = i + 1; k < its.length; k++) {
        const nxt = its[k];
        if (
          nxt.x - right < 6 &&
          !/^(deposit|credit|withdraw|debit|balance|closing)/i.test(nxt.s.trim()) &&
          !/^(date|mode|narration|particulars)/i.test(nxt.s.trim()) &&
          k !== dep &&
          k !== wd &&
          k !== bal
        )
          right = nxt.x + nxt.w;
        else break;
      }
      return { left: its[i].x, right };
    };
    const partI = find(/narration|particulars|description|details/i);
    const partX = partI >= 0 ? its[partI].x : its[dateI].x + 45;
    // end of the particulars column = the next header item to its right (Chq./Ref. No., Value Dt, Deposits, ...)
    const ends = its.filter(i => i.x > partX + 5).map(i => i.x);
    const partEnd = ends.length ? Math.min(...ends) : Infinity;
    return { y: line.y, dateX: its[dateI].x, partX, partEnd, dep: span(dep), wd: span(wd), bal: span(bal) };
  }

  /**
   * The same header printed over two or three lines ("Withdrawal Amount" above "(INR )") or word by word, with the
   * other names banks use: Txn / Tran / Transaction / Value Date, Remarks, Withdrawal (Dr), Deposit (Cr).
   * Only lines without any digits can belong to it, so the first payment is never swallowed.
   */
  function readTallHeader(lines, at) {
    if (!/date/i.test(lines[at].text) && !(lines[at + 1] && /date/i.test(lines[at + 1].text))) return null;
    const cells = [];
    let end = at;
    for (let k = at; k < lines.length && k < at + 4 && lines[at].y - lines[k].y <= 30; k++) {
      if (/\d/.test(lines[k].text)) break;
      const parts = [];
      for (const it of lines[k].items) {
        const q = parts[parts.length - 1];
        if (q && it.x - q.r <= 4) {
          q.s += ' ' + it.s.trim();
          q.r = it.x + it.w;
        } else parts.push({ s: it.s.trim(), l: it.x, r: it.x + it.w });
      }
      for (const q of parts) {
        const c = cells.find(c => q.l < c.r - 1 && q.r > c.l + 1);
        if (c) {
          c.s += ' ' + q.s;
          c.l = Math.min(c.l, q.l);
          c.r = Math.max(c.r, q.r);
        } else cells.push(q);
      }
      end = k;
      const has = re => cells.some(c => re.test(c.s));
      if (
        has(/date/i) &&
        has(/^(withdraw|debit|dr\b)/i) &&
        has(/^(deposit|credit|cr\b)/i) &&
        has(/balance/i) &&
        !(
          lines[k + 1] &&
          lines[at].y - lines[k + 1].y <= 30 &&
          lines[k + 1].items.every(i => /^\(?(inr|rs\.?|dr|cr|amount|amt\.?|no\.?|number|date|balance)\b[^\d]*$/i.test(i.s.trim()))
        )
      )
        break;
    }
    const get = re => cells.find(c => re.test(c.s)),
      wd = get(/^(withdraw|debit|dr\b)/i),
      dep = get(/^(deposit|credit|cr\b)/i),
      bal = get(/balance/i);
    const date = get(/^date$/i) || get(/^(txn|tran|trans|transaction|post(ing)?)\.?\s*(date|dt)/i) || get(/^(value\s*)?(date|dt)\b/i),
      part = get(/narration|particulars|description|remarks|details/i);
    if (!date || !wd || !dep || !bal || !part || wd === dep || new Set([date, part, wd, dep, bal]).size < 5) return null;
    const ends = cells.filter(c => c.l > part.l + 5).map(c => c.l),
      sp = c => ({ left: c.l, right: c.r });
    return {
      y: lines[end].y,
      end,
      tall: true,
      dateX: date.l,
      partX: part.l,
      partEnd: ends.length ? Math.min(...ends) : Infinity,
      dep: sp(dep),
      wd: sp(wd),
      bal: sp(bal)
    };
  }

  /** The transaction date left of the narration: the one under the date heading, also when it is printed in pieces. */
  function dateIn(line, hdr) {
    const its = line.items.filter(i => i.x < hdr.partX - 3);
    let best = null,
      bd = 60;
    for (let i = 0; i < its.length; i++) {
      let t = '';
      for (let k = i; k < Math.min(its.length, i + 3); k++) {
        t = (t + ' ' + its[k].s.trim()).trim();
        const d = parseDate(t),
          off = Math.abs(its[i].x - hdr.dateX);
        if (d && off < bd) {
          bd = off;
          best = d;
        }
      }
    }
    return best;
  }

  /** Some files hold the date and the narration as one piece of text. Cut it at the date, so that each lands in its column. */
  function splitDate(line, hdr) {
    const it = line.items[0],
      m =
        it &&
        it.x < hdr.partX - 3 &&
        it.x + it.w > hdr.partX &&
        it.s.match(/^\s*(\d{1,2}[-\/. ](?:\d{1,2}|[A-Za-z]{3})[-\/. ]\d{2,4})\s+(\S.*)$/);
    if (!m || !parseDate(m[1])) return line;
    const cut = Math.max(hdr.partX, it.x + (it.w * m[1].length) / it.s.length);
    return {
      ...line,
      items: [
        { ...it, s: m[1], w: Math.max(1, hdr.partX - it.x - 4) },
        { ...it, s: m[2], x: cut, w: Math.max(1, it.x + it.w - cut) },
        ...line.items.slice(1)
      ]
    };
  }

  function columnOf(h, it) {
    const r = it.x + it.w;
    let best = null,
      bd = Infinity;
    for (const k of ['dep', 'wd', 'bal']) {
      const c = h[k],
        d = r < c.left - 4 ? c.left - r : r > c.right + 6 ? r - c.right : Math.abs(r - c.right) / 100;
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    return bd < 40 ? best : null;
  }

  // Which bank issued the statement. Other banks' names turn up inside UPI narrations (name@sbipay, "SBI PAYMEN"),
  // so those are ignored; IFSC codes weigh most, then names near the top, then names anywhere else.
  const IFSC = {
    ICIC: 'ICICI',
    SBIN: 'SBI',
    HDFC: 'HDFC',
    UTIB: 'AXIS',
    KKBK: 'KOTAK',
    YESB: 'YES BANK',
    IDFB: 'IDFC FIRST',
    BARB: 'BANK OF BARODA',
    PUNB: 'PUNJAB NATIONAL',
    CNRB: 'CANARA',
    UBIN: 'UNION BANK',
    INDB: 'INDUSIND',
    FDRL: 'FEDERAL BANK',
    BKID: 'BANK OF INDIA',
    IBKL: 'IDBI',
    SCBL: 'STANDARD CHARTERED',
    HSBC: 'HSBC',
    RATN: 'RBL',
    AUBL: 'AU SMALL FINANCE'
  };
  // One spelling per bank, so "ICICI Bank", "ICICI BANK Ltd" and "icici" are the same account holder.
  const ALIAS = {
    'ICICI BANK': 'ICICI',
    'HDFC BANK': 'HDFC',
    'AXIS BANK': 'AXIS',
    'KOTAK MAHINDRA BANK': 'KOTAK',
    'KOTAK MAHINDRA': 'KOTAK',
    'KOTAK BANK': 'KOTAK',
    'STATE BANK OF INDIA': 'SBI',
    'UNION BANK OF INDIA': 'UNION BANK',
    'INDUSIND BANK': 'INDUSIND',
    'IDFC FIRST BANK': 'IDFC FIRST',
    'IDFC BANK': 'IDFC FIRST',
    YES: 'YES BANK',
    PNB: 'PUNJAB NATIONAL',
    'PUNJAB NATIONAL BANK': 'PUNJAB NATIONAL',
    'CANARA BANK': 'CANARA',
    'IDBI BANK': 'IDBI',
    'RBL BANK': 'RBL',
    BOB: 'BANK OF BARODA',
    FEDERAL: 'FEDERAL BANK',
    BOI: 'BANK OF INDIA',
    'STANDARD CHARTERED BANK': 'STANDARD CHARTERED',
    'HSBC BANK': 'HSBC'
  };
  function canonBank(b) {
    let x = String(b || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, ' ')
      .replace(/\s+(LTD\.?|LIMITED)$/, '');
    return ALIAS[x] || x;
  }
  // The issuing bank is identified from the header of page 1: its own website, a labelled IFSC code or its name.
  // A bank named as a landmark in an address ("NEAR SBI BANK") is not the issuer, and bank codes inside
  // narrations (NEFT/IMPS counterparties further down the page and on later pages) are never evidence.
  const HOSTS = [
    [/icicibank\./, 'ICICI'],
    [/hdfcbank\./, 'HDFC'],
    [/(?:^|[^a-z])sbi\.co\.in|onlinesbi/, 'SBI'],
    [/axisbank\./, 'AXIS'],
    [/kotak\./, 'KOTAK'],
    [/idfcfirstbank\./, 'IDFC FIRST'],
    [/yesbank\./, 'YES BANK'],
    [/bankofbaroda\./, 'BANK OF BARODA'],
    [/pnbindia\./, 'PUNJAB NATIONAL'],
    [/canarabank\./, 'CANARA'],
    [/unionbankofindia\./, 'UNION BANK'],
    [/indusind\./, 'INDUSIND'],
    [/federalbank\./, 'FEDERAL BANK'],
    [/(?<!union)bankofindia\./, 'BANK OF INDIA'],
    [/idbibank\./, 'IDBI'],
    [/(?:^|[^a-z])sc\.com/, 'STANDARD CHARTERED'],
    [/hsbc\./, 'HSBC'],
    [/rblbank\./, 'RBL'],
    [/aubank\./, 'AU SMALL FINANCE']
  ];
  const LANDMARK = /\b(?:NEAR|NR|OPP|OPPOSITE|BESIDE|BEHIND|ADJ|ADJACENT|NEXT TO|ABOVE|BELOW|AT)\.?\s+(?:THE\s+)?$/i;
  function detectBank(pageLines) {
    const re = new RegExp(BANKS.source, 'gi');
    const clean = arr => arr.map(t => t.replace(/\S*@\S*/g, ' ')).filter(t => !/\bUPI\//i.test(t));
    const score = new Map(),
      order = [];
    const add = (b, w) => {
      if (!b) return;
      if (!score.has(b)) {
        score.set(b, 0);
        order.push(b);
      }
      score.set(b, score.get(b) + w);
    };
    const names = (lines, wFirst, wRest) =>
      lines.forEach((line, i) => {
        for (const m of line.matchAll(re)) {
          if (LANDMARK.test(line.slice(Math.max(0, m.index - 14), m.index))) continue; // an address landmark
          add(canonBank(m[0]), i < 4 ? wFirst : wRest);
        }
      });
    const head = clean((pageLines[0] || []).slice(0, 14));
    head.forEach(line => {
      const low = line.toLowerCase();
      for (const [rx, b] of HOSTS) if (rx.test(low)) add(b, 20);
      for (const m of line.matchAll(/IFS?C(?:\s*Code)?\s*[:\-]?\s*([A-Z]{4})0[A-Z0-9]{6}/gi))
        if (IFSC[m[1].toUpperCase()]) add(canonBank(IFSC[m[1].toUpperCase()]), 20);
      for (const m of line.matchAll(/\b([A-Z]{4})0[A-Z0-9]{6}\b/g)) if (IFSC[m[1]]) add(canonBank(IFSC[m[1]]), 4);
    });
    names(head, 6, 3);
    const best = () => {
      let b = '',
        top = 0;
      for (const x of order)
        if (score.get(x) > top) {
          b = x;
          top = score.get(x);
        }
      return b;
    };
    let bank = best();
    if (bank) return { bank, sure: true };
    // nothing in the header of page 1: look at the first lines of the other pages, names only
    pageLines.slice(1).forEach(ls => names(clean(ls.slice(0, 4)), 2, 2));
    bank = best();
    if (bank) return { bank, sure: true };
    // last resort over the whole text, flagged as unsure so the import dialog asks you to check
    names(clean(pageLines.flat()), 1, 1);
    return { bank: best(), sure: false };
  }

  /** NPS (National Pension System) Tier I/II transaction statements: one holding per PRAN, not a bank account. */
  function parseNPS(pages) {
    const lines = [];
    for (const p of pages) for (const l of groupLines(p)) lines.push(l.text.replace(/\s+/g, ' '));
    const head = lines.slice(0, 90).join('\n');
    if (!/NPS Transaction Statement/i.test(head)) return null;
    const pran = (head.match(/PRAN\s+(\d{12})/) || [])[1];
    if (!pran) return null;
    const warnings = [];
    const who = ((head.match(/Subscriber Name\s+(.+?)(?:\s+Tier [I]+ Status|\n|$)/i) || [])[1] || '').trim();
    const tier = (head.match(/Statement for\s+Tier\s+(I{1,2})\s+Account/i) || [])[1] || 'I';
    let value = null,
      invested = null;
    const schemes = [];
    let asof = null;
    for (const t of lines) {
      let m = t.match(
        /(?:₹\s*)?([\d,]+\.\d{2})\s+(\d+)\s+(?:₹\s*)?([\d,]+\.\d{2})\s+(?:₹\s*)?([\d,]+\.\d{2})\s+(?:₹\s*)?(-?[\d,]+\.\d{2})/
      );
      if (m && value === null) {
        value = toNum(m[1]);
        invested = toNum(m[3]);
        continue;
      }
      m = t.match(/^(.*SCHEME\s+[A-Z0-9]+.*?TIER\s+I{1,2}(?:\s+POP)?)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{4})\s+([\d,]+\.\d{4})$/i);
      if (m) {
        schemes.push({ name: m[1].trim(), value: toNum(m[2]), units: toNum(m[3]) });
        continue;
      }
      m = t.match(/(\d{1,2}-[A-Za-z]{3}-\d{4})\s+Closing Balance/i);
      if (m) {
        const d = parseDate(m[1]);
        if (d && (!asof || d > asof)) asof = d;
      }
    }
    const sumSch = Math.round(schemes.reduce((a, x) => a + x.value, 0) * 100) / 100;
    if (value === null && schemes.length) value = sumSch;
    if (value === null) return null;
    if (schemes.length && Math.abs(sumSch - value) > 1)
      warnings.push('The scheme values do not add up to the total value. Check the figures.');
    if (invested === null) {
      invested = 0;
      warnings.push('Total contribution was not found, so Invested is 0.');
    }
    return {
      bank: 'NPS',
      bankSure: true,
      nps: true,
      who,
      tier,
      sections: [],
      fdListed: false,
      warnings,
      holdings: [
        { kind: 'NPS', number: pran, invested: Math.round(invested * 100) / 100, value: Math.round(value * 100) / 100, asof, schemes }
      ]
    };
  }

  /* ---------- consolidated fund statement (CAMS and KFintech, the detailed kind) ----------
   * Every fund prints its units before and after each payment, so a file proves itself: opening units plus every row must
   * give the printed balance on each row and at the end. Rows look like
   *   05-Jan-2026   Purchase - SIP   4,999.75   99.995   50.000   99.995        date, text, amount, units, price, balance
   *   05-Jan-2026   *** Stamp Duty ***   0.25                                   amount only
   */
  const FNUM = /^\(?-?\d[\d,]*\.\d+\)?$/,
    FDATE = /^(\d{1,2}[-\s]?[A-Za-z]{3}[-\s]?\d{4})\s+(.*)$/;
  const fdate = t => parseDate(t.replace(/^(\d{1,2})[-\s]?([A-Za-z]{3})[-\s]?(\d{4})$/, '$1-$2-$3'));
  function parseCAS(pages) {
    const lines = [];
    for (const p of pages) for (const l of groupLines(p)) lines.push(l.text.replace(/\s+/g, ' '));
    const text = lines.join('\n'),
      head = lines.slice(0, 80).join('\n');
    if (!/consolidated account statement/i.test(head)) return null;
    if (!/opening unit balance/i.test(text))
      return { cas: true, funds: [], warnings: [], why: /NSDL|Central Depository|CDSL/i.test(head) ? 'depository' : 'summary' };
    const per = head.match(/(\d{2}-[A-Za-z]{3}-\d{4})\s+to\s+(\d{2}-[A-Za-z]{3}-\d{4})/i),
      funds = [],
      warnings = [];
    let folio = '',
      buf = [],
      cur = null;
    const mail = lines.findIndex(t => /^email\s*id\s*:/i.test(t)),
      who = mail >= 0 && /^[A-Za-z][A-Za-z .']+$/.test(lines[mail + 1] || '') ? lines[mail + 1].trim() : '';
    const nameOf = () => {
      for (let i = buf.length - 1; i >= 0; i--) {
        if (!/^(?=[A-Z0-9]*[A-Z])[A-Z0-9]{2,}\s?-\s?\S/.test(buf[i]) || /^ARN|CASWS/.test(buf[i])) continue;
        const l = [];
        for (const t of buf.slice(i, i + 4)) {
          if (l.length && /nominee|^date transaction|folio no|^page /i.test(t)) break;
          l.push(t);
        }
        const all = l.join(' ');
        if (!/registrar/i.test(all)) continue;
        const name = all
          .replace(/^[A-Z0-9]+\s?-\s?/, '')
          .replace(/registrar\s*:?\s*(cams|kfintech|kfin|karvy)?/gi, ' ')
          .replace(/\(\s*advisor\s*:[^)]*\)?/gi, ' ')
          .replace(/[-\s]*isin\s*:?\s*(INF[A-Z0-9]*)?/gi, ' ')
          .replace(/\((formerly|erstwhile|non-demat|demat).*?(\)|$)/gi, ' ')
          .replace(/\b(nominee \d|ARN-?\d+).*$/i, ' ');
        return {
          name: name
            .replace(/\s+/g, ' ')
            .replace(/[\s\-:,(]+$/, '')
            .trim(),
          isin: (all.match(/\bINF[0-9A-Z]{8}\d\b/) || [])[0] || ''
        };
      }
      return { name: '', isin: '' };
    };
    const val = t => {
        const n = Math.abs(toNum(t));
        return /^\(|^-/.test(t.trim()) ? -n : n;
      },
      near = (a, b) => Math.abs(a - b) < 0.0015,
      r3 = n => Math.round(n * 1e4) / 1e4;
    const kind = (d, u) =>
      /revers|reject|dishono|not received/i.test(d)
        ? 'x'
        : /switch|\bs ?t ?p\b|systematic transfer|merger/i.test(d)
          ? u > 0
            ? 'si'
            : 'so'
          : u > 0
            ? /reinvest/i.test(d)
              ? 'r'
              : /bonus/i.test(d)
                ? 'n'
                : 'b'
            : 's';
    for (const t of lines) {
      let m = t.match(/folio\s+no\s*[:.]\s*(\d+(?:\s*\/\s*\d+)?)/i);
      if (m && !/^\d{1,2}[-\s]?[A-Za-z]{3}/.test(t)) {
        folio = m[1].replace(/\s/g, '');
        buf = [];
        cur = null;
        continue;
      }
      m = t.match(/opening unit balance\s*:?\s*([\d,.]+)/i);
      if (m) {
        const n = nameOf();
        if (!n.name) warnings.push(`The name of a fund in folio ${folio} could not be read.`);
        cur = {
          ...n,
          name: n.name || 'Fund in folio ' + folio,
          folio,
          open: toNum(m[1]),
          run: toNum(m[1]),
          fl: [],
          bad: 0,
          close: null,
          nav: null,
          value: null,
          cost: null,
          asof: null,
          done: false
        };
        funds.push(cur);
        buf = [];
        continue;
      }
      if (cur) {
        if ((m = t.match(/closing unit balance\s*:?\s*([\d,.]+)/i))) {
          cur.close = toNum(m[1]);
          cur.done = true;
        }
        if ((m = t.match(/nav on\s+(\d{1,2}-[A-Za-z]{3}-\d{4})\s*:?\s*(?:INR\s*)?([\d,.]+)/i))) {
          cur.asof = fdate(m[1]);
          cur.nav = toNum(m[2]);
        }
        if ((m = t.match(/(?:valuation|market value) on\s+(\d{1,2}-[A-Za-z]{3}-\d{4})\s*:?\s*(?:INR\s*)?([\d,.]+)/i))) {
          cur.asof = fdate(m[1]);
          cur.value = toNum(m[2]);
        }
        if ((m = t.match(/total cost value\s*:?\s*(?:INR\s*)?([\d,.]+)/i))) cur.cost = toNum(m[1]);
      }
      if (!cur || cur.done) {
        buf.push(t);
        continue;
      }
      m = t.match(FDATE);
      const d = m && fdate(m[1]);
      if (!d) continue;
      const w = m[2].split(' '),
        nums = [];
      while (w.length && nums.length < 4 && FNUM.test(w[w.length - 1])) nums.unshift(val(w.pop()));
      const desc = w.join(' ').replace(/\*+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!nums.length) continue;
      const step = (u, bal) => (near(cur.run + u, bal) ? u : near(cur.run - u, bal) ? -u : null);
      if (nums.length >= 3) {
        // amount, units, price, balance; bonus units may come without an amount
        const bal = nums[nums.length - 1],
          full = nums.length === 4,
          a = Math.abs(full ? nums[0] : 0),
          u0 = full ? nums[1] : nums[0],
          u = step(u0, bal),
          un = u === null ? u0 : u;
        if (u === null) cur.bad++;
        cur.run = bal;
        cur.fl.push({ d, k: kind(desc, un), a: un > 0 ? a : -a, u: un });
      } else if (nums.length === 2 && step(nums[0], nums[1]) !== null) {
        const u = step(nums[0], nums[1]);
        cur.run = nums[1];
        cur.fl.push({ d, k: kind(desc, u), a: 0, u });
      } else if (/stamp/i.test(desc)) cur.fl.push({ d, k: 'f', a: Math.abs(nums[0]), u: 0 });
      else if (/dividend|idcw|\bdiv\b/i.test(desc) && !/reinvest|tds|tax/i.test(desc))
        cur.fl.push({ d, k: 'p', a: -Math.abs(nums[0]), u: 0 });
    }
    const list = funds
      .map(f => {
        const units = f.close === null ? r3(f.run) : f.close,
          ok = !f.bad && f.close !== null && near(f.run, f.close),
          value = f.value !== null ? f.value : f.nav !== null ? Math.round(units * f.nav * 100) / 100 : null;
        return {
          name: f.name,
          isin: f.isin,
          folio: f.folio,
          open: f.open,
          units,
          nav: f.nav,
          value: units ? value : 0,
          cost: f.cost,
          asof: f.asof || (per && fdate(per[2])),
          fl: f.fl,
          ok: ok && (value !== null || !units),
          bad: f.bad
        };
      })
      .filter(f => f.units || f.fl.length);
    return { cas: true, who, from: per ? fdate(per[1]) : null, to: per ? fdate(per[2]) : null, funds: list, warnings };
  }

  function parse(pages) {
    const np = parseNPS(pages) || parseCAS(pages);
    if (np) return np;
    const warnings = [];
    const all = pages.map((p, i) => ({ n: i + 1, lines: groupLines(p) }));
    const det = detectBank(all.slice(0, 2).map(p => p.lines.map(l => l.text))),
      bank = det.bank;

    // --- account summary and fixed deposits (usually on the first page) ---
    const typeByNumber = {},
      summary = [],
      holdings = [];
    let fdListed = false;
    for (const p of all)
      for (const l of p.lines) {
        const t = l.text.replace(/\s+/g, ' ');
        if (/^fixed deposits?\b/i.test(t)) fdListed = true;
        let m = t.match(/^(Savings|PPF|Current|Salary|Recurring Deposit|RD)\s*(?:A\/c|Account)\s+(\d{6,})\s+([\d,]+\.\d{2})/i);
        if (m) {
          typeByNumber[m[2]] = normType(m[1]);
          summary.push({ type: normType(m[1]), number: m[2], balance: toNum(m[3]) });
          continue;
        }
        m = t.match(
          /^(\d{8,})\s+(\d{1,2}-\d{1,2}-\d{4})\s+([\d,]+\.\d{2})\s+([\d.]+)\s+(.+?)\s+([\d,]+\.\d{2})\s+(\d{1,2}-\d{1,2}-\d{4})\s+([\d,]+\.\d{2})(?:\s+[A-Za-z-]+)?$/
        );
        if (m)
          holdings.push({
            kind: 'FD',
            number: m[1],
            opened: parseDate(m[2]),
            invested: toNum(m[3]),
            rate: parseFloat(m[4]),
            period: m[5],
            maturity: parseDate(m[7]),
            value: toNum(m[8]),
            bank
          });
      }

    // --- transaction tables ---
    const sections = [];
    let cur = null,
      hdr = null,
      tall = false;
    const newSection = (number, type) => {
      cur = {
        number,
        type: type || (number && typeByNumber[number]) || 'Account',
        opening: null,
        closing: null,
        totals: null,
        rows: [],
        missed: 0, // lines that look like a payment but could not be read
        closed: false
      };
      sections.push(cur);
      hdr = null;
    };

    for (const p of all) {
      let seg = null;
      const flush = () => {
        if (seg && seg.rows.length) attachNarration(seg);
        seg = null;
      };
      for (let li = 0; li < p.lines.length; li++) {
        let l = p.lines[li];
        const sec = l.text.match(/Statement of Transactions in\s+(?:([A-Za-z][A-Za-z ]*?)\s+)?Account Number:?\s*(\d+)/i);
        if (sec) {
          flush();
          newSection(sec[2], sec[1] ? normType(sec[1]) : null);
          continue;
        }
        const h = readHeader(l) || readTallHeader(p.lines, li);
        if (h) {
          if (h.tall) {
            tall = true;
            li = h.end;
          }
          flush();
          if (!cur || cur.closed) newSection(null, null);
          hdr = h;
          seg = { h, rows: [], text: [] };
          continue;
        }
        if (!cur || !hdr || cur.closed || !seg) continue;
        l = splitDate(l, hdr);
        const first = l.items[0];
        const date = first && first.x < hdr.partX - 3 ? (parseDate(first.s) && !hdr.tall ? parseDate(first.s) : dateIn(l, hdr)) : null;
        const cols = {};
        for (const it of l.items)
          if (AMT.test(it.s.trim()) && it.x + it.w > hdr.partEnd) {
            const c = columnOf(hdr, it);
            if (c && cols[c] === undefined) cols[c] = toNum(it.s);
          }
        const particulars = l.items
          .filter(it => it.x >= hdr.partX - 10 && it.x < hdr.partEnd && !AMT.test(it.s.trim()))
          .map(it => it.s.trim())
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (/^total\b/i.test(particulars) && !date) {
          cur.totals = { dep: cols.dep ?? null, wd: cols.wd ?? null, bal: cols.bal ?? null };
          cur.closed = true;
          flush();
          continue;
        }
        if (date) {
          if (
            /^(b\/f|brought forward|opening balance|balance b\/f)/i.test(particulars) &&
            cols.bal !== undefined &&
            cols.dep === undefined &&
            cols.wd === undefined
          ) {
            if (cur.opening === null) cur.opening = cols.bal;
            continue;
          }
          if (cols.dep === undefined && cols.wd === undefined) {
            // A date with no amount is not a payment. With an amount that fits no column it probably is one: say so.
            if (l.items.filter(it => AMT.test(it.s.trim())).length > 1) cur.missed++;
            continue;
          }
          const row = {
            d: date,
            y: l.y,
            desc: [],
            dep: cols.dep === undefined ? undefined : Math.abs(cols.dep),
            wd: cols.wd === undefined ? undefined : Math.abs(cols.wd),
            bal: cols.bal ?? null,
            own: particulars
          };
          seg.rows.push(row);
          cur.rows.push(row);
        } else if (particulars && cols.dep === undefined && cols.wd === undefined && cols.bal === undefined) {
          seg.text.push({ y: l.y, t: particulars });
        } else if (
          /^\s*\d{1,2}[-\/. ](\d{1,2}|[A-Za-z]{3})[-\/. ]\d{2,4}\b/.test(l.text) &&
          (cols.dep !== undefined || cols.wd !== undefined)
        )
          cur.missed++;
      }
      flush();
    }
    function attachNarration(s) {
      // Most banks centre a wrapped narration on its row; some start it on the row. Whichever fits the page better is used.
      const mid = splitNarration(s, false),
        top = splitNarration(s, true),
        use = top.cost < mid.cost * 0.5 ? top : mid;
      s.rows.forEach((r, i) => {
        r.desc = use.desc[i];
      });
    }
    function splitNarration(s, fromTop) {
      /*
       * Banks print a wrapped narration as a block of lines that is vertically centred on the line holding the
       * date and amounts. So the lines of one page are split into one contiguous block per row, choosing the
       * split whose block centres sit closest to their rows (dynamic programming over the line order).
       */
      const rows = s.rows;
      const L = s.text.slice();
      for (const r of rows) if (r.own) L.push({ y: r.y, t: r.own, row: r });
      L.sort((a, b) => b.y - a.y);
      const n = L.length,
        m = rows.length;
      if (!n) return { cost: 0, desc: rows.map(() => '') };
      const anchor = rows.map(r => L.findIndex(x => x.row === r));
      const INF = 1e18;
      const cost = (i, a, e) => {
        const c = (fromTop ? L[a].y : (L[a].y + L[e].y) / 2) - rows[i].y;
        return c * c;
      };
      // f[i][e]: best cost with rows 0..i placed and block i ending at line e
      const f = Array.from({ length: m }, () => new Float64Array(n).fill(INF));
      const from = Array.from({ length: m }, () => new Int32Array(n).fill(-1));
      for (let e = 0; e < n; e++) {
        if (anchor[0] >= 0 && anchor[0] > e) continue;
        f[0][e] = cost(0, 0, e);
      }
      for (let i = 1; i < m; i++) {
        for (let e = i; e < n; e++) {
          for (let b = i - 1; b < e; b++) {
            if (f[i - 1][b] >= INF) continue;
            const a = b + 1;
            if (anchor[i] >= 0 && (anchor[i] < a || anchor[i] > e)) continue;
            const c = f[i - 1][b] + cost(i, a, e);
            if (c < f[i][e]) {
              f[i][e] = c;
              from[i][e] = b;
            }
          }
        }
      }
      let e = n - 1;
      const desc = rows.map(() => ''),
        clean = l =>
          l
            .map(x => x.t)
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
      if (f[m - 1][e] >= INF) {
        // no consistent split: fall back to the nearest row
        const near = rows.map(() => []);
        for (const t of L) {
          let best = 0,
            bd = Infinity;
          rows.forEach((r, i) => {
            const d = Math.abs(r.y - t.y);
            if (d < bd) {
              bd = d;
              best = i;
            }
          });
          near[best].push(t);
        }
        return { cost: INF, desc: near.map(clean) };
      }
      const total = f[m - 1][e];
      for (let i = m - 1; i >= 0; i--) {
        const b = i > 0 ? from[i][e] : -1;
        desc[i] = clean(L.slice(b + 1, e + 1));
        e = b;
      }
      return { cost: total, desc };
    }

    const out = [];
    for (const s of sections) {
      if (!s.rows.length) continue;
      // Newest first is as common as oldest first. The running balance says which one this is.
      const off = l => {
        let n = 0,
          q = null;
        for (const r of l) {
          if (r.bal !== null && q !== null && Math.abs(q + (r.dep || 0) - (r.wd || 0) - r.bal) > 0.015) n++;
          if (r.bal !== null) q = r.bal;
        }
        return n;
      };
      if (s.rows.length > 1 && s.opening === null) {
        const back = s.rows.slice().reverse();
        if (off(back) < off(s.rows)) s.rows = back;
      }
      if (s.opening === null && s.rows[0].bal !== null && !off(s.rows) && s.rows.length > 1)
        s.opening = Math.round((s.rows[0].bal - (s.rows[0].dep || 0) + (s.rows[0].wd || 0)) * 100) / 100;
      let prev = s.opening,
        bad = 0,
        fixed = 0;
      const rows = [];
      for (const r of s.rows) {
        let amt = (r.dep || 0) - (r.wd || 0);
        if (r.dep && r.wd) {
          warnings.push('A row has both a deposit and a withdrawal.');
        }
        if (r.bal !== null && prev !== null) {
          const delta = Math.round((r.bal - prev) * 100) / 100;
          if (Math.abs(Math.abs(delta) - Math.abs(amt)) > 0.015) bad++;
          else if (Math.sign(delta) !== Math.sign(amt)) {
            amt = delta;
            fixed++;
          }
        }
        if (r.bal !== null) prev = r.bal;
        if (!amt) continue;
        rows.push({ d: r.d, desc: tidy(r.desc) || r.desc || 'Transaction', amt: Math.round(amt * 100) / 100, bal: r.bal });
      }
      const last = rows.length ? rows[rows.length - 1].bal : null;
      const sumIn = rows.filter(r => r.amt > 0).reduce((a, r) => a + r.amt, 0),
        sumOut = -rows.filter(r => r.amt < 0).reduce((a, r) => a + r.amt, 0);
      const closing = s.totals && s.totals.bal !== null ? s.totals.bal : last;
      const check = {
        rows: rows.length,
        missed: s.missed,
        mismatched: bad,
        signFixed: fixed,
        totalsMatch: s.totals ? Math.abs(sumIn - (s.totals.dep || 0)) < 0.5 && Math.abs(sumOut - (s.totals.wd || 0)) < 0.5 : null,
        closingMatch: s.opening !== null && closing !== null ? Math.abs(s.opening + sumIn - sumOut - closing) < 0.5 : null
      };
      if (s.missed)
        warnings.push(`${s.missed} line(s) look like payments but could not be read. Compare the number of payments with the file.`);
      if (bad)
        warnings.push(
          `${bad} row(s) in account ${last4(s.number) || ''} do not match the running balance.`.replace('account  ', 'one account ')
        );
      out.push({ number: s.number, type: s.type, opening: s.opening, closing, totals: s.totals, check, rows });
    }
    if (!out.length) return null;
    // A layout met for the first time is only trusted when its own balances prove it. Otherwise the simple reader takes over.
    if (tall)
      for (const s of out) {
        const n = s.rows.length,
          rows = s.rows.filter(r => r.bal !== null).length;
        if (rows < n * 0.9 || s.check.missed > n * 0.1 || s.check.mismatched > Math.max(0, n * 0.1)) return null;
      }
    if (out.length === 1 && !out[0].number) {
      const top = all[0].lines
          .slice(0, 45)
          .map(l => l.text)
          .join('\n'),
        m = top.match(/(?:account|a\/c)\s*(?:no|num|number)?\.?\s*[:\-]?\s*(?:[A-Z]{3}\s+)?([\dXx*]{2,}\d{4,})\b/i);
      if (m) out[0].number = m[1].replace(/\D/g, '');
    }

    // balances from the summary become holdings for non-bank-account products (PPF)
    for (const a of summary) {
      if (a.type !== 'PPF') continue;
      const sec = out.find(s => s.number === a.number);
      const interest = sec ? sec.rows.filter(r => r.amt > 0 && /int/i.test(r.desc)).reduce((x, r) => x + r.amt, 0) : 0;
      holdings.push({
        kind: 'PPF',
        number: a.number,
        invested: Math.max(0, Math.round(a.balance - interest)),
        value: Math.round(a.balance),
        bank
      });
    }
    return { bank, bankSure: det.sure, sections: out, holdings, fdListed, warnings };
  }

  /** Drop machine reference numbers from narrations so they read like a merchant, and dedupe stays stable. */
  function tidy(d) {
    return d
      .replace(/\b\d{9,}\b/g, '')
      .replace(/\b[A-Za-z]{1,6}\d{10,}\b/g, '')
      .replace(/\b[A-Za-z]{0,4}[0-9a-f]{16,}\b/gi, '')
      .replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{6,12}(?=[A-Za-z])/g, '')
      .replace(/\s*\/\s*/g, '/')
      .replace(/\/{2,}/g, '/')
      .replace(/^\/|\/$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normType(s) {
    s = s.trim();
    if (/ppf/i.test(s)) return 'PPF';
    if (/sav/i.test(s)) return 'Savings';
    if (/current/i.test(s)) return 'Current';
    if (/salary/i.test(s)) return 'Salary';
    if (/rd|recurring/i.test(s)) return 'RD';
    return s.replace(/\s+/g, ' ');
  }
  const last4 = n => (n ? String(n).slice(-4) : '');

  const api = { parse, parseNPS, parseCAS, parseDate, groupLines, readHeader, tidy, canonBank };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PFStmt = api;
})(typeof window !== 'undefined' ? window : globalThis);
