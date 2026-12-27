/* Offline support: network first, cached copy when offline. Never touches data (that lives in IndexedDB).
   Also takes a statement shared to the installed app on Android (share_target in the manifest). The file is parked in the
   'pf-shared' cache, and the app reads and deletes it the moment it opens. It never leaves the device. */
const C='portfolio-shell-1',SHARED='pf-shared';
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C&&x!==SHARED).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);
  if(r.method==='POST'&&u.origin===location.origin&&u.pathname===new URL('share',self.registration.scope).pathname)return e.respondWith(park(r));
  if(r.method!=='GET'||u.origin!==location.origin||/update\.php$/.test(u.pathname))return;
  e.respondWith(fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r).then(m=>m||(r.mode==='navigate'?caches.match('index.html'):Response.error()))))});
async function park(r){try{const files=(await r.formData()).getAll('files').filter(f=>f&&f.size),c=await caches.open(SHARED);
    await Promise.all(files.map((f,i)=>c.put('shared/'+i,new Response(f,{headers:{'x-name':encodeURIComponent(f.name||'shared.pdf')}}))))}catch(e){}
  return Response.redirect(self.registration.scope,303)}
