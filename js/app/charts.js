/* Small shared charts. */
'use strict';

/* ---------- charts ---------- */
/** Round steps for an axis from lo to hi: four to six lines, the last one just above the largest value. */
function axis(lo, hi, n = 5) {
  lo = Math.min(0, lo);
  hi = Math.max(0, hi);
  if (hi - lo <= 0) hi = 1;
  const raw = (hi - lo) / n,
    p = Math.pow(10, Math.floor(Math.log10(raw))),
    q = raw / p,
    step = (q <= 1.01 ? 1 : q <= 2.02 ? 2 : q <= 5.05 ? 5 : 10) * p,
    dip = lo < 0 && -lo < step * 0.25, // a small dip below zero gets room, not a line of its own
    a = dip ? 0 : Math.floor(lo / step + 1e-9),
    b = Math.ceil(hi / step - 1e-9);
  return { min: dip ? lo : a * step, max: b * step, ticks: Array.from({ length: b - a + 1 }, (_, i) => (a + i) * step) };
}
/** The lines of an axis with their labels. */
const gridY = (ticks, y, x0, x1, say = compact) =>
  ticks
    .map(
      v =>
        `<line class="grid-l${v === 0 ? ' z' : ''}" x1="${x0}" x2="${x1}" y1="${y(v)}" y2="${y(v)}"/><text x="${x0 - 8}" y="${y(v) + 4}" text-anchor="end">${say(v)}</text>`
    )
    .join('');
function spark(v, col, w = 110, h = 34) {
  if (v.length < 2) return '<span></span>';
  const mx = Math.max(...v),
    mn = Math.min(...v),
    sp = mx - mn || 1;
  const pts = v.map((x, i) => [2 + (i * (w - 4)) / (v.length - 1), mx === mn && mx ? h / 2 : h - 4 - ((x - mn) / sp) * (h - 8)]);
  const l = pts.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ');
  const e = pts[pts.length - 1];
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon points="2,${h} ${l} ${w - 2},${h}" fill="${col}" fill-opacity=".14"/><polyline points="${l}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${e[0]}" cy="${e[1]}" r="3" fill="${col}"/></svg>`;
}
function cashChart(el, B) {
  const W = Math.max(300, el.clientWidth),
    H = W > 560 ? Math.max(300, el.clientHeight) : 240,
    m = { l: 50, r: 8, t: 12, b: 28 };
  const mx = Math.max(1, ...B.map(b => Math.max(b.inc, b.sp))),
    mnv = Math.min(0, ...B.map(b => b.net));
  const ax = axis(mnv, mx),
    ymax = ax.max,
    ymin = ax.min;
  const y = v => m.t + (H - m.t - m.b) * (1 - (v - ymin) / (ymax - ymin));
  const band = (W - m.l - m.r) / B.length,
    bw = Math.min(40, band * 0.26);
  let s = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Income versus spending by period">`;
  s += gridY(ax.ticks, y, m.l, W - m.r);
  const step = Math.ceil(B.length / Math.max(1, Math.floor((W - m.l) / 58)));
  let pts = [];
  B.forEach((b, i) => {
    const cx = m.l + band * (i + 0.5);
    const hi = Math.max(1, y(0) - y(b.inc)),
      hs = Math.max(1, y(0) - y(b.sp));
    s += `<rect class="b-in${b.part ? ' part' : ''}" x="${cx - bw - 1.5}" y="${y(b.inc)}" width="${bw}" height="${hi}" rx="3"/><rect class="b-out${b.part ? ' part' : ''}" x="${cx + 1.5}" y="${y(b.sp)}" width="${bw}" height="${hs}" rx="3"/>`;
    pts.push([cx, y(b.net)]);
    if (i % step === 0) s += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${esc(b.label)}</text>`;
  });
  s += `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" class="net-l" stroke-linejoin="round" stroke-linecap="round"/>`;
  pts.forEach(p => (s += `<circle class="net-d" cx="${p[0]}" cy="${p[1]}" r="${pts.length > 16 ? 2 : 3.2}"/>`));
  B.forEach((b, i) => {
    const tip = `<b>${esc(b.full)}</b><br>Income ${money(b.inc)}<br>Spent ${money(b.sp)}<br>Kept ${sgn(b.net)}`;
    s += `<rect class="hit" data-act="dates" data-from="${b.from}" data-to="${b.to}" x="${m.l + band * i}" y="${m.t}" width="${band}" height="${H - m.t - m.b}" fill="transparent" data-tip="${esc(tip)}"/>`;
  });
  el.innerHTML = s + '</svg>';
}
function donut(el, items, total, center) {
  const R = 72,
    C = 2 * Math.PI * R;
  let off = 0,
    s = `<svg width="190" height="190" viewBox="0 0 190 190" role="img" aria-label="Breakdown"><g transform="rotate(-90 95 95)"><circle cx="95" cy="95" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="24"/>`;
  items.forEach(([n, v, c]) => {
    const len = (v / total) * C,
      g = items.length > 1 ? Math.min(3, len * 0.2) : 0;
    s += `<circle class="seg" data-seg="${esc(n)}" cx="95" cy="95" r="${R}" fill="none" stroke="${c}" stroke-width="24" stroke-dasharray="${Math.max(0, len - g)} ${C - len + g}" stroke-dashoffset="${-off}" data-tip="${esc(`<b>${n}</b><br>${money(v)} · ${pc(v, total)}%`)}"/>`;
    off += len;
  });
  el.innerHTML = s + `</g></svg><div class="ctr"><small>${esc(center[0])}</small><b class="num">${esc(center[1])}</b></div>`;
}
