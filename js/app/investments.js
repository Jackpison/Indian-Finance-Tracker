/* The Investments page and its dialogs. */
'use strict';

/* ---------- investments ---------- */
/** A holding with a full history gets a yearly return; a deposit shows its own rate. */
const yrOf = h => {
  if (h.fl && !h.bad && E.flWhole(h)) {
    const y = E.yearly([h], today());
    return y && y.rate != null ? { r: y.rate, t: `since ${fd(y.from)}` } : { r: null, t: y ? 'less than a year' : '' };
  }
  return h.rate && h.type === 'FD / RD' ? { r: h.rate / 100, t: 'fixed' } : null;
};
const pct1 = v => (v >= 0 ? '' : '−') + Math.abs(v * 100).toFixed(1) + '%';
function inv() {
  const hs = HH()
    .filter(inMember)
    .filter(h => h.value || !h.key);
  if (!hs.length)
    return empty(
      'No investments tracked yet',
      'Import a broker or mutual fund holdings file, a bank statement that lists deposits, or an NPS statement. PPF, Sukanya, LIC and others can be added by hand.',
      '<button class="btn" data-act="addhold">Add by hand</button>'
    );
  const W = hs.reduce((a, h) => a + h.value, 0),
    I = hs.reduce((a, h) => a + h.invested, 0),
    G = W - I,
    t0 = today();
  const known = hs.filter(h => h.fl && h.type !== 'FD / RD' && !h.bad && E.flWhole(h)),
    ys = known.length ? E.yearly(known, t0) : null;
  const byT = HT.map(([n, c]) => {
    const l = hs.filter(h => h.type === n);
    return [n, l.reduce((a, h) => a + h.value, 0), c, l.reduce((a, h) => a + h.invested, 0)];
  })
    .filter(x => x[1] > 0)
    .sort((a, b) => b[1] - a[1]);
  const byM = S.members.map(m => [m.name, hs.filter(h => h.m === m.id).reduce((a, h) => a + h.value, 0), m.color]).filter(x => x[1] > 0),
    risk = byT.filter(x => ['Stocks', 'Mutual Funds'].includes(x[0])).reduce((a, x) => a + x[1], 0),
    lock = byT.filter(x => ['PPF', 'EPF', 'NPS', 'Sukanya Samriddhi', 'LIC / Insurance'].includes(x[0])).reduce((a, x) => a + x[1], 0);
  const d0 = new Date(),
    fy = fyStart(d0.getFullYear(), d0.getMonth() + 1),
    lim = hs.filter(h => LIMITS[h.type] && h.fy != null),
    up = hs
      .filter(h => h.maturity && h.maturity >= t0)
      .sort((a, b) => (a.maturity < b.maturity ? -1 : 1))
      .slice(0, 6);
  const x100 = v => (I ? ((v / I) * 100).toFixed(1) + '%' : '—');
  setTimeout(() => {
    const d = $('[data-donut]');
    if (d) {
      d._d = { items: byT, total: W || 1, center: ['Investments', compact(W)] };
      donut(d, byT, W || 1, d._d.center);
    }
  });
  return `<div class="grid">${statCard('Worth now', tick(W), plur(hs.length, 'holding'), 'cIncome')}${statCard('You put in', tick(I), `across ${plur(byT.length, 'type')}`, 'hPPF', '#E8B72E')}${statCard('Gain', sgn(G), `<span class="chip ${G >= 0 ? 'good' : 'bad'}">${x100(G)}</span> <span>${ys && ys.rate != null ? `in all · <b class="${ys.rate >= 0 ? 'in' : 'out'}">${pct1(ys.rate)} a year</b> on the ${known.length === hs.length ? 'whole' : plur(known.length, 'one') + ' with a history'}` : 'total, not per year'}</span>`, 'cInvest', G >= 0 ? 'var(--in)' : 'var(--out)', G >= 0 ? 'in' : 'out')}${statCard('Can move with the market', W ? pc(risk, W) + '%' : '—', `<span>${pc(lock, W)}% is locked in until a set date</span>`, 'hStocks', '#9B6BFF')}
   <div class="s7 col"><section class="card"><div class="ch"><div><h2 class="h">What it is made of</h2><div class="cs">Share of the total and gain on each type</div></div></div><div class="split"><div class="donut" data-donut></div><div class="rows">${byT.map(([n, v, c, i]) => `<div class="lrow" data-seg="${esc(n)}">${holdTile(n, 'xs')}<span class="nm">${esc(n)}</span><span class="num">${compact(v)}</span><span class="pc">${pc(v, W)}%</span><span class="pc ${v - i >= 0 ? 'in' : 'out'}">${i && Math.abs(v - i) > 1 ? sgn(((v - i) / i) * 100, z => z.toFixed(0) + '%') : '—'}</span></div>`).join('')}</div></div></section>
   ${
     lim.length
       ? `<section class="card"><div class="ch"><div><h2 class="h">Deposits this financial year</h2><div class="cs">${fyLabel(fy)}, against the yearly limit that earns a tax benefit</div></div></div><div class="lims">${lim
           .map(h => {
             const l = LIMITS[h.type],
               p = Math.min(100, pc(h.fy, l));
             return `<div><b>${esc(h.type === 'Sukanya Samriddhi' ? 'Sukanya' : h.type)}</b> ${ownTag(h.m)}<div class="prog" style="--c:${p >= 100 ? 'var(--in)' : 'var(--accent)'}"><i style="width:${p}%"></i></div><small>${money(h.fy)} of ${money(l)}${p < 100 ? ` · ${compact(l - h.fy)} left` : ' · full'}</small></div>`;
           })
           .join('')}</div></section>`
       : ''
   }</div>
   <section class="card s5">${byM.length > 1 ? `<div class="ch"><div><h2 class="h">By person</h2></div></div><div class="rows">${byM.map(([n, v, c]) => `<div class="crow one fix"><span class="dot" style="--c:${c}"></span><span class="nm">${esc(n)}</span><span class="cbar" style="--c:${c}"><i style="width:${pc(v, W)}%"></i></span><span class="num">${compact(v)}</span></div>`).join('')}</div>` : ''}
     <div class="ch${byM.length > 1 ? ' nxt' : ''}"><div><h2 class="h">Next to mature</h2></div></div><div class="rows">${
       up
         .map(h => {
           const n = daysBetween(t0, h.maturity);
           return `<button class="lr lb" data-act="edithold" data-id="${h.id}">${holdTile(h.type)}<span class="lm"><b class="ln">${esc(h.name)}</b><span class="lsub">${ownTag(h.m)} <span class="nw2">${fd(h.maturity)},</span> <span class="nw2">${n < 90 ? `in ${n} days` : n < 730 ? `in ${Math.round(n / 30)} months` : `in ${(n / 365).toFixed(1).replace('.0', '')} years`}</span></span></span><span class="num">${money(h.value)}</span></button>`;
         })
         .join('') || '<p class="muted">Nothing with a maturity date.</p>'
     }</div></section>
   <section class="card s12"><div class="ch"><div><h2 class="h">Holdings</h2><div class="cs">Largest first. Per year counts when each payment was made. It needs a fund statement, or the payments typed in.</div></div><button class="btn sm" data-act="addhold">+ Add investment</button></div><div class="scroll"><table class="tbl"><thead><tr><th>Name</th><th class="wide">Type</th><th class="wide">Owner</th><th class="r wide">You put in</th><th class="r">Worth now</th><th class="r wide">Gain</th><th class="r">Per year</th><th class="wide"></th></tr></thead><tbody>
   ${hs
     .slice()
     .sort((a, b) => b.value - a.value)
     .map(h => {
       const g = h.value - h.invested,
         y = yrOf(h);
       return `<tr><td><button class="nmb" data-act="holdinfo" data-id="${h.id}">${holdTile(h.type, 'xs')}${esc(h.name)}</button><small class="thin">${esc(h.type)} · ${esc(memOf(h.m).name)}</small></td><td class="wide"><span class="tg" style="--c:${HC[h.type] || '#999'}">${esc(h.type)}</span></td><td class="wide">${ownTag(h.m)}</td><td class="r num wide">${money2(h.invested)}</td><td class="r num">${money2(h.value)}${h.cu ? `<small>${money2(h.nat, h.cu)}</small>` : ''}${Math.abs(g) < 0.5 ? '' : `<small class="thin ${g >= 0 ? 'in' : 'out'}">${sgn(h.invested ? (g / h.invested) * 100 : 0, z => z.toFixed(1) + '%')}</small>`}</td><td class="r num wide ${Math.abs(g) < 0.5 ? 'faint' : g >= 0 ? 'in' : 'out'}">${Math.abs(g) < 0.5 ? '—' : sgn(h.invested ? (g / h.invested) * 100 : 0, z => z.toFixed(1) + '%')}</td><td class="r num ${!y || y.r == null ? 'faint' : y.r >= 0 ? 'in' : 'out'}">${y && y.r != null ? pct1(y.r) : '—'}${y && y.t ? `<small>${y.t}</small>` : ''}</td><td class="r wide"><button class="btn sm" data-act="edithold" data-id="${h.id}">Edit</button></td></tr>`;
     })
     .join('')}</tbody></table></div></section></div>`;
}

/* What went into and out of one investment. Rows from a statement are fixed; rows typed here can be removed. */
const FLK = {
  b: 'Bought',
  si: 'Switched in',
  r: 'Dividend put back in',
  n: 'Bonus units',
  s: 'Sold',
  so: 'Switched out',
  x: 'Reversed',
  p: 'Dividend paid out'
};
function holdInfo(id) {
  const h = S.hold.find(x => x.id === id);
  if (!h) return closeModal();
  const c = h.cur || S.cur,
    y = yrOf(h),
    duty = (h.fl || []).reduce((n, x) => n + (x.k === 'f' ? x.a : 0), 0),
    fl = (h.fl || [])
      .map((x, i) => ({ x, i }))
      .filter(({ x }) => x.k !== 'f')
      .sort((a, b) => (a.x.d < b.x.d ? 1 : -1)),
    whole = E.flWhole(h),
    net = (h.fl || []).reduce((n, x) => n + x.a, 0),
    kv = (l, v) => `<div><small>${l}</small><b class="num">${v}</b></div>`;
  modal(
    `<h2>${esc(h.name)}</h2><p class="sub">${esc(h.type)} · ${esc(memOf(h.m).name)}${h.asof ? ` · value of ${fd(h.asof)}` : ''}</p>
  <div class="kvs">${kv('Worth now', money2(h.value, c))}${kv('You put in', money2(h.invested, c))}${kv('Per year', y && y.r != null ? pct1(y.r) : '—')}${h.units != null ? kv('Units', h.units.toFixed(3)) + (h.nav ? kv('Price of a unit', money2(h.nav, c)) : '') : ''}</div>
  ${factL([!fl.length ? ['info', h.type === 'FD / RD' ? 'A deposit has a fixed rate, so it needs no history.' : 'Add the payments you made, or import a fund statement, and the yearly return is worked out.'] : h.bad ? ['warn', 'The units in the statement did not add up, so there is no yearly return.'] : !whole ? ['warn', h.units != null ? 'Some units were bought before the first row here. Import a statement from the first purchase.' : `The rows add up to ${money(net, 0, c)}, but you put in ${money(h.invested, 0, c)}. Add the missing ones for a yearly return.`] : y && y.r != null ? ['ok', 'The history is complete, so the yearly return is exact'] : ['info', 'The history is complete. The yearly return shows after one year.']])}
  <div class="frm three"><div class="fld"><label for="fld">Date</label><input id="fld" type="date" max="${today()}" value="${today()}"></div><div class="fld"><label for="fla">Amount</label><input id="fla" type="number" min="0" step="any" inputmode="decimal"></div><div class="fld"><label for="flk">Kind</label>${sel(
    'flk',
    [
      ['b', 'Put in'],
      ['s', 'Took out']
    ],
    'b'
  )}</div></div><div class="acts tight"><button class="btn sm" data-act="fladd" data-id="${h.id}">Add this payment</button></div>
  ${
    fl.length
      ? `<div class="scroll prev"><table class="tbl"><thead><tr><th>Date</th><th>What</th><th class="r">Amount</th>${h.units != null ? '<th class="r">Units</th>' : ''}<th></th></tr></thead><tbody>${fl
          .slice(0, 300)
          .map(
            ({ x, i }) =>
              `<tr><td class="num">${fd(x.d)}</td><td>${x.s || (x.k !== 'b' && x.k !== 's') ? FLK[x.k] || '' : x.k === 'b' ? 'Put in' : 'Took out'}</td><td class="r num ${x.a < 0 ? 'in' : ''}">${x.a ? money2(Math.abs(x.a), c) : '—'}</td>${h.units != null ? `<td class="r num">${x.u ? x.u.toFixed(3) : ''}</td>` : ''}<td class="r">${x.s ? '' : `<button class="btn icon sm" data-act="fldel" data-id="${h.id}" data-n="${i}" aria-label="Remove the payment of ${fd(x.d)}">${svg(ICON.x, 14)}</button>`}</td></tr>`
          )
          .join(
            ''
          )}</tbody></table></div>${fl.length > 300 || duty ? `<p class="faint">${[fl.length > 300 ? `The newest 300 of ${fl.length} rows.` : '', duty ? `Stamp duty of ${money2(duty, c)} is counted too.` : ''].filter(Boolean).join(' ')}</p>` : ''}`
      : ''
  }
  <div class="acts"><button class="btn" data-act="edithold" data-id="${h.id}">Edit</button><span class="grow"></span><button class="btn primary" data-act="close">Done</button></div>`,
    'wide'
  );
}
function holdForm(h) {
  h = h || { type: 'Stocks', m: S.member !== 'all' ? S.member : S.members[0].id, name: '', invested: '', value: '' };
  modal(`<h2>${h.id ? 'Edit' : 'Add'} investment</h2><p class="sub">Stocks, mutual funds, PPF, NPS, Sukanya, LIC, EPF, deposits, gold and anything else.</p><div class="frm">
  <div class="fld full"><label for="hname">Name</label><input id="hname" value="${esc(h.name)}" placeholder="e.g. PPF · SBI"></div>
  <div class="fld"><label for="htype">Type</label>${sel(
    'htype',
    HT.map(x => x[0]),
    h.type,
    'data-change="htype"'
  )}</div><div class="fld"><label for="hm">Owner</label>${sel('hm', memberOpts(), h.m)}</div>
  <div class="fld"><label for="hinv">You put in</label><input id="hinv" type="number" min="0" step="any" inputmode="decimal" value="${h.invested}"></div><div class="fld"><label for="hval">Worth now</label><input id="hval" type="number" min="0" step="any" inputmode="decimal" value="${h.value}"></div>
  <div class="fld"><label for="hcur">Currency</label>${sel('hcur', curOpts(), h.cur || S.cur)}</div><div class="fld"><label for="hmat">Maturity date</label><input id="hmat" type="date" value="${h.maturity || ''}"></div>
  <div class="fld"><label for="hfy">Deposited this financial year</label><input id="hfy" type="number" min="0" step="any" value="${h.fy ?? ''}" placeholder="PPF, NPS, Sukanya"></div>${
    h.type === 'Mutual Funds'
      ? `<div class="fld"><label for="hfk">Kind of fund, for tax</label>${sel(
          'hfk',
          [
            ['', 'Not sure'],
            ['equity', 'Equity, 65% or more in Indian shares'],
            ['debt', 'Debt']
          ],
          E.fundKind(h)
        )}</div>`
      : ''
  }</div>
  <div class="acts">${h.id ? `<button class="btn danger" data-act="holddel" data-id="${h.id}">Delete</button>` : ''}<span class="grow"></span><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="holdsave" data-id="${h.id || ''}">Save</button></div>`);
}
