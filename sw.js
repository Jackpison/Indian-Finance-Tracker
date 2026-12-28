/* Works offline and opens fast. The page and the files it names are kept as one set: a new version replaces the old one only after all
   of its files have arrived, so a bad connection never leaves a mix of two versions. Your data is not here (it lives in IndexedDB).
   Also takes a statement shared to the installed app on Android (share_target in the manifest). The file is parked in the
   'pf-shared' cache, and the app reads and deletes it the moment it opens. It never leaves the device. */
const C = 'app-shell-2',
  SHARED = 'pf-shared',
  PAGE = new URL('index.html', self.registration.scope).href,
  WAIT = 4000,
  MAX_SHARED = 20,
  MAX_BYTES = 60 * 1024 * 1024;

/** Keeps a fresh copy of the page with every css and js file it names, then drops files the page no longer uses. */
async function keepPage(res) {
  const c = await caches.open(C),
    html = await res.clone().text(),
    files = [...html.matchAll(/(?:src|href)="((?:css|js|assets)\/[^"]+)"/g)].map(m => new URL(m[1], PAGE).href);
  await Promise.all(files.map(async f => (await c.match(f)) || c.add(new Request(f, { cache: 'reload' }))));
  await c.put(PAGE, res);
  const v = (/\?v=([\d.]+)/.exec(html) || [])[1];
  for (const r of await c.keys()) {
    const u = new URL(r.url);
    if (u.searchParams.has('v') && u.searchParams.get('v') !== v) await c.delete(r);
  }
}
const okPage = r => r.ok && /html/.test(r.headers.get('content-type') || '');
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(
    fetch(PAGE, { cache: 'no-cache' })
      .then(r => okPage(r) && keepPage(r))
      .catch(() => {})
  );
});
self.addEventListener('activate', e =>
  e.waitUntil(
    caches
      .keys()
      .then(k => Promise.all(k.filter(x => x !== C && x !== SHARED).map(x => caches.delete(x))))
      .then(() => self.clients.claim())
  )
);
self.addEventListener('fetch', e => {
  const r = e.request,
    u = new URL(r.url);
  if (u.origin !== location.origin) return;
  if (r.method === 'POST' && u.pathname === new URL('share', self.registration.scope).pathname) return e.respondWith(park(r));
  if (r.method !== 'GET' || /\.php$|\/version\.json$/.test(u.pathname)) return;
  if (r.mode === 'navigate') return e.respondWith(page(e));
  e.respondWith(u.searchParams.has('v') ? fixed(r) : fresh(r));
});
/** The page itself: from the network, or the kept copy when that takes too long or fails. */
async function page(e) {
  const old = await caches.match(PAGE),
    net = fetch(e.request).then(r => {
      if (okPage(r)) e.waitUntil(keepPage(r.clone()).catch(() => {}));
      return r;
    });
  if (!old) return net;
  net.catch(() => {});
  return Promise.race([
    net.then(r => (r.status < 500 ? r : old.clone())).catch(() => old.clone()),
    new Promise(d => setTimeout(() => d(old.clone()), WAIT))
  ]);
}
/** Files with ?v= in the address never change, so the kept copy is right. */
async function fixed(r) {
  const hit = await caches.match(r);
  if (hit) return hit;
  const res = await fetch(r);
  if (res.ok) {
    const c = await caches.open(C);
    c.put(r, res.clone()).catch(() => {});
  }
  return res;
}
/** Everything else (fonts, icons): network first, kept copy when offline. */
async function fresh(r) {
  try {
    const res = await fetch(r);
    if (res.ok) {
      const c = await caches.open(C);
      c.put(r, res.clone()).catch(() => {});
    }
    return res;
  } catch (x) {
    return (await caches.match(r)) || Response.error();
  }
}
async function park(r) {
  try {
    const files = (await r.formData())
        .getAll('files')
        .filter(f => f && f.size && f.size <= MAX_BYTES)
        .slice(0, MAX_SHARED),
      c = await caches.open(SHARED);
    await Promise.all(
      files.map((f, i) => c.put('shared/' + i, new Response(f, { headers: { 'x-name': encodeURIComponent(f.name || 'shared.pdf') } })))
    );
  } catch (e) {}
  return Response.redirect(self.registration.scope, 303);
}
