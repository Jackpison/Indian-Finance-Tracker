/* The vault: card, account and policy numbers. */
'use strict';

/* ---------- vault ---------- */
const VK = {
  'Credit card': 0,
  'Debit card': 0,
  'Bank account': 0,
  'Demat account': 0,
  PAN: 0,
  Aadhaar: 0,
  'PRAN (NPS)': 0,
  'PPF account': 0,
  'Sukanya account': 0,
  'Insurance policy': 0,
  'Mutual fund folio': 0,
  'UPI ID': 1,
  IFSC: 1,
  Other: 0
};
/** The icon of each kind; the rest get the key. */
const VIC = {
  'Credit card': 'cards',
  'Debit card': 'cards',
  'Bank account': 'bal',
  'Demat account': 'hStocks',
  'PRAN (NPS)': 'hNPS',
  'PPF account': 'hPPF',
  'Sukanya account': 'hGirl',
  'Insurance policy': 'shield',
  'Mutual fund folio': 'hFunds'
};
function maskVal(v, kind) {
  if (VK[kind]) return v;
  const ch = [...String(v)],
    idx = ch.map((c, i) => (/[A-Za-z0-9]/.test(c) ? i : -1)).filter(i => i >= 0);
  const keep = new Set(idx.length > 4 ? idx.slice(-4) : []);
  return ch.map((c, i) => (/[A-Za-z0-9]/.test(c) && !keep.has(i) ? '•' : c)).join('');
}
const REV = {};
function vaultView() {
  const items = S.vault.filter(v => S.member === 'all' || v.m === S.member);
  const head = `<div class="sec"><p class="muted">The last 4 characters stay visible. Reveal shows the rest for 15 seconds, Copy copies the full value. Never store a CVV or PIN here.</p><button class="btn sm primary" data-act="vadd">+ Add item</button></div>`;
  if (!items.length)
    return (
      head +
      `<div class="card empty"><b>Nothing saved yet</b><p class="muted">Add cards, bank accounts, PAN, Aadhaar, demat, PRAN, policy numbers and UPI IDs for the whole family.</p><button class="btn primary" data-act="vadd">Add the first item</button></div>`
    );
  const by = S.members.map(m => [m, items.filter(v => v.m === m.id)]).filter(x => x[1].length);
  return (
    head +
    by
      .map(
        ([m, list]) =>
          `<div class="card vgrp"><div class="ch"><h2 class="h"><span class="dot" style="--c:${m.color}"></span> ${esc(m.name)}</h2><span class="faint">${plur(list.length, 'item')}</span></div>${list.map(vItem).join('')}</div>`
      )
      .join('')
  );
}
function vItem(v) {
  const on = REV[v.id] > Date.now();
  return `<div class="vi" id="v-${v.id}">${itile(ICON[VIC[v.kind] || 'vault'], memOf(v.m).color)}<div class="vil"><div><b>${esc(v.label)}</b> <span class="tg">${esc(v.kind)}</span></div><div class="vnum ${on ? 'rev' : ''}">${esc(on || VK[v.kind] ? v.value : maskVal(v.value, v.kind))}</div>${v.note ? `<div class="faint">${esc(v.note)}</div>` : ''}</div>
  <div class="via">${VK[v.kind] ? '' : `<button class="btn sm" data-act="vrev" data-id="${v.id}">${on ? 'Hide' : 'Reveal'}</button>`}<button class="btn sm" data-act="vcopy" data-id="${v.id}">Copy</button><button class="btn sm" data-act="vedit" data-id="${v.id}">Edit</button></div></div>`;
}
function vForm(v) {
  v = v || { kind: 'Credit card', label: '', value: '', note: '', m: S.member !== 'all' ? S.member : S.members[0].id };
  modal(`<h2>${v.id ? 'Edit' : 'Add'} item</h2><p class="sub">Stored encrypted on this device. Do not enter CVV numbers or PINs.</p><div class="frm">
  <div class="fld"><label for="vk">Type</label>${sel('vk', Object.keys(VK), v.kind)}</div><div class="fld"><label for="vm">Owner</label>${sel('vm', memberOpts(), v.m)}</div>
  <div class="fld full"><label for="vl">Name</label><input id="vl" value="${esc(v.label)}" placeholder="e.g. HDFC Regalia, SBI Savings"></div>
  <div class="fld full"><label for="vv">Number</label><input id="vv" value="${esc(v.value)}" autocomplete="off" spellcheck="false" placeholder="Card, account or ID number"></div>
  <div class="fld full"><label for="vn">Note (optional)</label><input id="vn" value="${esc(v.note || '')}" placeholder="e.g. Expires 08/29, branch, nominee"></div></div>
  <div class="acts">${v.id ? `<button class="btn danger" data-act="vdel" data-id="${v.id}">Delete</button>` : ''}<span class="grow"></span><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="vsave" data-id="${v.id || ''}">Save</button></div>`);
}
