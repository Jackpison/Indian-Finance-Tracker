/*
 * The money rules (pure functions, no DOM, no storage). The app and tests/engine.js both use this file.
 *
 * Every rupee lands in exactly one flow, so totals can be explained and never overlap:
 *   income    salary, interest, dividends, invoices and people or firms that pay you every month
 *   spent     everything in a spending category, less refunds from the same category
 *   invested  money put into investments, less money taken out
 *   moved     transfers between your own accounts and card bill payments (never income or spending)
 *   received  money in that nothing identifies as income. Shown on its own until you sort it.
 */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dt = s => new Date(s + 'T00:00:00');
  /* Day arithmetic runs tens of thousands of times per page, so it works on day numbers instead of parsing dates. */
  const dayNo = s => Date.UTC(+s.slice(0, 4), s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
  const addDays = (s, n) => {
    const d = new Date((dayNo(s) + n) * 864e5);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  };
  const daysBetween = (a, b) => dayNo(b) - dayNo(a);
  const r2 = n => Math.round(n * 100) / 100;
  const monthEnd = ym => {
    const [y, m] = ym.split('-').map(Number);
    return `${ym}-${pad(new Date(y, m, 0).getDate())}`;
  };
  const addMonths = (ym, n) => {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  };
  /** The same day n months away, clipped to the month's length; the last day of a month stays the last day. */
  function shiftMonths(d, n) {
    const ym = addMonths(d.slice(0, 7), n),
      e = monthEnd(ym);
    return d === monthEnd(d.slice(0, 7)) || d.slice(8) > e.slice(8) ? e : `${ym}-${d.slice(8)}`;
  }
  function monthKeys(from, to) {
    const o = [];
    let k = from.slice(0, 7);
    const e = to.slice(0, 7);
    while (k <= e) {
      o.push(k);
      k = addMonths(k, 1);
    }
    return o;
  }

  /* ---------- categories ---------- */
  const RECV = 'Money received';
  const NONSPEND = new Set(['Income', 'Investments', 'Transfers', RECV]);
  const INCOME =
    /salary|payroll|dividend|int on (fd|rd)|int\.? ?on\b|credit interest|sb int|interest (credited|paid|cr)|int\.? ?pd|int\.? ?cr\b|stipend|bonus|sal cr|\bpension\b|invoice|freelance|commission|consult(ing|ancy) fee|professional fee|rent received/i;
  const REFUND = /refund|revers(al|ed)|\brev\b|cash ?back|charge ?back|returned/i;
  const CARDPAY =
    /credit card payment|cc payment|cred club|\bcred\b|bbps.*card|card (bill )?payment|billdesk.*card|autopay.*card|card.*autopay/i;
  const KW = [
    [
      'Investments',
      /trf to (fd|rd)|fd clos|clo\w* pro\w*|(fd|rd) (booking|closure|premature)|zerodha|groww|upstox|kuvera|indmoney|smallcase|angel one|\bsip\b|mutual fund|\bmf\b|\bppf\b|\bnps\b|sukanya|\bssy\b|nse clearing|\bbse\b|ccil|icclindia|gold ?bees|\bfd\b|\brd\b|bluechip|nippon|mirae|parag parikh/i
    ],
    [
      'Transfers',
      /credit card payment|cc payment|cred club|\bcred\b|payment received|autopay|self transfer|\/self\b|own account|sweep|bbps.*card|card (bill )?payment/i
    ],
    ['Insurance', /\blic\b|insurance|hdfc life|sbi life|max life|star health|icici pru|policybazaar|acko|\bdigit\b|premium/i],
    ['EMI & Loans', /\bemi\b|loan|bajaj fin|\bnach\b|\becs\b|hdfc ltd/i],
    ['Fees', /dcardfee|dcard fee|sms ?chgs?|debit card (fee|annual)/i],
    ['Tax', /income tax|\bgst\b|\btds\b|advance tax|cbdt|property tax|challan|itns/i],
    ['Education', /school|college|tuition|byju|unacademy|udemy|coursera|university|\bexam\b/i],
    ['Housing', /\brent\b|maintenance|society|nobroker|magicbricks|landlord|housing/i],
    [
      'Utilities',
      /bescom|electricity|bses|tata power|adani elec|mahanagar|\bwater\b|\bjio\b|airtel|vodafone|bsnl|fibernet|broadband|piped gas|\bgas\b|recharge(?!.*fastag)|\bdth\b|tata play|\bvi\b/i
    ],
    [
      'Subscriptions',
      /netflix|spotify|hotstar|\bprime\b|youtube|\bapple\b|google (play|one)|icloud|jiocinema|sonyliv|zee5|chatgpt|openai|notion|adobe|cult\.?fit|\bgym\b|linkedin/i
    ],
    [
      'Dining',
      /swiggy(?!.*instamart)|zomato|restaurant|cafe|coffee|starbucks|mcdonald|domino|pizza|\bkfc\b|burger|haldiram|barbeque|biryani|\bchai\b|bakery|eatsure/i
    ],
    [
      'Groceries',
      /bigbasket|blinkit|zepto|instamart|d-?mart|reliance (fresh|smart)|more retail|jiomart|nature'?s basket|grofers|\bmilk\b|dairy|vegetable|kirana|supermarket|spencer|fresh/i
    ],
    ['Transport', /uber|\bola\b|rapido|fastag|petrol|fuel|hpcl|bpcl|iocl|indian oil|\bshell\b|metro|dmrc|bmtc|parking|namma/i],
    [
      'Travel',
      /irctc|makemytrip|goibibo|yatra|cleartrip|indigo|air india|vistara|spicejet|akasa|\boyo\b|airbnb|redbus|hotel|ixigo|abhibus|booking\.com/i
    ],
    ['Health', /apollo|pharmeasy|\b1mg\b|netmeds|medplus|hospital|clinic|diagnostic|\blab\b|practo|dental|pharmacy|medical/i],
    ['Entertainment', /bookmyshow|\bpvr\b|\binox\b|cinema|steam|dream11|gaming|concert|\binsider\b/i],
    [
      'Shopping',
      /amazon|amzn|flipkart|myntra|ajio|nykaa|meesho|croma|reliance digital|tata cliq|decathlon|lifestyle|pantaloons|westside|ikea|shoppers stop|h&m|zara|\bstore\b/i
    ],
    ['Fees', /\b(fee|fees|charges|charge|penalty|markup)\b|late payment|forex|\bchgs\b/i]
  ];
  /* money coming back from these is a refund; money in from a landlord, lender or insurer is not */
  const SHOPS = new Set(['Dining', 'Groceries', 'Transport', 'Travel', 'Shopping', 'Entertainment', 'Subscriptions', 'Health']);
  function autoCat(desc, amt) {
    const hit = () => {
      for (const [c, re] of KW) if (re.test(desc)) return c;
      return null;
    };
    if (amt > 0) {
      if (REFUND.test(desc)) {
        const c = hit();
        return c && !NONSPEND.has(c) ? c : 'Other';
      }
      if (INCOME.test(desc)) return 'Income';
      const c = hit();
      return c === 'Investments' || c === 'Transfers' || SHOPS.has(c) ? c : RECV;
    }
    return hit() || 'Other';
  }
  const STOP = new Set(
    'UPI NEFT IMPS POS ACH RTGS NACH ECS BIL MB IB TO BY TRANSFER DR CR PAYMENT PURCHASE DEBIT CARD ONLINE REF REFNO TXN P2A P2M ICICI HDFC SBI AXIS YBL OKAXIS OKHDFCBANK OKSBI OKICICI PAYTM IBL APL BANK LTD PVT LIMITED INDIA'.split(
      ' '
    )
  );
  /* Words that are a payee on their own, whatever follows them. */
  const BRAND = new Set(
    'AMAZON SWIGGY ZOMATO FLIPKART MYNTRA NYKAA MEESHO BIGBASKET BLINKIT ZEPTO DMART UBER RAPIDO FASTAG NETFLIX SPOTIFY HOTSTAR AIRTEL PAYTM PHONEPE GROWW ZERODHA STARBUCKS HPCL BPCL IOCL BESCOM IRCTC BOOKMYSHOW'.split(
      ' '
    )
  );
  /* Words that end a name: what the payment was for, the month, the city. Only after the first word. */
  const TAIL = new Set(
    'ORDER ORDERS BILL SALARY RENT PAY EMI SIP RECHARGE RETAIL COM WWW IN JAN FEB MAR APR MAY JUN JUL AUG SEP SEPT OCT NOV DEC JANUARY FEBRUARY MARCH APRIL JUNE JULY AUGUST SEPTEMBER OCTOBER NOVEMBER DECEMBER MUMBAI DELHI BANGALORE BENGALURU CHENNAI KOLKATA HYDERABAD PUNE AHMEDABAD GURGAON GURUGRAM NOIDA JAIPUR LUCKNOW KOCHI INDORE CHANDIGARH THANE'.split(
      ' '
    )
  );
  /* codes that banks put in front of the name */
  const CODE = new Set('WDL DEP TFR ONL INF INFT MMT CMS FT ATM UPIOUT UPIIN'.split(' '));
  const MK = new Map();
  /** Who was paid, in one or two words, so the same shop groups together whatever the reference numbers say. */
  function mkey(d) {
    let k = MK.get(d);
    if (k !== undefined) return k;
    k = nameKey(d);
    if (MK.size > 300000) MK.clear();
    MK.set(d, k);
    return k;
  }
  /* The name is in the first part of a narration that has one: UPI-THIRD WAVE CAFE-tw@ybl. The X's of a masked account
     number are not a name, and neither is a bank branch code. */
  function nameKey(d) {
    const parts = String(d)
      .toUpperCase()
      .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, ' ')
      .split(/[-/|@:*_,;]+/);
    for (const p of parts) {
      const w = p
          .replace(/[^A-Z& ]+/g, ' ')
          .split(/\s+/)
          .map(x => x.replace(/^X{2,}/, ''))
          .filter(x => x.length > 1 && !STOP.has(x) && !CODE.has(x)),
        u = w.filter((x, i) => x !== w[i - 1]);
      if (u.length) return BRAND.has(u[0]) || TAIL.has(u[1]) ? u[0] : u.slice(0, 2).join(' ');
    }
    return String(d).toUpperCase().slice(0, 12);
  }
  /* The names used up to 0.11.1: the first word alone when it had five letters or more. Up to 0.11.0 masked X's were kept. */
  function oldKey(d, masked) {
    const w = String(d)
        .toUpperCase()
        .replace(/[^A-Z& ]+/g, ' ')
        .split(/\s+/)
        .map(x => (masked ? x.replace(/^X{2,}/, '') : x))
        .filter(x => x.length > 1 && !STOP.has(x)),
      u = w.filter((x, i) => x !== w[i - 1]);
    return (u[0] && u[0].length >= 5 ? u[0] : u.slice(0, 2).join(' ')) || String(d).toUpperCase().slice(0, 12);
  }
  /** Moves the choices made under the old payee names to the new ones. Returns how many old names went. Run once. */
  function moveRules(rules, txs) {
    const was = { ...rules },
      gone = new Set(),
      live = new Set();
    for (const t of txs) {
      const b = mkey(t.desc);
      live.add(b);
      for (const a of [oldKey(t.desc, true), oldKey(t.desc, false)])
        for (const s of ['', '+'])
          if (a !== b && was[a + s]) {
            rules[b + s] = rules[b + s] || was[a + s];
            gone.add(a + s);
          }
    }
    /* a name that some payee still has keeps its choice */
    for (const k of gone) if (live.has(k.replace(/\+$/, ''))) gone.delete(k);
    for (const k of gone) delete rules[k];
    return gone.size;
  }
  /** Lines of a statement that are not payments: balances carried over and totals. */
  const NOTPAY =
    /^\W*((opening|closing) (balance|bal\b)|(balance )?(b\/f|c\/f)\b|(brought|carried) forward|(grand |sub ?|page )?total(s?\W*$| (amount|debits?|credits?|withdrawals?|deposits?|balance)\b))/i;
  /* Your own choices. Money in and money out are remembered apart: the friend you pay rent to is not a refund when they pay you. */
  const ruleKey = (desc, amt) => mkey(desc) + (amt > 0 ? '+' : '');
  function categorize(desc, amt, rules) {
    rules = rules || {};
    const own = rules[ruleKey(desc, amt)];
    if (own) return own;
    if (amt > 0) {
      const old = rules[mkey(desc)];
      if (old && (NONSPEND.has(old) || REFUND.test(desc) || SHOPS.has(old))) return old;
    }
    return autoCat(desc, amt);
  }
  /** Someone who pays you about once a month, three months or more, is income. Returns the transactions that qualify. */
  function regularPayers(txs, rules, floor = 5000) {
    const g = new Map(),
      out = [];
    for (const t of txs)
      if (t.amt > 0 && t.cat === RECV && !(rules || {})[ruleKey(t.desc, t.amt)]) {
        const k = mkey(t.desc) + '|' + t.acct;
        (g.get(k) || g.set(k, []).get(k)).push(t);
      }
    for (const a of g.values()) {
      const ms = [...new Set(a.map(t => t.d.slice(0, 7)))].sort();
      if (ms.length < 3 || a.length > ms.length * 1.5) continue;
      const am = a.map(t => t.amt).sort((x, y) => x - y),
        md = am[Math.floor(am.length / 2)];
      if (md < floor) continue;
      if (a.filter(t => Math.abs(t.amt - md) <= md * 0.35).length < a.length * 0.7) continue;
      const span = monthKeys(ms[0], ms[ms.length - 1]).length;
      if (ms.length < span * 0.7) continue;
      out.push(...a);
    }
    return out;
  }

  /* ---------- totals ---------- */
  function flows(a) {
    const o = { inc: 0, sp: 0, refund: 0, inv: 0, recv: 0, moved: 0, nInc: 0, nSp: 0, nInv: 0, nRecv: 0, nMoved: 0, net: 0, left: 0 };
    for (const t of a) {
      if (t.cat === 'Income') {
        o.inc += t.amt;
        o.nInc++;
      } else if (t.cat === 'Investments') {
        o.inv -= t.amt;
        o.nInv++;
      } else if (t.cat === 'Transfers') {
        o.moved += Math.abs(t.amt);
        o.nMoved++;
      } else if (t.cat === RECV) {
        o.recv += t.amt;
        o.nRecv++;
      } else {
        o.sp -= t.amt;
        o.nSp++;
        if (t.amt > 0) o.refund += t.amt;
      }
    }
    o.net = o.inc - o.sp;
    o.left = o.net - Math.max(0, o.inv);
    return o;
  }

  /* ---------- periods ---------- */
  const fyStart = (y, m) => (m >= 4 ? y : y - 1);
  const fyLabel = fy => `FY ${fy}–${String(fy + 1).slice(2)}`;
  /**
   * kind: 'm0' month, 'Nm', '5y', '10y', 'fy', 'all'. off: how many periods back. mn, mx: first and last day with data.
   * An unfinished period is compared with the same number of days of the one before, never with the whole of it.
   */
  function period(kind, off, mn, mx) {
    if (kind === 'all')
      return { kind, off: 0, from: mn, to: mx, end: mx, pf: null, pt: null, partial: false, prevOk: false, label: 'All time', mn, mx };
    const ym = mx.slice(0, 7);
    let from, to, n;
    if (kind === 'fy') {
      const fy = fyStart(+ym.slice(0, 4), +ym.slice(5)) - off;
      from = `${fy}-04-01`;
      to = `${fy + 1}-03-31`;
      n = 12;
    } else {
      n = kind === 'm0' ? 1 : /y$/.test(kind) ? parseInt(kind) * 12 : parseInt(kind);
      const last = addMonths(ym, -off * n);
      from = addMonths(last, 1 - n) + '-01';
      to = monthEnd(last);
    }
    const partial = to > mx,
      end = partial ? mx : to,
      pf = addMonths(from.slice(0, 7), -n) + '-01',
      pt = partial ? shiftMonths(mx, -n) : addDays(from, -1);
    const label =
      kind === 'fy'
        ? fyLabel(+from.slice(0, 4))
        : n === 1
          ? dt(from).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
          : off
            ? `${n > 12 ? n / 12 + ' years' : n + ' months'} to ${dt(to).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`
            : n > 12 && n % 12 === 0
              ? `Last ${n / 12} years`
              : `Last ${n} months`;
    return { kind, off, from, to, end, pf, pt, partial, prevOk: mn <= addDays(pf, 7), label, mn, mx };
  }
  /**
   * Accounts that went quiet long before the newest payment on record, so a statement is probably still to come.
   * One payment typed in today must not make last month's statements look like a drop in spending.
   * by: Map of account id to its payments. Returns { ids, d (last day covered), share (of recent spending) }.
   */
  function behind(accts, by, mx) {
    const ids = [];
    let d = '',
      all = 0,
      lost = 0;
    for (const a of accts) {
      const l = by.get(a.id) || [];
      if (a.closed || a.sub === 'PPF' || !l.length) continue;
      let last = l.reduce((m, t) => (t.d > m ? t.d : m), '');
      const from = addDays(last, -90),
        rec = l.filter(t => t.d > from),
        sp = rec.reduce((x, t) => x + Math.abs(t.amt), 0);
      for (const st of a.st || []) if (st.t > last) last = st.t;
      all += sp;
      const days = new Set(rec.map(t => t.d)).size;
      if (days < 5 || daysBetween(last, mx) <= Math.max(10, (3 * 90) / days)) continue;
      ids.push(a.id);
      lost += sp;
      if (last > d) d = last;
    }
    return { ids, d, share: all ? lost / all : 0 };
  }
  /** Months that are over, so an average is not dragged down by a month that has only begun. */
  function fullMonths(keys, mn, mx) {
    return keys.filter(k => monthEnd(k) <= addDays(mx, 2) && k + '-01' >= addDays(mn, -4));
  }

  /* ---------- balances and proof ---------- */
  /** Reads the running balance column: which way the rows run, whether signs are flipped, and which rows do not add up. */
  function checkRunning(rows) {
    const a = rows.filter(r => r.b != null && !isNaN(r.b));
    if (!a.length || a.length < rows.length * 0.9) return null;
    const run = (list, sg) => {
      const bad = [];
      for (let i = 1; i < list.length; i++) if (Math.abs(list[i - 1].b + sg * list[i].amt - list[i].b) > 0.015) bad.push(list[i]);
      return bad;
    };
    const rev = a.slice().reverse(),
      opts = [
        [a, 1, false, false],
        [rev, 1, true, false],
        [a, -1, false, true],
        [rev, -1, true, true]
      ].map(([l, sg, desc, flip]) => ({ l, sg, desc, flip, bad: run(l, sg) }));
    let best = opts[0];
    for (const o of opts) if (o.bad.length < best.bad.length) best = o;
    if (a.length === 1) best = opts[0];
    const n = a.length,
      usable = best.bad.length <= Math.max(0, (n - 1) * 0.1),
      f = best.l[0],
      z = best.l[n - 1];
    return {
      n,
      usable,
      verified: usable && n > 1 && !best.bad.length,
      desc: best.desc,
      flip: usable && n > 2 && best.flip,
      bad: best.bad,
      opening: r2(f.b - best.sg * f.amt),
      closing: z.b
    };
  }
  /** Compares a file with what is already saved. The same payment is described differently in a PDF and in a CSV, so date + amount decide,
      and a running balance (when both have one) settles two equal payments on one day. */
  function planImport(existing, incoming) {
    const at = new Map();
    for (const t of existing) {
      const k = t.d + '|' + t.amt;
      (at.get(k) || at.set(k, []).get(k)).push({ t, used: false });
    }
    const out = incoming.map(t => ({ t, st: 'new', with: null }));
    const norm = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
    for (const r of out) {
      const l = at.get(r.t.d + '|' + r.t.amt);
      if (!l) continue;
      const e = l.find(x => !x.used && norm(x.t.desc) === norm(r.t.desc));
      if (e) {
        e.used = true;
        r.st = 'same';
        r.with = e.t;
      }
    }
    for (const r of out) {
      if (r.st !== 'new') continue;
      const l = at.get(r.t.d + '|' + r.t.amt);
      if (!l) continue;
      const e = l.find(x => !x.used && !(x.t.b != null && r.t.b != null && Math.abs(x.t.b - r.t.b) > 0.015));
      if (e) {
        e.used = true;
        r.st = 'similar';
        r.with = e.t;
      }
    }
    return out;
  }
  /** Which saved account a file belongs to when it does not print a usable number: balances that continue, or payments already there. */
  function guessAccount(rows, run, accts, txByAcct) {
    let best = null;
    // One matching number can be chance, so the file must prove itself (its own rows add up) and start after that balance.
    const d0 = rows.reduce((m, t) => (t.d < m ? t.d : m), '9999');
    if (run && run.verified)
      for (const a of accts) {
        if (a.closed) continue;
        const ends = [...(a.st || []).map(s => [s.c, s.t]), [a.bal, a.balAsOf]].filter(
          ([x, d]) => x != null && Math.abs(x) > 0.5 && (!d || d <= d0)
        );
        if (ends.some(([x]) => Math.abs(x - run.opening) < 0.015)) {
          if (best) {
            best = null;
            break;
          }
          best = { id: a.id, why: 'the opening balance continues from this account' };
        }
      }
    if (best) return best;
    const keys = new Set(rows.map(t => t.d + '|' + t.amt));
    let top = 0;
    for (const a of accts) {
      let n = 0;
      const seen = new Set();
      for (const t of txByAcct.get(a.id) || []) {
        const k = t.d + '|' + t.amt;
        if (keys.has(k) && !seen.has(k)) {
          seen.add(k);
          n++;
        }
      }
      if (n > top) {
        top = n;
        best = { id: a.id, why: `${n} payments in it are already in this account` };
      }
    }
    return best && top >= 3 && top >= keys.size * 0.2 ? best : null;
  }
  /** Known balances of an account: statement ends and the balance you typed, oldest first. */
  function anchors(a) {
    const m = new Map();
    for (const s of a.st || []) if (s.c != null && s.t) m.set(s.t, s.c);
    if (a.bal != null && a.balAsOf) m.set(a.balAsOf, a.bal);
    return [...m].sort((x, y) => (x[0] < y[0] ? -1 : 1));
  }
  /** Balance at the end of each month, or null before the first record. txs: this account's transactions, any order. */
  function balanceSeries(a, txs, keys) {
    const an = anchors(a);
    if (!an.length) return keys.map(() => null);
    const t = txs.slice().sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0)),
      first = t.length ? t[0].d : an[0][0];
    const cum = [];
    let s = 0;
    for (const x of t) {
      s += x.amt;
      cum.push(s);
    }
    const upto = d => {
      let lo = 0,
        hi = t.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (t[m].d <= d) lo = m + 1;
        else hi = m;
      }
      return lo ? cum[lo - 1] : 0;
    };
    return keys.map(k => {
      const d = monthEnd(k);
      if (d < first && d < an[0][0]) return null;
      let p = null;
      for (const x of an) if (x[0] <= d) p = x;
      if (!p) p = an[0];
      return r2(p[1] + upto(d) - upto(p[0]));
    });
  }
  /** Places where one statement does not start where the last one ended: money moved that no imported statement shows. */
  function breaks(a) {
    const s = (a.st || [])
        .filter(x => x.f && x.t && x.o != null && x.c != null)
        .sort((x, y) => (x.f < y.f ? -1 : x.f > y.f ? 1 : x.t < y.t ? -1 : 1)),
      out = [];
    let prev = null;
    for (const x of s) {
      if (prev) {
        if (x.t <= prev.t) continue;
        if (x.f > prev.t) {
          const diff = r2(x.o - prev.c);
          out.push({ from: prev.t, to: x.f, diff, ok: Math.abs(diff) < 0.5 });
        }
      }
      prev = x;
    }
    return out;
  }
  /** One entry per month: 'ok' proven by a statement, 'data' has payments, 'quiet' nothing happened (proven), 'gap' nothing and unproven, 'late' after the last record. */
  function coverage(a, txs, uploads, keys) {
    const cnt = {};
    let mn = '9999',
      mx = '0000';
    for (const t of txs) {
      const k = t.d.slice(0, 7);
      cnt[k] = (cnt[k] || 0) + 1;
      if (k < mn) mn = k;
      if (k > mx) mx = k;
    }
    if (a.balAsOf && a.balAsOf.slice(0, 7) > mx && mx !== '0000') mx = a.balAsOf.slice(0, 7);
    const st = a.st || [],
      ups = (uploads || []).filter(u => u.from && (u.acct === a.id || (u.accts || []).includes(a.id))),
      br = breaks(a).filter(b => b.ok);
    const inside = (k, f, t) => k + '-31' >= f && k + '-01' <= t;
    return keys.map(k => {
      if (mn === '9999' || k < mn) return { k, s: 'none', n: 0 };
      const n = cnt[k] || 0,
        proven = st.some(x => x.v && inside(k, x.f, x.t));
      if (n) return { k, s: proven ? 'ok' : 'data', n };
      if (k > mx) return { k, s: 'late', n };
      return {
        k,
        s:
          proven ||
          br.some(b => inside(k, b.from, b.to)) ||
          ups.some(u => u.from.slice(0, 7) < k && u.to.slice(0, 7) > k && (u.accts || [u.acct]).length === 1)
            ? 'quiet'
            : 'gap',
        n
      };
    });
  }

  /* ---------- what a file says about itself ---------- */
  const DATE = '(\\d{1,2}[\\/.\\- ](?:\\d{1,2}|[A-Za-z]{3,9})[\\/.\\- ,]+\\d{2,4})';
  const money = s => {
    const v = parseFloat(String(s).replace(/,/g, ''));
    return isNaN(v) ? undefined : v;
  };
  function readMeta(text) {
    const t = String(text || '').replace(/[ \t]+/g, ' '),
      o = {},
      g = re => {
        const m = t.match(re);
        return m && m[1];
      };
    const card =
        /credit card statement|card (?:no|number)|minimum (?:amount |payment )?due|total (?:amount |payment )?due|payment due date/i.test(
          t
        ),
      last = s => {
        const d = String(s || '').replace(/\D/g, '');
        return d.length >= 4 ? d.slice(-4) : undefined;
      };
    if (card) {
      o.type = 'card';
      o.no = last(
        g(/card (?:no|number)\.?[^\dXx*\n]{0,12}([\dXx*][\dXx* \-]{6,24}\d{4})/i) ||
          g(/\b((?:\d{4}|[Xx*]{4})[ \-]?[\dXx*]{4}[ \-]?[Xx*]{4}[ \-]?\d{4})\b/)
      );
      o.due = money(g(/total (?:amount |payment |outstanding )?due[^\d]{0,40}([\d,]+\.\d{2})/i));
      o.limit = money(g(/(?<!available )(?:total )?credit limit[^\d]{0,30}([\d,]{5,}(?:\.\d{2})?)/i));
      o.dueDate = g(new RegExp('payment due date[^\\d]{0,20}' + DATE, 'i')) || undefined;
      o.date = g(new RegExp('statement date[^\\d]{0,20}' + DATE, 'i')) || undefined;
    } else {
      o.type = 'bank';
      o.no = last(g(/(?:a\/?c|account|acct)\.? ?(?:no|number|num|#)?\.?[^\dXx*\n]{0,16}([\dXx*][\dXx* \-]{4,24}\d{3,})/i));
    }
    o.cur =
      (g(new RegExp('(?:currency|curr(?:ency)? code)[^A-Za-z]{0,6}(' + CURS.join('|') + ')\\b', 'i')) || '').toUpperCase() || undefined;
    for (const k in o) if (o[k] === undefined) delete o[k];
    o.sure = !!(card || o.no);
    return o;
  }

  /* ---------- the data check: what could make a number wrong, and by how much ---------- */
  function health(S, today, member) {
    const mine = m => !member || member === 'all' || m === member,
      out = [],
      by = new Map();
    for (const t of S.tx) (by.get(t.acct) || by.set(t.acct, []).get(t.acct)).push(t);
    const accts = S.accts.filter(a => !a.closed && mine(a.member)),
      add = o => out.push(o),
      sum = l => l.reduce((x, t) => x + Math.abs(t.amt), 0);
    const since = addMonths(today.slice(0, 7), -24);
    for (const a of accts) {
      if (a.sub === 'PPF') continue;
      const tx = by.get(a.id) || [];
      for (const b of breaks(a))
        if (!b.ok && b.to.slice(0, 7) >= since) add({ k: 'break', sev: 3, a: a.id, from: b.from, to: b.to, v: Math.abs(b.diff) });
      if (new Set(tx.map(t => t.d.slice(0, 7))).size >= 3) {
        const keys = monthKeys(
            tx.reduce((m, t) => (t.d < m ? t.d : m), '9999'),
            today
          ),
          g = coverage(a, tx, S.uploads, keys)
            .filter(x => x.s === 'gap' && x.k >= since)
            .map(x => x.k);
        if (g.length) add({ k: 'gap', sev: 3, a: a.id, months: g });
      }
    }
    /* payments to or from someone in the family: usually money that only changed hands at home */
    const first = new Set((S.members || []).map(m => m.name.trim().split(/\s+/)[0].toUpperCase()).filter(n => n.length > 2)),
      isFam = t =>
        (t.cat === RECV || t.cat === 'Other') && !(S.rules || {})[ruleKey(t.desc, t.amt)] && first.has(mkey(t.desc).split(' ')[0]),
      fam = S.tx.filter(t => mine(t.m) && isFam(t));
    if (fam.length) add({ k: 'family', sev: 2, n: fam.length, v: sum(fam), keys: [...new Set(fam.map(t => ruleKey(t.desc, t.amt)))] });
    const rec = S.tx.filter(t => t.cat === RECV && mine(t.m) && !(S.rules || {})[ruleKey(t.desc, t.amt)]);
    if (rec.length) add({ k: 'recv', sev: 2, n: rec.length, v: sum(rec) });
    const oth = S.tx.filter(t => t.cat === 'Other' && mine(t.m) && !(S.rules || {})[ruleKey(t.desc, t.amt)]);
    if (oth.length) add({ k: 'other', sev: 2, n: oth.length, v: sum(oth) });
    const yr = addMonths(today.slice(0, 7), -11) + '-01',
      isCard = new Set(S.accts.filter(a => a.type === 'card').map(a => a.id)),
      paid = S.tx.filter(
        t => t.amt < 0 && !t.xf && t.cat === 'Transfers' && t.d >= yr && mine(t.m) && !isCard.has(t.acct) && CARDPAY.test(t.desc)
      );
    if (paid.length) {
      const cards = S.accts.filter(a => a.type === 'card' && mine(a.member)),
        seen = -flows(S.tx.filter(t => isCard.has(t.acct) && t.d >= yr && mine(t.m) && !NONSPEND.has(t.cat))).net,
        miss = r2(sum(paid) - Math.max(0, seen));
      if (!cards.length || miss > sum(paid) * 0.25)
        add({ k: 'cardpay', sev: 2, n: paid.length, v: cards.length ? miss : sum(paid), cards: cards.length });
    }
    const dup = duplicates(S.tx.filter(t => mine(t.m)));
    if (dup.length) add({ k: 'dup', sev: 3, n: dup.length, v: dup.reduce((x, p) => x + Math.abs(p[0].amt), 0) });
    const past = S.hold.filter(h => mine(h.m) && h.type === 'FD / RD' && h.maturity && h.maturity < today);
    if (past.length) add({ k: 'past', sev: 2, n: past.length, v: past.reduce((x, h) => x + h.value, 0), names: past.map(h => h.name) });
    const nobal = accts.filter(a => a.sub !== 'PPF' && a.bal == null && (by.get(a.id) || []).length);
    if (nobal.length) add({ k: 'nobal', sev: 2, n: nobal.length, accts: nobal.map(a => a.id) });
    const soon = S.hold.filter(h => mine(h.m) && h.maturity && h.maturity >= today && daysBetween(today, h.maturity) <= 30);
    if (soon.length) add({ k: 'soon', sev: 1, n: soon.length, v: soon.reduce((x, h) => x + h.value, 0), hs: soon.map(h => h.id) });
    const old = accts.filter(a => a.sub !== 'PPF' && a.balAsOf && daysBetween(a.balAsOf, today) > 45);
    if (old.length) add({ k: 'old', sev: 1, n: old.length, accts: old.map(a => a.id) });
    return out.sort((x, y) => y.sev - x.sev);
  }
  /** Same account, day and amount, brought in by two different files under different descriptions. */
  function duplicates(txs) {
    const g = new Map(),
      out = [];
    for (const t of txs)
      if (t.src && !t.nd) {
        const k = t.acct + '|' + t.d + '|' + t.amt;
        (g.get(k) || g.set(k, []).get(k)).push(t);
      }
    for (const l of g.values()) {
      if (l.length < 2) continue;
      const src = new Map();
      for (const t of l) (src.get(t.src) || src.set(t.src, []).get(t.src)).push(t);
      if (src.size < 2) continue;
      const [a, ...rest] = [...src.values()].sort((x, y) => y.length - x.length);
      for (const b of rest)
        b.forEach((t, i) => {
          const p = a[i];
          if (p && !(p.b != null && t.b != null && Math.abs(p.b - t.b) > 0.015)) out.push([p, t]);
        });
    }
    return out;
  }

  /* ---------- sprees: short bursts of spending far above your normal days ---------- */
  const FIXED = new Set(['Housing', 'EMI & Loans', 'Insurance', 'Tax', 'Education', 'Utilities', 'Fees']); // bills, not choices
  const median = a => {
    if (!a.length) return 0;
    const s = a.slice().sort((x, y) => x - y),
      m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  /** A spree day is at least 2.5 times your average day of non-bill spending in the 90 days before it (or around it, early on). Days up to 2 apart join up. */
  function sprees(txs, from, to) {
    const day = new Map(),
      list = txs.filter(t => t.amt < 0 && !NONSPEND.has(t.cat) && !FIXED.has(t.cat));
    if (list.length < 20) return [];
    let mn = '9999',
      mx = '0000';
    for (const t of list) {
      const e = day.get(t.d) || day.set(t.d, { v: 0, l: [] }).get(t.d);
      e.v -= t.amt;
      e.l.push(t);
      if (t.d < mn) mn = t.d;
      if (t.d > mx) mx = t.d;
    }
    const N = daysBetween(mn, mx) + 1,
      val = new Float64Array(N),
      sum = new Float64Array(N + 1),
      ds = [];
    for (let i = 0, d = mn; i < N; i++, d = addDays(d, 1)) {
      ds.push(d);
      val[i] = (day.get(d) || { v: 0 }).v;
      sum[i + 1] = sum[i] + val[i];
    }
    /* The average day in a window without its dearest 5%. The window slides one day at a time, so its values are kept sorted. */
    const win = [];
    let wa = 0,
      wb = 0;
    const spot = v => {
        let lo = 0,
          hi = win.length;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (win[m] < v) lo = m + 1;
          else hi = m;
        }
        return lo;
      },
      capped = (a, b) => {
        for (; wb < b; wb++) win.splice(spot(val[wb]), 0, val[wb]);
        for (; wa < a; wa++) win.splice(spot(val[wa]), 1);
        while (wb > b) win.splice(spot(val[--wb]), 1); // only when the early fixed window ends
        const k = Math.max(1, Math.floor(win.length * 0.95));
        let s = 0;
        for (let i = 0; i < k; i++) s += win[i];
        return s / k;
      };
    const out = [];
    let cur = null;
    const close = () => {
      if (cur) out.push(cur);
      cur = null;
    };
    for (let i = 0; i < N; i++) {
      if (ds[i] < from || ds[i] > to || !val[i]) continue;
      const a = i >= 30 ? Math.max(0, i - 90) : 0,
        b = i >= 30 ? i : Math.min(N, 60),
        u = capped(a, b);
      if (!u || val[i] < u * 2.5) continue;
      if (cur && i - cur.z > 2) close();
      if (!cur) cur = { a: i, z: i, u };
      cur.z = i;
    }
    close();
    return out
      .map(c => {
        const l = [];
        for (let i = c.a; i <= c.z; i++) l.push(...(day.get(ds[i]) || { l: [] }).l);
        const tot = sum[c.z + 1] - sum[c.a],
          n = c.z - c.a + 1,
          g = f => {
            const o = {};
            for (const t of l) {
              const k = f(t);
              o[k] = (o[k] || 0) - t.amt;
            }
            return Object.entries(o).sort((x, y) => y[1] - x[1]);
          };
        return {
          from: ds[c.a],
          to: ds[c.z],
          days: n,
          total: r2(tot),
          usual: r2(c.u * n),
          over: r2(tot - c.u * n),
          x: tot / (c.u * n),
          n: l.length,
          cats: g(t => t.cat),
          who: g(t => mkey(t.desc)),
          big: l.slice().sort((x, y) => x.amt - y.amt)[0]
        };
      })
      .sort((x, y) => y.over - x.over);
  }
  /** What each category normally costs in a month (median of up to 6 whole months before `month`), against this month so far. */
  function versusUsual(txs, month, mn, mx) {
    const keys = [];
    for (let i = 6; i >= 1; i--) {
      const k = addMonths(month, -i);
      if (k + '-01' >= addDays(mn, -4)) keys.push(k);
    }
    if (keys.length < 2) return null;
    const by = {};
    for (const t of txs) {
      if (NONSPEND.has(t.cat)) continue;
      const k = t.d.slice(0, 7);
      if (k !== month && !keys.includes(k)) continue;
      const e = by[t.cat] || (by[t.cat] = {});
      e[k] = (e[k] || 0) - t.amt;
    }
    const rows = Object.entries(by)
      .map(([c, e]) => ({
        c,
        now: r2(Math.max(0, e[month] || 0)),
        usual: r2(Math.max(0, median(keys.map(k => e[k] || 0)))),
        lo: Math.min(...keys.map(k => e[k] || 0)),
        hi: Math.max(...keys.map(k => e[k] || 0))
      }))
      .filter(x => x.now || x.usual);
    return {
      month,
      n: keys.length,
      partial: monthEnd(month) > mx,
      share: monthEnd(month) > mx ? +mx.slice(8) / +monthEnd(month).slice(8) : 1,
      rows: rows.sort((a, b) => b.now - b.usual - (a.now - a.usual))
    };
  }

  /* ---------- currencies ----------
     Every account keeps its own currency and its own amounts. Totals are shown in the home currency, using the rate that was
     valid on the day of the payment. rates: { USD: [{ d: '2026-11-01', r: 84.2 }] } means 1 USD = 84.2 home units from that day. */
  const CURS = [
    'INR',
    'USD',
    'EUR',
    'GBP',
    'AED',
    'SGD',
    'CAD',
    'AUD',
    'JPY',
    'CHF',
    'SAR',
    'QAR',
    'KWD',
    'OMR',
    'BHD',
    'HKD',
    'NZD',
    'THB',
    'MYR',
    'NPR',
    'LKR'
  ];
  function rateOn(rates, cur, home, d) {
    if (!cur || cur === home) return 1;
    const l = (rates || {})[cur];
    if (!l || !l.length) return null;
    let best = null,
      first = l[0];
    for (const x of l) {
      if (x.d < first.d) first = x;
      if (x.d <= d && (!best || x.d > best.d)) best = x;
    }
    return (best || first).r;
  }
  function setRate(rates, cur, d, r) {
    const l = (rates[cur] || []).filter(x => x.d !== d);
    l.push({ d, r });
    l.sort((a, b) => (a.d < b.d ? -1 : 1));
    rates[cur] = l;
    return rates;
  }
  /** Rates re-expressed for a new home currency. perOld: how much of the new home one unit of the old home is worth. */
  function rebaseRates(rates, oldHome, newHome, perOld, d) {
    const out = {},
      f = day => {
        const r = rateOn(rates, newHome, oldHome, day);
        return r ? 1 / r : perOld;
      };
    for (const c of Object.keys(rates || {})) if (c !== newHome) out[c] = rates[c].map(x => ({ d: x.d, r: x.r * f(x.d) }));
    const own = (rates || {})[newHome];
    out[oldHome] = own && own.length ? own.map(x => ({ d: x.d, r: 1 / x.r })) : [{ d, r: perOld }];
    return out;
  }

  /* ---------- search ----------
     Reads what people type: "swiggy over 500 nov", "meera hdfc 1,250", "last month refunds", "10-20 oct". */
  const MON = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  const MRE =
    '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  function parseQuery(q, today) {
    const o = { words: [], nums: [], say: [] };
    let s =
      ' ' +
      String(q || '')
        .toLowerCase()
        .replace(/[₹$€£]/g, '')
        .replace(/\s+/g, ' ') +
      ' ';
    const lit = [];
    s = s.replace(/"([^"]+)"/g, (m, x) => {
      lit.push(x.trim());
      return ' ';
    });
    const n = (x, u) => parseFloat(x.replace(/,/g, '')) * ({ k: 1e3, l: 1e5, lakh: 1e5, cr: 1e7 }[u] || 1),
      N = '(\\d[\\d,]*(?:\\.\\d+)?) ?(k|lakh|l|cr)?';
    const eat = (re, fn) => {
      s = s.replace(re, (...m) => {
        const r = fn(...m);
        return r === false ? m[0] : ' ';
      });
    };
    const set = (f, t, how) => {
      if (how === 'after') o.from = f;
      else if (how === 'before') o.to = addDays(f, -1);
      else {
        o.from = f;
        o.to = t;
      }
    };
    const yr = y => (y == null ? null : +String(y).replace("'", '') < 100 ? 2000 + +String(y).replace("'", '') : +y),
      ym = (mo, y) => {
        let yy = yr(y);
        if (yy == null) {
          yy = +today.slice(0, 4);
          if (`${yy}-${pad(mo)}` > today.slice(0, 7)) yy--;
        }
        return `${yy}-${pad(mo)}`;
      };
    const HOW = '(?: (after|since|from|before|until|till))?',
      how = h => (/after|since|from/.test(h || '') ? 'after' : /before|until|till/.test(h || '') ? 'before' : ''),
      mi = m => MON.indexOf(m.slice(0, 3)) + 1;
    const day = (mo, d, y) => {
      const k = ym(mo, y);
      return +d >= 1 && +d <= +monthEnd(k).slice(8) ? `${k}-${pad(d)}` : null;
    };
    eat(new RegExp(HOW + ' (\\d{4})-(\\d{2})-(\\d{2})(?= )'), (m, h, y, mo, d) => set(`${y}-${mo}-${d}`, `${y}-${mo}-${d}`, how(h)));
    eat(new RegExp(HOW + ' (\\d{1,2})[/.](\\d{1,2})[/.](\\d{2,4})(?= )'), (m, h, d, mo, y) => {
      const x = +mo <= 12 && day(+mo, d, y);
      if (!x) return false;
      set(x, x, how(h));
    });
    eat(new RegExp(' (\\d{1,2}) ?(?:-|to) ?(\\d{1,2}) ' + MRE + "(?: ('?\\d{2}|\\d{4}))?(?= )"), (m, a, b, mo, y) => {
      const x = day(mi(mo), a, y),
        z = day(mi(mo), b, y);
      if (!x || !z || o.from || o.to) return false;
      set(x, z);
    });
    eat(new RegExp(HOW + ' (\\d{1,2})(?:st|nd|rd|th)? ' + MRE + "(?: ('\\d{2}|\\d{4}))?(?= )"), (m, h, d, mo, y) => {
      const x = day(mi(mo), d, y);
      if (!x || o.from || o.to) return false;
      set(x, x, how(h));
    });
    eat(new RegExp(HOW + ' ' + MRE + " (\\d{1,2})(?:st|nd|rd|th)?(?:,? ('\\d{2}|\\d{4}))?(?= )"), (m, h, mo, d, y) => {
      const x = day(mi(mo), d, y);
      if (!x || o.from || o.to) return false;
      set(x, x, how(h));
    });
    eat(new RegExp(HOW + ' ' + MRE + "(?: ('\\d{2}|\\d{4}))?(?= )"), (m, h, mo, y) => {
      if (o.from || o.to) return false;
      const k = ym(mi(mo), y);
      set(k + '-01', monthEnd(k), how(h));
    });
    eat(/ (\d{4})-(\d{2})(?= )/, (m, y, mo) => {
      if (+mo < 1 || +mo > 12 || +y < 1990) return false;
      set(`${y}-${mo}-01`, monthEnd(`${y}-${mo}`));
    });
    eat(/ fy ?'?(\d{2}|\d{4})(?:[-–/]\d{2,4})?(?= )/, (m, y) => {
      const f = yr(y);
      set(`${f}-04-01`, `${f + 1}-03-31`);
    });
    eat(/ today(?= )/, () => set(today, today));
    eat(/ yesterday(?= )/, () => set(addDays(today, -1), addDays(today, -1)));
    eat(/ last (\d+) (day|week|month)s?(?= )/, (m, c, u) =>
      set(u === 'month' ? shiftMonths(today, -c) : addDays(today, -c * (u === 'week' ? 7 : 1)), today)
    );
    eat(/ (this|last) (week|month|year)(?= )/, (m, w, u) => {
      const L = w === 'last';
      if (u === 'month') {
        const k = addMonths(today.slice(0, 7), L ? -1 : 0);
        set(k + '-01', monthEnd(k));
      } else if (u === 'year') {
        const y = +today.slice(0, 4) - (L ? 1 : 0);
        set(`${y}-01-01`, `${y}-12-31`);
      } else {
        const wd = (dt(today).getDay() + 6) % 7,
          a = addDays(today, -wd - (L ? 7 : 0));
        set(a, addDays(a, 6));
      }
    });
    eat(new RegExp(' (?:between )?' + N + ' ?(?:-|to|and) ?' + N + '(?= )'), (m, a, u, b, w) => {
      const x = n(a, u || w),
        y = n(b, w);
      if (!(y >= x)) return false;
      o.min = x;
      o.max = y;
    });
    eat(new RegExp(' (>=|>|over|above|more than|at least|min) ?' + N + '(?= )'), (m, w, a, u) => {
      o.min = n(a, u);
      if (w === '>' || /over|above|more/.test(w)) o.minX = 1;
    });
    eat(new RegExp(' (<=|<|under|below|less than|at most|max|upto|up to) ?' + N + '(?= )'), (m, w, a, u) => {
      o.max = n(a, u);
      if (w === '<' || /under|below|less/.test(w)) o.maxX = 1;
    });
    eat(/ refunds?(?= )/, () => {
      o.refund = 1;
    });
    eat(/ (?:money out|spent|debits?|paid)(?= )/, () => {
      o.dir = 'out';
    });
    eat(/ (?:money in|received|credits?)(?= )/, () => {
      o.dir = 'in';
    });
    eat(/ (?:unsorted|uncategori[sz]ed|no category)(?= )/, () => {
      o.unsorted = 1;
    });
    for (const w of s.trim().split(' ')) {
      if (!w || w === 'on' || w === 'in' || w === 'the' || w === 'for' || w === 'by' || w === 'at') continue;
      const y = w.match(/^(20\d\d)$/);
      if (y && !o.from && !o.to) {
        set(`${w}-01-01`, `${w}-12-31`);
        continue;
      }
      if (/^\d[\d,]*(\.\d+)?$/.test(w)) o.nums.push(w.replace(/,/g, ''));
      else o.words.push(w.replace(/^[@#]/, ''));
    }
    o.words.push(...lit);
    o.any = !!(o.words.length || o.nums.length || o.min != null || o.max != null || o.from || o.to || o.refund || o.dir || o.unsorted);
    return o;
  }
  /** hay: lower-case text of the payment: description, category, account, bank, owner, note. amts: its amounts (own and home currency). */
  function matchQuery(o, t, hay, amts) {
    if (o.from && t.d < o.from) return false;
    if (o.to && t.d > o.to) return false;
    const a = amts.map(Math.abs);
    if (o.min != null && !a.some(x => (o.minX ? x > o.min : x >= o.min) && (o.max == null || (o.maxX ? x < o.max : x <= o.max))))
      return false;
    if (o.min == null && o.max != null && !a.some(x => (o.maxX ? x < o.max : x <= o.max))) return false;
    if (o.dir === 'out' && t.amt > 0) return false;
    if (o.dir === 'in' && t.amt < 0) return false;
    if (o.refund && !(t.amt > 0 && !NONSPEND.has(t.cat))) return false;
    if (o.unsorted && t.cat !== 'Other' && t.cat !== RECV) return false;
    for (const w of o.words) if (!hay.includes(w)) return false;
    for (const x of o.nums)
      if (
        !a.some(v => {
          const f = v.toFixed(2);
          return v === +x || f.split('.')[0] === x || (x.length >= 3 && f.startsWith(x));
        }) &&
        !hay.includes(x)
      )
        return false;
    return true;
  }

  /* ---------- investments: yearly return, what was sold, and what a tax year holds ----------
   * A holding may carry its history: fl = [{ d, k, a, u, s }]
   *   a  money, + into the holding, - out of it       u  units, + or -        s  the import it came from
   *   k  b bought, si switched in, r dividend reinvested, n bonus units, s sold, so switched out, x reversed, p dividend paid out, f charge */
  /** Yearly return of dated cash flows (money paid in is negative). null when there is no answer. */
  function xirr(cf) {
    const l = cf.filter(x => x.a).sort((x, y) => (x.d < y.d ? -1 : 1));
    if (l.length < 2 || !l.some(x => x.a < 0) || !l.some(x => x.a > 0)) return null;
    const t = l.map(x => daysBetween(l[0].d, x.d) / 365),
      f = r => l.reduce((n, x, i) => n + x.a / Math.pow(1 + r, t[i]), 0);
    const g = [-0.99, -0.9, -0.7, -0.5, -0.3, -0.15, 0, 0.15, 0.3, 0.6, 1, 2, 5, 20, 100],
      v = g.map(f);
    let b = null;
    for (let i = 1; i < g.length; i++)
      if (isFinite(v[i - 1]) && isFinite(v[i]) && v[i - 1] * v[i] <= 0 && (!b || Math.abs(g[i]) < Math.abs(b[1]))) b = [g[i - 1], g[i]];
    if (!b) return null;
    let [lo, hi] = b;
    const s = Math.sign(f(lo));
    for (let i = 0; i < 80; i++) {
      const m = (lo + hi) / 2;
      if (Math.sign(f(m)) === s) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  }
  const flSort = fl =>
    (fl || [])
      .map((x, i) => [x, i])
      .sort((a, b) => (a[0].d < b[0].d ? -1 : a[0].d > b[0].d ? 1 : a[1] - b[1]))
      .map(x => x[0]);
  /** Does the history explain what is held now? Units must add up for a fund, the money put in for anything else. */
  function flWhole(h) {
    const fl = h.fl || [];
    if (!fl.length) return false;
    if (h.units != null) return Math.abs(fl.reduce((n, x) => n + (x.u || 0), 0) - h.units) < 0.01;
    const put = fl.reduce((n, x) => n + (x.k === 'b' || x.k === 'si' ? x.a : 0), 0),
      net = fl.reduce((n, x) => n + x.a, 0),
      tol = Math.max(1, Math.abs(h.invested || 0) * 0.01);
    return Math.abs(put - h.invested) <= tol || Math.abs(net - h.invested) <= tol;
  }
  /** The cash flows of a holding, ending with what it is worth. Reinvested dividends never left the fund, so they are not cash. */
  function cashOf(h, today) {
    const cf = flSort(h.fl)
      .filter(x => x.k !== 'r' && x.k !== 'n' && x.a)
      .map(x => ({ d: x.d, a: -x.a }));
    let on = h.asof || today;
    const last = cf.length ? cf[cf.length - 1].d : on;
    if (on < last) on = last;
    if (h.value > 0) cf.push({ d: on, a: h.value });
    return cf;
  }
  /** Yearly return. Under a year it says nothing: a good month is not a yearly rate. */
  function yearly(list, today) {
    const cf = list.flatMap(h => cashOf(h, today));
    if (cf.length < 2) return null;
    const ds = cf.map(x => x.d).sort();
    const days = daysBetween(ds[0], ds[ds.length - 1]);
    return { from: ds[0], days, rate: days >= 365 ? xirr(cf) : null };
  }
  /** First in, first out, the way fund units are matched for tax. A sale of units with no recorded purchase has cost null. */
  function lots(h) {
    let open = [];
    const sold = [];
    for (const x of flSort(h.fl)) {
      const u = x.u || 0;
      if (!u) continue;
      if (u > 0) {
        open.push({ d: x.d, u, a: x.k === 'n' ? 0 : Math.max(0, x.a || 0) });
        continue;
      }
      let left = -u;
      if (x.k === 'x') {
        const i = open.map(l => Math.abs(l.u - left) < 0.0015).lastIndexOf(true);
        if (i >= 0) {
          open.splice(i, 1);
          continue;
        }
      }
      const got = Math.max(0, -(x.a || 0));
      while (left > 0.0005 && open.length) {
        const l = open[0],
          n = Math.min(l.u, left),
          c = (l.a * n) / l.u;
        sold.push({ buy: l.d, sell: x.d, u: n, cost: c, got: (got * n) / -u });
        l.a -= c;
        l.u -= n;
        left -= n;
        if (l.u < 0.0005) open.shift();
      }
      if (left > 0.0005) sold.push({ buy: null, sell: x.d, u: left, cost: null, got: (got * left) / -u });
    }
    return { open, sold: sold.map(x => ({ ...x, cost: x.cost == null ? null : r2(x.cost), got: r2(x.got) })) };
  }
  const F_OTHER =
    /gold|silver|nasdaq|s ?& ?p|global|international|overseas|\bus\b|world|fund of funds?|\bfofs?\b|balanced advantage|dynamic asset|multi ?asset|conservative|equity savings/i;
  const F_DEBT =
    /liquid|overnight|money market|\bdebt\b|gilt|\bbonds?\b|duration|credit risk|psu|g-?sec|\bsdl\b|target maturity|income fund|savings fund|floating|floater|treasury|fixed maturity|\bfmp\b/i;
  const F_EQ =
    /equity|elss|tax ?saver|flexi|multi ?cap|large|mid ?cap|small ?cap|blue ?chip|focus|value|contra|nifty|sensex|\bindex\b|dividend yield|infrastructure|pharma|technology|momentum|consumption|financial services|arbitrage|opportunit/i;
  /** A guess from the name, which the user can change (h.fk). '' means: ask. */
  const fundKind = h => h.fk || (F_OTHER.test(h.name) ? '' : F_DEBT.test(h.name) ? 'debt' : F_EQ.test(h.name) ? 'equity' : '');
  const isElss = h => /elss|tax ?saver|tax ?saving|long term equity/i.test(h.name);
  /** eqL held over 12 months, eqS 12 months or less, slab debt units bought since April 2023, ask anything the name does not settle. */
  function termOf(kind, buy, sell) {
    if (!buy) return 'ask';
    if (kind === 'equity') return sell > shiftMonths(buy, 12) ? 'eqL' : 'eqS';
    return kind === 'debt' && buy >= '2023-04-01' ? 'slab' : 'ask';
  }
  const DED = [
    ['ppf', 'PPF', /\bppf\b|public provident/i],
    ['ssy', 'Sukanya Samriddhi', /sukanya|\bssy\b/i],
    ['elss', 'Tax saving funds (ELSS)', null],
    ['life', 'Life insurance', /\blic\b|life insurance|hdfc life|sbi life|max life|tata aia|\blife\b.*(premium|insur)/i],
    ['fees', 'School and college fees', /school|college|tuition|university/i],
    ['nps', 'NPS', /\bnps\b|national pension|protean|npscra/i],
    ['health', 'Health insurance', /star health|health insurance|mediclaim|niva bupa|care health|\bhealth\b.*(premium|insur)/i]
  ];
  const CAP = ['ppf', 'ssy', 'elss', 'life', 'fees'];
  /**
   * What one person's records hold for a tax year (1 April to 31 March). It lists, it does not work out the tax.
   * tx and hold are in the home currency, and already limited to one person.
   */
  function taxYear(tx, hold, accts, fy, today) {
    const from = `${fy}-04-01`,
      to = `${fy + 1}-03-31`,
      ppfIds = new Set(accts.filter(a => a.sub === 'PPF').map(a => a.id)),
      T = tx.filter(t => t.d >= from && t.d <= to),
      sum = l => r2(l.reduce((n, t) => n + Math.abs(t.amt), 0));
    const isInt = t => /\bint\b|int\.|interest|int ?pd/i.test(t.desc),
      inc = { sal: [], fd: [], int: [], div: [], ppfint: [], oth: [] };
    for (const t of T) {
      if (t.cat !== 'Income' || t.amt <= 0) continue;
      inc[
        ppfIds.has(t.acct)
          ? 'ppfint'
          : /salary|payroll|\bsal cr\b|pension|stipend|bonus/i.test(t.desc)
            ? 'sal'
            : /dividend|\bdiv\b|idcw/i.test(t.desc)
              ? 'div'
              : isInt(t)
                ? /\b(fd|rd)\b|fixed|term dep|deposit/i.test(t.desc)
                  ? 'fd'
                  : 'int'
                : 'oth'
      ].push(t);
    }
    const L = {
      sal: 'Salary and pension',
      fd: 'Interest on deposits',
      int: 'Interest on savings and other',
      div: 'Dividends',
      oth: 'Other income',
      ppfint: 'PPF interest, tax free'
    };
    const cur = fyStart(+today.slice(0, 4), +today.slice(5, 7)) === fy,
      TY = { ppf: 'PPF', ssy: 'Sukanya Samriddhi', nps: 'NPS' };
    const ded = DED.map(([k, l, re]) => {
      let rows =
        k === 'elss'
          ? hold
              .filter(h => h.fl && isElss(h))
              .flatMap(h =>
                h.fl
                  .filter(x => (x.k === 'b' || x.k === 'si' || x.k === 'r') && x.a > 0 && x.d >= from && x.d <= to)
                  .map(x => ({ d: x.d, desc: h.name, amt: -x.a }))
              )
          : T.filter(
              t =>
                t.amt < 0 &&
                !ppfIds.has(t.acct) &&
                re.test(t.desc) &&
                (k !== 'fees' || t.cat === 'Education') &&
                !(k === 'life' && /health/i.test(t.desc))
            );
      if (k === 'ppf') {
        const own = T.filter(t => ppfIds.has(t.acct) && t.amt > 0 && !isInt(t));
        if (sum(own) > sum(rows)) rows = own;
      }
      let v = sum(rows),
        typed = false;
      if (cur && TY[k]) {
        const y = r2(hold.filter(h => h.type === TY[k] && h.fy).reduce((n, h) => n + h.fy, 0));
        if (y > v) {
          v = y;
          typed = true;
          rows = [];
        }
      }
      return { k, l, v, rows, typed };
    }).filter(x => x.v);
    const gains = hold
      .filter(h => h.fl && h.type === 'Mutual Funds')
      .flatMap(h =>
        lots(h)
          .sold.filter(x => x.sell >= from && x.sell <= to)
          .map(x => ({
            ...x,
            id: h.id,
            name: h.name,
            m: h.m,
            term: termOf(fundKind(h), x.buy, x.sell),
            gain: x.cost == null ? null : r2(x.got - x.cost),
            old: fundKind(h) === 'equity' && !!x.buy && x.buy < '2018-02-01'
          }))
      )
      .sort((a, b) => (a.sell < b.sell ? -1 : a.sell > b.sell ? 1 : 0));
    const g = { eqL: 0, eqS: 0, slab: 0, ask: 0 };
    for (const x of gains) if (x.gain != null) g[x.term] = r2(g[x.term] + x.gain);
    const paid = T.filter(
      t => t.amt < 0 && t.cat === 'Tax' && /income ?tax|advance tax|\btds\b|cbdt|itns|self.?assess|challan/i.test(t.desc)
    );
    return {
      fy,
      from,
      to,
      inc: Object.keys(L)
        .filter(k => inc[k].length)
        .map(k => ({ k, l: L[k], v: sum(inc[k]), rows: inc[k] })),
      ded,
      cap: r2(ded.filter(x => CAP.includes(x.k)).reduce((n, x) => n + x.v, 0)),
      capKeys: CAP,
      gains,
      g,
      noCost: gains.filter(x => x.cost == null).length,
      paid: { v: sum(paid), rows: paid }
    };
  }
  /** Joins the history of a newer statement to what is already known: the days it covers are replaced, the rest stays. */
  const mergeFl = (old, neu, from, to) => flSort([...(old || []).filter(x => x.d < from || x.d > to), ...neu]);

  const api = {
    xirr,
    flWhole,
    cashOf,
    yearly,
    lots,
    fundKind,
    isElss,
    termOf,
    taxYear,
    mergeFl,
    sprees,
    behind,
    versusUsual,
    median,
    FIXED,
    CURS,
    rateOn,
    setRate,
    rebaseRates,
    parseQuery,
    matchQuery,
    RECV,
    NONSPEND,
    SHOPS,
    CARDPAY,
    autoCat,
    categorize,
    ruleKey,
    mkey,
    moveRules,
    NOTPAY,
    regularPayers,
    flows,
    period,
    fullMonths,
    fyStart,
    fyLabel,
    checkRunning,
    planImport,
    guessAccount,
    balanceSeries,
    breaks,
    coverage,
    readMeta,
    health,
    duplicates,
    addDays,
    daysBetween,
    addMonths,
    monthEnd,
    monthKeys,
    shiftMonths,
    iso,
    dt
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PFCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
