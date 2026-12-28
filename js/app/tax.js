/* Analytics, Tax: what the records hold for one financial year. */
'use strict';

/* ===== Tax: what the records hold for one financial year ===== */
const TERM = {
  eqL: ['Equity, held over 12 months', 'long term'],
  eqS: ['Equity, 12 months or less', 'short term'],
  slab: ['Debt bought since April 2023', 'taxed like income'],
  ask: ['Other funds', 'depends on the fund and the dates']
};
const taxNow = () => {
  const t = today();
  return fyStart(+t.slice(0, 4), +t.slice(5, 7));
};
function taxYears() {
  const b = bounds(),
    d = [b && b.mn, ...S.hold.filter(h => h.fl && h.fl.length).map(h => h.fl[0].d)].filter(Boolean).sort()[0],
    now = taxNow();
  if (!d) return [now];
  const f = fyStart(+d.slice(0, 4), +d.slice(5, 7));
  return Array.from({ length: Math.max(1, now - f + 1) }, (_, i) => now - i);
}
const taxOf = m =>
  E.taxYear(
    HTX().filter(t => t.m === m.id),
    HH().filter(h => h.m === m.id),
    S.accts,
    S.taxFy ?? taxNow(),
    today()
  );
const taxPeople = () =>
  S.members
    .filter(m => S.member === 'all' || m.id === S.member)
    .map(m => ({ m, t: taxOf(m) }))
    .filter(({ t }) => t.inc.length || t.ded.length || t.gains.length || t.paid.v);
function anaTax() {
  const ys = taxYears(),
    fy = ys.includes(S.taxFy) ? S.taxFy : (S.taxFy = ys[0]),
    P = taxPeople(),
    sumK = f => P.reduce((n, p) => n + f(p.t), 0),
    inc = sumK(t => t.inc.filter(x => x.k !== 'ppfint').reduce((n, x) => n + x.v, 0)),
    g = sumK(t => t.g.eqL + t.g.eqS + t.g.slab + t.g.ask),
    many = P.length > 1;
  const head = `<section class="card s12 taxh"><div><h2 class="h">${fyLabel(fy)}</h2><div class="cs">1 April ${fy} to 31 March ${fy + 1}. A list of what your records hold, to check against Form 26AS and AIS. It does not work out your tax.</div></div><div class="taxc">${sel(
    'taxfy',
    ys.map(y => [String(y), fyLabel(y)]),
    String(fy),
    'data-change="taxfy" aria-label="Financial year"'
  )}<button class="btn" data-act="taxcsv" ${P.length ? '' : 'disabled'}>Save as CSV</button></div></section>`;
  if (!P.length)
    return (
      `<div class="grid">${head}</div>` +
      empty('Nothing on record for this year', 'Import the statements of this year, or pick another one.')
    );
  const rowsOf = (l, sg) =>
    `<div class="taxr">${l
      .slice()
      .sort((a, b) => (a.d < b.d ? 1 : -1))
      .slice(0, 100)
      .map(
        t =>
          `<div><span class="num">${fd(t.d)}</span><span class="ell">${esc(t.desc)}</span><span class="num">${money2(Math.abs(t.amt))}</span></div>`
      )
      .join('')}${l.length > 100 ? `<p class="faint">and ${l.length - 100} more, all in the CSV</p>` : ''}</div>`;
  const line = (l, v, rows, note = '') =>
      `<details class="taxl"${rows.length ? '' : ' data-none'}><summary><span>${l}${note ? `<small>${note}</small>` : ''}</span><b class="num">${money(v)}</b></summary>${rows.length ? rowsOf(rows) : ''}</details>`,
    who = m => (many ? `<h3 class="fgl who">${ownTag(m.id)}</h3>` : '');
  const cap = t => {
    const p = Math.min(100, pc(t.cap, 150000));
    return `<div class="prog" style="--c:${p >= 100 ? 'var(--in)' : 'var(--accent)'}"><i style="width:${p}%"></i></div><p class="snote">${money(t.cap)} of the ${money(150000)} yearly limit${t.cap > 150000 ? ', so the part above it does not count' : p < 100 ? `, ${money(150000 - t.cap)} left` : ''}</p>`;
  };
  const G = P.flatMap(p => p.t.gains);
  return `<div class="grid">${head}${statCard('Income on record', money(inc), 'before tax taken at source', 'cIncome', 'var(--in)')}${statCard('Could be deducted', money(sumK(t => Math.min(t.cap, 150000) + t.ded.filter(x => !t.capKeys.includes(x.k)).reduce((n, x) => n + x.v, 0))), 'old tax regime only', 'hPPF', '#9B6BFF')}${statCard('Gain on funds sold', G.length ? sgn(g) : money(0), G.length ? plur(new Set(G.map(x => x.id + x.sell)).size, 'sale') + (sumK(t => t.noCost) ? ', some without a known cost' : '') : 'no sales on record', 'cInvest', 'var(--accent)', !G.length ? '' : g >= 0 ? 'in' : 'out')}${statCard('Income tax paid', money(sumK(t => t.paid.v)), 'from your bank, without TDS', 'cTax', '#E8B72E')}
   <section class="card s6"><div class="ch"><div><h2 class="h">Income</h2><div class="cs">Banks take tax off some interest first, so the real figure can be higher</div></div></div>${P.map(({ m, t }) => (t.inc.length ? who(m) + t.inc.map(x => line(x.l, x.v, x.rows)).join('') : '')).join('') || '<p class="muted">No income found in this year.</p>'}</section>
   <section class="card s6"><div class="ch"><div><h2 class="h">Deductions</h2><div class="cs">Only for the old tax regime. ${fy >= 2026 ? 'Section 123 of the new Act, which was 80C' : 'Section 80C'}</div></div></div>${
     P.map(({ m, t }) => {
       if (!t.ded.length) return '';
       const c = t.ded.filter(x => t.capKeys.includes(x.k)),
         o = t.ded.filter(x => !t.capKeys.includes(x.k)),
         L = x => line(x.l, x.v, x.rows, x.typed ? 'as typed on the investment' : '');
       return (
         who(m) +
         (c.length ? c.map(L).join('') + cap(t) : '') +
         (o.length ? `<h3 class="fgl">With their own limits</h3>` + o.map(L).join('') : '')
       );
     }).join('') || '<p class="muted">Nothing found. PPF, Sukanya, insurance, tax saving funds, school fees and NPS show up here.</p>'
   }<p class="snote">EPF and the principal of a home loan also count, but a bank statement does not show them.</p></section>
   <section class="card s12"><div class="ch"><div><h2 class="h">Fund units sold</h2><div class="cs">Oldest units first, as the tax rules want it</div></div></div>${
     G.length
       ? `${P.map(({ m, t }) =>
           t.gains.length
             ? `${who(m)}<div class="taxg">${Object.keys(TERM)
                 .filter(k => t.gains.some(x => x.term === k))
                 .map(
                   k =>
                     `<div><small>${TERM[k][0]}</small><b class="num ${t.g[k] >= 0 ? 'in' : 'out'}">${sgn(t.g[k])}</b><small>${k === 'eqL' && fy >= 2024 ? `${TERM[k][1]}, the first ${money(125000)} a year is tax free, shares included` : TERM[k][1]}</small></div>`
                 )
                 .join('')}</div>`
             : ''
         ).join('')}
     <div class="scroll"><table class="tbl"><thead><tr><th>Fund</th><th class="wide">Bought</th><th class="wide">Sold</th><th class="r wide">Units</th><th class="r wide">Cost</th><th class="r">Got</th><th class="r">Gain</th></tr></thead><tbody>${G.slice(
       0,
       200
     )
       .map(
         x =>
           `<tr><td><b>${esc(x.name)}</b><small>${many ? esc(memOf(x.m).name) + ' · ' : ''}${TERM[x.term][0]}</small><small class="thin">${x.buy ? fd(x.buy) : 'not known'} to ${fd(x.sell)}${x.cost == null ? '' : ` · cost ${money2(x.cost)}`}</small></td><td class="num wide">${x.buy ? fd(x.buy) : 'not known'}</td><td class="num wide">${fd(x.sell)}</td><td class="r num wide">${x.u.toFixed(3)}</td><td class="r num wide">${x.cost == null ? '—' : money2(x.cost)}</td><td class="r num">${money2(x.got)}</td><td class="r num ${x.gain == null ? 'faint' : x.gain >= 0 ? 'in' : 'out'}">${x.gain == null ? '—' : sgn(x.gain, money2)}</td></tr>`
       )
       .join(
         ''
       )}</tbody></table></div>${G.length > 200 ? `<p class="faint">The first 200 of ${G.length} rows. The CSV has them all.</p>` : ''}
     ${factL([sumK(t => t.noCost) && ['warn', 'Some units were bought before your fund statement starts, so their cost is not known. Import a statement from the first purchase.'], G.some(x => x.old) && ['info', 'Units bought before February 2018 can use their price of 31 January 2018 as the cost. That is not done here, so the real gain can be lower.'], G.some(x => x.term === 'ask') && ['info', 'For other funds, set the kind of fund with Edit on the Investments page if you know it.']])}`
       : '<p class="muted">No fund sales in this year. They come from a detailed CAMS or KFintech statement. Sales of shares are not covered.</p>'
   }</section></div>`;
}
function taxCsv() {
  const q = v => `"${xcell(v).replace(/"/g, '""')}"`,
    n = v => (v == null ? '' : v.toFixed(2)),
    L = ['Person,Part,Kind,Date,Bought,Description,Units,Cost,Amount,Gain'];
  for (const { m, t } of taxPeople()) {
    const w = q(m.name);
    for (const [part, l] of [
      ['Income', t.inc],
      ['Deduction', t.ded],
      ['Tax paid', [{ l: 'Income tax', rows: t.paid.rows, v: t.paid.v }]]
    ])
      for (const x of l) {
        if (!x.rows.length && x.v) L.push([w, part, q(x.l), '', '', q('Total, typed in'), '', '', n(x.v), ''].join(','));
        for (const r of x.rows) L.push([w, part, q(x.l), r.d, '', q(r.desc), '', '', n(Math.abs(r.amt)), ''].join(','));
      }
    for (const x of t.gains)
      L.push(
        [w, 'Fund sold', q(TERM[x.term][0]), x.sell, x.buy || '', q(x.name), x.u.toFixed(3), n(x.cost), n(x.got), n(x.gain)].join(',')
      );
  }
  saveFile(
    `tax-${fyLabel(S.taxFy)
      .replace(/[^\d]+/g, '-')
      .replace(/^-/, '')}.csv`,
    '\ufeff' + L.join('\n'),
    'text/csv'
  );
  toast('Saved');
}
