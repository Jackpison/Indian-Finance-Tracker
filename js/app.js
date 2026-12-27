(()=>{
'use strict';
const VERSION='0.10.0'; /* keep in sync with version.json and package.json: run scripts/bump.sh */
const $=(s,r=document)=>r.querySelector(s);
/* Neutralise spreadsheet formulas (=,+,-,@) and tabs/newlines in copied or exported cells. */
const xcell=v=>{v=String(v??'').replace(/[\t\r\n]+/g,' ');return /^[=+\-@]/.test(v)?"'"+v:v};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2,9);
const pad=n=>String(n).padStart(2,'0'),iso=window.PFCore.iso,dt=window.PFCore.dt;
const E=window.PFCore,RECV=E.RECV,NONSPEND=E.NONSPEND,mkey=E.mkey,ruleKey=E.ruleKey,{addDays,daysBetween,monthKeys,addMonths,monthEnd,fyStart,fyLabel}=E;

/* ---------- categories (the matching rules live in js/engine.js) ---------- */
const CATS=[
['Income','#14A870'],['Housing','#6C7BFF'],['Groceries','#2FB67C'],['Dining','#F2994A'],['Transport','#19A7CE'],['Shopping','#E05A9B'],
['Subscriptions','#9B6BFF'],['Utilities','#7E92A8'],['Health','#EF5B5B'],['Insurance','#4C9BE8'],['EMI & Loans','#B5735A'],['Travel','#E8B72E'],
['Entertainment','#C46BD6'],['Education','#5CB85C'],['Tax','#8C6D5B'],['Fees','#C2566B'],['Investments','#2B7DE9'],['Transfers','#A9B3C2'],[RECV,'#3F9C9A'],['Other','#98A2B3']];
const CC=Object.fromEntries(CATS);
const pretty=k=>k.toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
const categorize=(desc,amt)=>E.categorize(desc,amt,S.rules);

/* ---------- holdings ---------- */
const HT=[['Stocks','#2B7DE9'],['Mutual Funds','#14A870'],['PPF','#E8B72E'],['EPF','#F2994A'],['NPS','#9B6BFF'],['Sukanya Samriddhi','#E05A9B'],['LIC / Insurance','#19A7CE'],['FD / RD','#7E92A8'],['Gold','#C9A227'],['Other','#98A2B3']];
const HC=Object.fromEntries(HT);
const LIMITS={'PPF':150000,'Sukanya Samriddhi':150000,'NPS':50000};
const MCOL=['#3B5BFF','#E0568F','#12936A','#F2994A','#9B6BFF','#19A7CE'];

/* ---------- state ----------
   tx     { id, d, desc, amt, acct, m, cat, src?, b?: balance after it, nt?: note, fx?: { c, a } what was charged abroad, xf?: transfer link }
          amt is always in the currency of its account; totals go through HTX(), which converts to the home currency
   accts  { id, name, type, member, bank?, no?, cur?, bal?, balAsOf?, balSrc?, limit?, due?, dueAmt?, dueOn?, closed?, st?: [{ f, t, o, c, v, src }] }
          st is one entry per imported statement: from, to, opening, closing balance and whether every row added up
   rates  see js/engine.js   ·   hist  { month: { member: investments value } }, filled in as time passes   ·   pf  preferences */
const KEY='pocketbook.v2'; /* storage key kept from the original name so saved data keeps loading */
const S={tx:[],hold:[],uploads:[],vault:[],members:[{id:'me',name:'Me',color:MCOL[0]}],accts:[],rules:{},rates:{},hist:{},pf:{},cur:'INR',order:'',member:'all',range:'3m',off:0,view:'overview',
  q:'',fcats:[],faccts:[],fmem:[],ftype:'all',ffrom:'',fto:'',fmin:'',fmax:'',fsrc:'',fp:false,xo:null,sort:{k:'d',dir:-1},limit:50,page:0,queue:[],imp:null,sec:'general',dtab:'check'};
/* ---------- storage: IndexedDB, optional AES-256-GCM passcode lock ---------- */
const CAN_CRYPTO=!!(window.crypto&&crypto.subtle);
const b64=buf=>{const u=new Uint8Array(buf);let o='';for(let i=0;i<u.length;i+=0x8000)o+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(o)};
const ub64=t=>Uint8Array.from(atob(t),c=>c.charCodeAt(0));
let _db=null;const getDB=()=>_db||(_db=new Promise((res,rej)=>{const r=indexedDB.open('portfolio-db',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}));
async function kvGet(k){try{const db=await getDB();return await new Promise((res,rej)=>{const q=db.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}catch(e){try{return JSON.parse(localStorage.getItem('ift.'+k)||'null')||undefined}catch(x){return undefined}}}
async function kvSet(k,v){try{const db=await getDB();await new Promise((res,rej)=>{const t=db.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=res;t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error||new Error('aborted'))});return true}catch(e){console.error('IndexedDB write failed',e);try{localStorage.setItem('ift.'+k,JSON.stringify(v));return true}catch(x){return false}}}
async function kvDel(k){try{const db=await getDB();await new Promise((res,rej)=>{const t=db.transaction('kv','readwrite');t.objectStore('kv').delete(k);t.oncomplete=res;t.onerror=()=>rej(t.error)})}catch(e){try{localStorage.removeItem('ift.'+k)}catch(x){}}}
const canonBank=b=>window.PFStmt?PFStmt.canonBank(b):String(b||'').trim().toUpperCase();
const TE=new TextEncoder(),TD=new TextDecoder();
async function deriveKey(pass,salt,iter){const km=await crypto.subtle.importKey('raw',TE.encode(pass),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:iter,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function encStr(key,str){const iv=crypto.getRandomValues(new Uint8Array(12));return{iv:b64(iv),ct:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,TE.encode(str)))}}
async function decStr(key,r){return TD.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:ub64(r.iv)},key,ub64(r.ct)))}
async function tryKey(pass,lm){try{const key=await deriveKey(pass,ub64(lm.salt),lm.iter);if(await decStr(key,lm.check)==='ift-ok')return key}catch(e){}return null}
/* Recovery key: 25 random characters. It encrypts a copy of the passcode kept only in this browser's lock settings, so a forgotten passcode can be recovered here. Needs the key AND this browser's data. */
const B32='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',recNorm=k=>String(k||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
function newRecKey(){const u=crypto.getRandomValues(new Uint8Array(25));let s='';for(const x of u)s+=B32[x%32];return s.match(/.{5}/g).join('-')}
async function wrapRec(pw){const key=newRecKey(),salt=crypto.getRandomValues(new Uint8Array(16)),iter=100000,k=await deriveKey(recNorm(key),salt,iter),w=await encStr(k,pw);return{key,rec:{salt:b64(salt),iter,iv:w.iv,ct:w.ct}}}
async function recPass(key,rec){try{return await decStr(await deriveKey(recNorm(key),ub64(rec.salt),rec.iter),rec)}catch(e){return null}}
let afterRec=null;
function showRecKey(key,why){modal(`<h2>Your recovery key</h2><p class="sub">${why||'If you ever forget your passcode, this key unlocks the data in this browser.'} It is shown <b>once</b>. Write it down or save it somewhere safe, away from this device. Anyone with it and this browser could unlock your data.</p><div class="reckey" id="reckey">${esc(key)}</div><div class="acts"><button class="btn" data-act="reccopy">Copy</button><button class="btn" data-act="recdl">Save as file</button><button class="btn primary" data-act="recdone">I have saved it</button></div>`)}
let bk={last:0,every:30,snooze:0,since:0},lockMeta=null,lockKey=null,autoLockMin=5,booted=false,saveT=null,savingP=Promise.resolve(),pendingRec=null;
const DATA_KEYS=['tx','hold','uploads','vault','members','accts','rules','cur','order','rates','hist','pf','v'],DATA_V=2;
function snapshot(){const o={};DATA_KEYS.forEach(k=>o[k]=S[k]);return JSON.stringify(o)}
function applyState(j){if(!j)return;
  Object.assign(S,{tx:[],hold:[],uploads:[],vault:[],members:[],accts:[],rules:{},rates:{},hist:{},pf:{},v:undefined},Object.fromEntries(DATA_KEYS.filter(k=>j[k]!==undefined).map(k=>[k,j[k]])));
  S._rv=(S._rv||0)+1;if(!S.members.length)S.members=[{id:'me',name:'Me',color:MCOL[0]}];S.cur=S.cur||'INR';
  for(const t of S.tx)if(!t.cat)t.cat=categorize(t.desc,t.amt);
  if(S.pf.range&&!S._pfd)S.range=S.pf.range;if(S.pf.per)S.limit=S.pf.per;if(S.pf.start&&!S._pfd&&S.view==='overview')S.view=S.pf.start;S._pfd=1;
  repairData();if((S.v||1)<2)migrate2();S.v=DATA_V;regular()}
/* Before 0.10 every credit nobody recognised was called Income. Those now go to "Money received" unless there is evidence of income.
   Payments you categorised yourself (a rule exists) or typed in by hand are left alone. */
function migrate2(){let n=0;for(const t of S.tx){if(t.amt<=0||!t.src||t.xf||NONSPEND.has(t.cat)&&t.cat!=='Income'||S.rules[mkey(t.desc)])continue;const c=categorize(t.desc,t.amt);if(c!==t.cat){t.cat=c;n++}}
  const back=regular();S._mig=Math.max(0,n-back)}
/* People and firms that pay you every month are income, even when the narration does not say salary. */
function regular(){const l=E.regularPayers(S.tx,S.rules,S.cur==='INR'?5000:100);for(const t of l)t.cat='Income';return l.length}
/* Tidy-up that runs whenever data is loaded: merges one account that got split by letter case, drops
   deposits that an older statement listed but a newer one no longer does. Reports what it changed. */
function repairData(){const r={acct:0,tx:0,fd:0};
  for(const a of S.accts)if(a.bank){const nb=canonBank(a.bank);if(nb!==a.bank){const old=a.bank;a.bank=nb;if(a.name.toLowerCase().startsWith(old.toLowerCase()))a.name=nb+a.name.slice(old.length)}}
  for(const h of S.hold)if(h.bank){const nb=canonBank(h.bank);if(nb!==h.bank){const old=h.bank;h.bank=nb;if(h.name&&h.name.toLowerCase().startsWith(old.toLowerCase()))h.name=nb+h.name.slice(old.length)}}
  const seen=new Map();
  for(const a of [...S.accts]){if(!a.no||!a.bank)continue;const k=[a.bank,a.no,a.member,a.type].join('|'),f=seen.get(k);if(!f){seen.set(k,a);continue}
    const cnt=m=>{const o=new Map();for(const t of S.tx)if(t.acct===m.id){const q=t.d+'|'+t.amt+'|'+t.desc.toLowerCase();o.set(q,(o.get(q)||0)+1)}return o},cf=cnt(f);
    for(const t of S.tx.filter(x=>x.acct===a.id)){const q=t.d+'|'+t.amt+'|'+t.desc.toLowerCase(),n=cf.get(q)||0;
      if(n>0){cf.set(q,n-1);if(t.xf)unlinkXf(t);t._del=1;r.tx++}else t.acct=f.id}
    S.tx=S.tx.filter(t=>!t._del);
    if((a.balAsOf||'')>(f.balAsOf||'')){f.bal=a.bal;f.balAsOf=a.balAsOf}if(a.sub&&!f.sub)f.sub=a.sub;if(a.limit&&!f.limit)f.limit=a.limit;
    for(const u of S.uploads){if(u.acct===a.id)u.acct=f.id;if(u.accts)u.accts=[...new Set(u.accts.map(x=>x===a.id?f.id:x))]}
    S.accts=S.accts.filter(x=>x!==a);r.acct++}
  const grp=new Map();for(const h of S.hold)if(isStmHold(h)&&h.type==='FD / RD'&&h.asof){const k=h.m+'|'+(h.bank||'').toLowerCase(),g=grp.get(k);if(!g||h.asof>g)grp.set(k,h.asof)}
  const before=S.hold.length;S.hold=S.hold.filter(h=>!(isStmHold(h)&&h.type==='FD / RD'&&h.asof&&h.asof<grp.get(h.m+'|'+(h.bank||'').toLowerCase())));r.fd=before-S.hold.length;
  if(r.acct||r.tx||r.fd){matchTransfers();S._rep=r}return r}
async function saveMeta(){await kvSet('meta',{lock:lockMeta,autoLock:autoLockMin,bk,sync:(sy.on||sy.never)?{on:sy.on?1:0,never:sy.never?1:0,rev:sy.rev,last:sy.last,asalt:sy.asalt}:null})}
function save(){S._rv=(S._rv||0)+1;if(!booted||frozen)return;clearTimeout(saveT);saveT=setTimeout(flush,250)}
/* Saving is defensive: never overwrite newer data written by another tab, keep rolling automatic copies, and say so when a write fails. */
let stateTs=0,frozen=false,saveFail=false,lastBak=0,persisted=null;
const recN=r=>r&&typeof r.n==='number'?r.n:(r&&!r.enc&&r.json?(()=>{try{return JSON.parse(r.json).tx.length}catch(e){return 0}})():null);
function freeze(){frozen=true;modal(`<h2>Changed in another tab</h2><p class="sub">Portfolio is open in another tab or window and saved newer data there. To protect it, this tab stopped saving. Nothing was overwritten.</p><div class="acts"><button class="btn primary" data-act="reload">Reload to continue</button></div>`)}
/* What the investments are worth this month, per person, so their history builds up by itself. */
function recHist(){if(!S.hold.length)return;const o={};for(const h of HH())o[h.m]=Math.round((o[h.m]||0)+h.value);S.hist[today().slice(0,7)]=o}
async function flush(){clearTimeout(saveT);saveT=null;if(!booted||frozen)return;
  if(lockMeta&&!lockKey)return;recHist();const json=snapshot(),n=S.tx.length;
  const rec=lockMeta?{enc:true,...await encStr(lockKey,json)}:{enc:false,json};
  savingP=savingP.then(async()=>{
    const cur=await kvGet('state');
    if(cur&&cur.ts&&cur.ts>stateTs){freeze();return false}
    if(cur&&recN(cur)>0){const now=Date.now(),day=new Date().toISOString().slice(0,10);
      await kvSet('state.prev',cur);lastBak=now;
      const d=await kvGet('state.day');if(!d||d.day!==day)await kvSet('state.day',{...cur,day})}
    const ts=Math.max(Date.now(),stateTs+1);rec.ts=ts;rec.n=n;
    const ok=await kvSet('state',rec);if(ok)await kvSet('state.bak',rec);if(ok){stateTs=ts;syncSoon();if(saveFail){saveFail=false;render()}}else if(!saveFail){saveFail=true;render()}
    return ok}).catch(e=>{console.error(e);if(!saveFail){saveFail=true;render()}});return savingP}
addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush()});addEventListener('pagehide',()=>{flush()});
async function boot(){
  try{if(navigator.storage&&navigator.storage.persist)persisted=await navigator.storage.persist()}catch(e){}
  const meta=(await kvGet('meta'))||{};lockMeta=meta.lock||null;if(meta.sync)Object.assign(sy,meta.sync);autoLockMin=meta.autoLock??5;bk={...bk,...(meta.bk||{})};
  let rec=await kvGet('state'),alt=null;
  if(!rec||recN(rec)===0){const b=await kvGet('state.bak'),pv=await kvGet('state.prev'),d=await kvGet('state.day');alt=[b,pv,d].filter(x=>x&&recN(x)>0).sort((x,y)=>(y.ts||0)-(x.ts||0))[0]||null}
  if(lockMeta){usedAlt=!!(alt&&!rec);pendingRec=alt&&!rec?alt:rec;stateTs=(rec&&rec.ts)||0;showLock();return}
  stateTs=(rec&&rec.ts)||0;
  if(rec&&!rec.enc){try{applyState(JSON.parse(rec.json))}catch(e){console.error(e);frozen=true;booted=true;render();modal(`<h2>Saved data could not be read</h2><p class="sub">Your saved data is still on this device and was left untouched. Reload to try again, or restore a backup file.</p><div class="acts"><button class="btn primary" data-act="reload">Reload</button></div>`);return}}
  if(rec&&rec.enc){frozen=true;booted=true;modal(`<h2>Passcode settings are missing</h2><p class="sub">Your saved data is encrypted, but the passcode settings that unlock it were not found in this browser. Nothing was changed or deleted. Reload to try again, or restore a backup file.</p><div class="acts"><button class="btn primary" data-act="reload">Reload</button></div>`);return}
  gateAlt=alt&&!alt.enc?alt:null;showGate(rec&&!rec.enc&&recN(rec)>0)}
function reportRepair(rec){const r=S._rep;if(!r)return;delete S._rep;try{if(!lockMeta&&rec&&!rec.enc)kvSet('state.prerepair',rec)}catch(e){}save();
  const bits=[r.acct?`merged ${r.acct} duplicate account${r.acct>1?'s':''}`:'',r.tx?`removed ${r.tx} repeated transaction${r.tx>1?'s':''}`:'',r.fd?`dropped ${r.fd} closed deposit${r.fd>1?'s':''}`:''].filter(Boolean);toast('Tidied your data: '+bits.join(', '))}
function recoverDialog(alt){const n=recN(alt),when=alt.ts?new Date(alt.ts).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}):'earlier';
  modal(`<h2>Recover your data?</h2><p class="sub">The main copy is empty, but an automatic copy from <b>${esc(when)}</b> with <b>${n.toLocaleString('en-IN')} transactions</b> was found on this device.</p><div class="acts"><button class="btn" data-act="close">Start empty</button><button class="btn primary" id="rcv">Restore it</button></div>`);
  $('#rcv').onclick=()=>{try{applyState(JSON.parse(alt.json));save();closeModal();render();toast('Data restored from the automatic copy')}catch(e){toast('That copy could not be read')}}}
let gateAlt=null,usedAlt=false;
function showGate(hasData){const g=$('#gate');g.hidden=false;const im=$('.brand img');if(im)$('#gateimg').src=im.src;
  $('#gatenote').textContent=hasData?'Your data on this device is not locked yet. Choose a passcode and it will be encrypted straight away.':'Everything you add is encrypted with this passcode, on this device, before it is stored.';setTimeout(()=>{const a=document.activeElement;if(!a||a===document.body)$('#gpw1').focus()},50)}
async function gateGo(){const err=m=>{$('#gateerr').textContent=m};if(!CAN_CRYPTO)return err('Encryption needs an HTTPS connection (or localhost).');
  const p1=$('#gpw1').value;syncPass=p1;if(p1.length<10)return err('Use at least 10 characters. A few words in a row work well.');if(p1!==$('#gpw2').value)return err('The two passcodes do not match.');
  const b=$('#gatego');b.disabled=true;b.textContent='Securing…';
  try{await new Promise(r=>setTimeout(r,30));

  const salt=crypto.getRandomValues(new Uint8Array(16)),iter=600000,key=await deriveKey(p1,salt,iter);lockMeta={salt:b64(salt),iter,check:await encStr(key,'ift-ok')};lockKey=key;const wr=await wrapRec(p1);lockMeta.rec=wr.rec;
  $('#gate').hidden=true;$('#gpw1').value=$('#gpw2').value='';booted=true;await saveMeta();await flush();lastAct=Date.now();render();reportRepair(null);{const ga=gateAlt;gateAlt=null;afterRec=ga?()=>recoverDialog(ga):null;showRecKey(wr.key,'Your passcode is set.')}
  }catch(e){console.error(e);err('Could not create the passcode: '+(e&&e.message||e));b.disabled=false;b.textContent='Create passcode'}}
async function gateRestore(){const err=m=>{$('#gateerr').textContent=m};const pw=$('#gpw1').value;if(!pw)return err('Type the passcode you use on your other devices in the first box, then press this again.');
  const b=$('#gatefetch');b.disabled=true;const was=b.textContent;b.textContent='Restoring…';
  try{const info=await syncCall({a:'info'});if(!info.exists)throw new Error('Nothing is stored on this server yet.');
    const tok=await syncToken(pw,info.asalt),j=await syncCall({a:'pull',token:tok}),bl=j.blob,key=await tryKey(pw,bl.lock);if(!key)throw new Error('Wrong passcode');
    lockMeta={salt:bl.lock.salt,iter:bl.lock.iter,check:bl.lock.check};lockKey=key;applyState(JSON.parse(await decStr(key,bl)));
    Object.assign(sy,{on:true,rev:j.rev,last:Date.now(),asalt:info.asalt,tok});syncPass=pw;
    $('#gate').hidden=true;$('#gpw1').value=$('#gpw2').value='';booted=true;await saveMeta();sy.noSoon=true;try{await flush()}finally{sy.noSoon=false}lastAct=Date.now();render();toast('Restored from your server')}
  catch(e){err(e.message);b.disabled=false;b.textContent=was}}
function showLock(){const l=$('#lock');l.hidden=false;const im=$('.brand img');if(im)$('#lockimg').src=im.src;setTimeout(()=>{const a=document.activeElement;if(!a||a===document.body)$('#lockpw').focus()},50)}
const lfGet=()=>{try{return JSON.parse(localStorage.getItem('pf.lf')||'{}')}catch(e){return{}}},lfPut=o=>{try{o?localStorage.setItem('pf.lf',JSON.stringify(o)):localStorage.removeItem('pf.lf')}catch(e){}};
let lockFails=lfGet().n||0,lockWait=lfGet().until||0,lockRec=false;
async function doUnlock(){let pw=$('#lockpw').value;if(!pw)return;const err=m=>{$('#lockerr').textContent=m};
  if(Date.now()<lockWait)return err('Too many wrong attempts. Try again in '+Math.ceil((lockWait-Date.now())/1000)+' s.');
  const btn=$('#lockgo');btn.disabled=true;btn.textContent='Unlocking…';
  let key=null;
  if(lockRec){const p2=lockMeta.rec?await recPass(pw,lockMeta.rec):null;if(p2){key=await tryKey(p2,lockMeta);if(key)pw=p2}}else key=await tryKey(pw,lockMeta);
  btn.disabled=false;btn.textContent='Unlock';
  if(!key){lockFails++;if(lockFails>=3)lockWait=Date.now()+Math.min(900,5*Math.pow(2,lockFails-3))*1000;lfPut({n:lockFails,until:lockWait});const c=$('.lockcard');c.classList.remove('shake');void c.offsetWidth;c.classList.add('shake');
    err((lockRec?(lockMeta.rec?'That recovery key is not right.':'No recovery key was set up in this browser.'):'Wrong passcode.')+(lockFails>=3?' Please wait '+Math.ceil((lockWait-Date.now())/1000)+' s before trying again.':' Try again.'));$('#lockpw').select();return}
  lockFails=0;lockWait=0;lfPut(null);
  try{applyState(pendingRec?JSON.parse(await decStr(key,pendingRec)):{})}catch(e){$('#lockerr').textContent='Could not read the saved data.';return}
  lockKey=key;pendingRec=null;syncPass=pw;if(sy.on)try{sy.tok=await syncToken(pw,sy.asalt)}catch(e){}booted=true;$('#lock').hidden=true;$('#lockpw').value='';lastAct=Date.now();render();if(usedAlt){usedAlt=false;save();toast('Your main copy was missing, so the automatic copy was restored')}syncCheck();if(lockRec){lockRec=false;setTimeout(()=>{secForm();const e=$('#pwc');if(e)e.value=syncPass},300);toast('Unlocked with your recovery key. Choose a new passcode now.')}}
let lastAct=Date.now();['pointerdown','keydown','wheel','touchstart'].forEach(ev=>addEventListener(ev,()=>{lastAct=Date.now()},{passive:true}));
setInterval(()=>{if(lockMeta&&lockKey&&autoLockMin>0&&Date.now()-lastAct>autoLockMin*60000)lockNow()},15000);
async function lockNow(){await flush();location.reload()}
function strength(p){let n=0;if(p.length>=8)n++;if(p.length>=12)n++;if(/[a-z]/.test(p)&&/[A-Z]/.test(p))n++;if(/\d/.test(p))n++;if(/[^A-Za-z0-9]/.test(p))n++;return Math.min(4,n)}
function secForm(){
  modal(`<h2>Change passcode</h2><p class="sub">Your data is encrypted with AES-256-GCM. The passcode is never stored. Keep the new recovery key you get after this.</p>
  ${CAN_CRYPTO?'':'<p class="out">This page is not on a secure (HTTPS) connection, so the browser blocks encryption. Open it over HTTPS or localhost.</p>'}
  <div class="frm"><div class="fld full"><label for="pwc">Current passcode</label><input id="pwc" type="password" autocomplete="current-password"></div>
  <div class="fld full"><label for="pw1">New passcode (10+ characters)</label><input id="pw1" type="password" autocomplete="new-password" data-change="pwmeter"><div class="meter" style="margin-top:8px"><i id="pwm"></i></div></div><div class="fld full"><label for="pw2">Repeat passcode</label><input id="pw2" type="password" autocomplete="new-password"></div></div><p id="secerr" class="out" style="min-height:1.4em;margin:8px 0 0"></p>
  <div class="acts"><button class="btn" data-act="close">Cancel</button><button class="btn primary" id="secgo" data-act="secgo">Save passcode</button></div>`)}
async function secGo(){const err=m=>{$('#secerr').textContent=m};if(!CAN_CRYPTO)return err('Encryption needs an HTTPS connection.');
  {const k=await tryKey($('#pwc').value,lockMeta);if(!k)return err('Current passcode is wrong.')}
  const np=$('#pw1').value;if(np.length<10)return err('Use at least 10 characters.');if(np!==$('#pw2').value)return err('The two passcodes do not match.');const oldTok=sy.on?await syncToken($('#pwc').value,sy.asalt):null;
  const b=$('#secgo');b.disabled=true;b.textContent='Securing…';await new Promise(r=>setTimeout(r,30));
  {const salt=crypto.getRandomValues(new Uint8Array(16)),iter=600000,key=await deriveKey(np,salt,iter);lockMeta={salt:b64(salt),iter,check:await encStr(key,'ift-ok')};lockKey=key;var wr=await wrapRec(np);lockMeta.rec=wr.rec}
  booted=true;await saveMeta();await flush();let note='Passcode changed';
  if(sy.on){try{const nt=await syncToken(np,sy.asalt);await syncPush({oldTok,newTok:nt});sy.tok=nt}catch(e){note='Passcode changed here. Reconnect sync in Settings: '+e.message}}
  closeModal();render();toast(note);afterRec=null;showRecKey(wr.key,'Your passcode changed, so the old recovery key no longer works. This is the new one.')}
async function makeRec(){const pw=await askSecret('New recovery key','Enter your passcode to make a recovery key.');closeModal();if(pw==null)return;if(!await tryKey(pw,lockMeta)){toast('Wrong passcode');return}const w=await wrapRec(pw);lockMeta.rec=w.rec;await saveMeta();afterRec=null;render();showRecKey(w.key,'Any earlier recovery key no longer works.')}

/* ---------- encrypted sync to your own server (sync.php) ----------
   The server gets the same encrypted backup object a download would contain, plus a token derived from the passcode.
   It cannot read the data. A push is refused if the server holds something this browser has not seen. */
const sy={on:false,never:false,rev:0,last:0,asalt:'',tok:null,busy:false,err:'',t:null,autoTried:false};
const hex=buf=>[...new Uint8Array(buf)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function syncToken(pass,asalt){const km=await crypto.subtle.importKey('raw',TE.encode(pass),'PBKDF2',false,['deriveBits']);
  const salt=TE.encode(asalt+'|sync-auth');return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},km,256))}
/* The PHP helpers live in server/ on tidy installs and next to index.html on older ones; remember whichever answers. */
let SRV='server/';
/* Desktop app (desktop/): the window cannot reach the network itself (strict CSP). Calls to your own server go through the app's
   main process, to the address you set in Settings, and come back looking like a normal fetch answer. */
const DESK=window.pfDesktop||null;
async function deskFetch(name,opt){opt=opt||{};let form=null,body=opt.body;if(typeof FormData!=='undefined'&&body instanceof FormData){form={};body.forEach((v,k)=>{form[k]=String(v)});body=null}
  if(!DESK.server())throw new Error('no-server');
  const r=await DESK.call(name,{method:opt.method||'GET',contentType:(opt.headers||{})['Content-Type']||'',body:typeof body==='string'?body:null,form});
  return{status:r.status,ok:r.status>=200&&r.status<300,headers:{get:()=>'application/json'},json:async()=>JSON.parse(r.text),text:async()=>r.text}}
const isJson=r=>/json/.test(r.headers.get('content-type')||'');
async function srvFetch(name,opt){if(DESK)return deskFetch(name,opt);const r=await fetch(SRV+name,opt);if(r.status!==404||!SRV||isJson(r))return r;const r2=await fetch(name,opt);if(r2.status!==404||isJson(r2)){SRV='';return r2}return r}
async function syncCall(body){let r;try{r=await srvFetch('sync.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'})}catch(e){throw new Error(DESK&&!DESK.server()?'Set your server address in Settings first':'Could not reach sync.php on your server')}
  let j=null;try{j=await r.json()}catch(e){}
  if(!j)throw new Error(r.status===404?'sync.php is not on your server yet. Re-upload the latest release.':'The server did not answer properly (HTTP '+r.status+')');
  if(!r.ok){const e=new Error(j.error||('HTTP '+r.status));e.status=r.status;e.j=j;throw e}return j}
async function syncPush(o={}){if(!lockKey||!sy.tok&&!o.newTok)return;const empty=!S.tx.length&&!S.hold.length&&!S.vault.length&&!S.accts.length;if(empty&&sy.rev)return;
  const blob=await backupObj();const j=await syncCall({a:'push',token:o.oldTok||sy.tok,newtoken:o.newTok||undefined,asalt:sy.asalt,base:sy.rev,blob,force:o.force?1:undefined});
  sy.rev=j.rev;sy.last=Date.now();sy.err='';await saveMeta()}
function hasData(){return S.tx.length||S.hold.length||S.accts.length||S.vault.length}
/* Turned on by itself when the passcode is known, there is data to protect and sync.php answers on the same site.
   If the server already holds a copy it is left alone: Settings, Sync to your server, lets you choose. */
async function autoSync(){if(sy.on||sy.never||sy.autoTried||!syncPass||!lockKey||!hasData()||!(/^https?:/.test(location.protocol)||(DESK&&DESK.server())))return;sy.autoTried=true;
  try{const info=await syncCall({a:'info'});if(info.exists){sy.err='';return}
    sy.asalt=b64(crypto.getRandomValues(new Uint8Array(18))).replace(/[+\/=]/g,'x');sy.tok=await syncToken(syncPass,sy.asalt);sy.on=true;sy.rev=0;await syncPush();await saveMeta();toast('Your data is also kept, encrypted, on your server');render()}
  catch(e){sy.on=false;sy.tok=null}}
function syncSoon(){if(!sy.on&&!sy.never&&!sy.autoTried){autoSync();return}if(!sy.on||!sy.tok||frozen||sy.noSoon)return;clearTimeout(sy.t);sy.t=setTimeout(syncNow,4000)}
async function syncCheck(){if(!sy.on){autoSync();return}if(!sy.tok)return;try{const j=await syncCall({a:'info'});if(j.exists&&j.rev>sy.rev)syncConflict(j.rev);else syncSoon()}catch(e){sy.err=e.message}}
async function syncNow(manual){if(!sy.on||!sy.tok||sy.busy||!booted||frozen)return;sy.busy=true;
  try{sy.noSoon=true;try{await flush()}finally{sy.noSoon=false}await syncPush();if(manual)toast('Synced to your server')}
  catch(e){if(e.status===409){sy.err='conflict';syncConflict(e.j.rev)}else{sy.err=e.message;if(manual)toast(e.message)}}
  finally{sy.busy=false;if($('#syncst'))$('#syncst').innerHTML=syncStatus()}}
function syncStatus(){if(!sy.on)return'<span class="tg warn">Off</span>';if(sy.err==='conflict')return'<span class="tg warn">Needs your choice</span>';if(sy.err)return`<span class="tg warn" title="${esc(sy.err)}">Problem</span>`;return`<span class="tg ok">On</span>`}
function syncConflict(rev){modal(`<h2>Your server has newer data</h2><p class="sub">Another device saved changes to your server since this browser last synced (revision ${rev}). Nothing has been overwritten. Choose which copy to keep.</p><div class="acts"><button class="btn" data-act="synckeep">Keep this device's data</button><button class="btn primary" data-act="syncpull">Use the server's data</button></div>`)}
async function syncPullApply(){const j=await syncCall({a:'pull',token:sy.tok}),b=j.blob;const k=await tryKey(syncPass,b.lock);if(!k)throw new Error('The server copy was made with a different passcode');
  applyState(JSON.parse(await decStr(k,b)));S.member='all';sy.rev=j.rev;sy.last=Date.now();sy.err='';save();await saveMeta()}
let syncPass='';
async function syncConnect(){sy.never=false;const pw=await askSecret('Connect sync','Enter your passcode to connect this browser to your server.');closeModal();if(pw==null)return;
  const k=await tryKey(pw,lockMeta);if(!k)return toast('Wrong passcode');toast('Connecting…');
  try{const info=await syncCall({a:'info'});syncPass=pw;
    if(!info.exists){sy.asalt=b64(crypto.getRandomValues(new Uint8Array(18))).replace(/[+\/=]/g,'x');sy.tok=await syncToken(pw,sy.asalt);sy.on=true;sy.rev=0;await syncPush();toast('Sync is on. Your encrypted data is now on your server.')}
    else{sy.asalt=info.asalt;sy.tok=await syncToken(pw,sy.asalt);sy.on=true;sy.rev=info.rev;await syncCall({a:'pull',token:sy.tok});
      const has=S.tx.length||S.hold.length||S.accts.length;
      if(!has){await syncPullApply();toast('Sync is on. Your data was restored from the server.')}
      else{await saveMeta();modal(`<h2>Your server already has data</h2><p class="sub">It holds revision ${info.rev}. This browser also has data. Pick which to keep. The other copy is replaced, and your server keeps its last few versions.</p><div class="acts"><button class="btn" data-act="synckeep">Keep this device's data</button><button class="btn primary" data-act="syncpull">Use the server's data</button></div>`);render();return}}
    await saveMeta()}catch(e){sy.on=false;sy.tok=null;toast(e.message)}render()}
async function syncResolve(useServer){try{if(useServer){await syncPullApply();toast('Using the server\'s data')}else{const j=await syncCall({a:'info'});sy.rev=j.rev;await syncPush({force:1});toast('Your data replaced the server copy')}sy.err='';closeModal()}catch(e){toast(e.message)}render()}
async function backupObj(){const data=JSON.parse(snapshot());
  if(lockMeta&&lockKey)return{format:'ift-backup-1',enc:true,lock:{salt:lockMeta.salt,iter:lockMeta.iter,check:lockMeta.check},...await encStr(lockKey,JSON.stringify(data))};
  return{format:'ift-backup-1',enc:false,data}}
function askSecret(title,sub){return new Promise(res=>{modal(`<h2>${esc(title)}</h2><p class="sub">${esc(sub)}</p><div class="fld"><label for="pw">Passcode</label><input id="pw" type="password" autocomplete="off"></div><div class="acts"><button class="btn" data-act="pwcancel">Cancel</button><button class="btn primary" data-act="pwok">Continue</button></div>`);window.__pw=res;setTimeout(()=>$('#pw')&&$('#pw').focus(),30)})}
async function restoreObj(j){let data;
  if(j&&j.format==='ift-backup-1'){
    if(j.enc){const pw=await askSecret('Encrypted backup','Enter the passcode this backup was made with.');closeModal();if(pw==null)return;const k=await tryKey(pw,j.lock);if(!k){toast('Wrong passcode for this backup');return}data=JSON.parse(await decStr(k,j))}else data=j.data}
  else data=j;
  if(S.tx.length||S.accts.length)mark('restore');applyState(data);S._last=null;S.member='all';booted=true;save();closeModal();render();toast('Backup restored',{undo:1})}
/* Undo: the whole data set as it was before the last big change (an import, a removal, a bulk edit). Kept in memory only. */
let undoS=null;const mark=label=>{undoS={json:snapshot(),label}};
function undo(){if(!undoS)return toast('Nothing to undo');const u=undoS;undoS=null;const m=S.member;applyState(JSON.parse(u.json));S.member=S.members.some(x=>x.id===m)?m:'all';S._last=null;save();closeModal();render();toast('Undone: '+u.label)}
/* ---------- vault ---------- */
const VK={'Credit card':0,'Debit card':0,'Bank account':0,'Demat account':0,'PAN':0,'Aadhaar':0,'PRAN (NPS)':0,'PPF account':0,'Sukanya account':0,'Insurance policy':0,'Mutual fund folio':0,'UPI ID':1,'IFSC':1,'Other':0};
function maskVal(v,kind){if(VK[kind])return v;const ch=[...String(v)],idx=ch.map((c,i)=>/[A-Za-z0-9]/.test(c)?i:-1).filter(i=>i>=0);const keep=new Set(idx.length>4?idx.slice(-4):[]);return ch.map((c,i)=>/[A-Za-z0-9]/.test(c)&&!keep.has(i)?'•':c).join('')}
const REV={};
function vaultView(){
  const items=S.vault.filter(v=>S.member==='all'||v.m===S.member);
  const head=`<div class="sec"><p class="muted">The last 4 characters stay visible. Reveal shows the rest for 15 seconds, Copy copies the full value. Never store a CVV or PIN here.</p><button class="btn sm primary" data-act="vadd">+ Add item</button></div>`;
  if(!items.length)return head+`<div class="card empty"><b>Nothing saved yet</b><p class="muted">Add cards, bank accounts, PAN, Aadhaar, demat, PRAN, policy numbers and UPI IDs for the whole family.</p><button class="btn primary" data-act="vadd">Add the first item</button></div>`;
  const by=S.members.map(m=>[m,items.filter(v=>v.m===m.id)]).filter(x=>x[1].length);
  return head+by.map(([m,list])=>`<div class="card vgrp"><div class="ch"><h2 class="h"><span class="dot" style="--c:${m.color}"></span> ${esc(m.name)}</h2><span class="faint">${plur(list.length,'item')}</span></div>${list.map(vItem).join('')}</div>`).join('')}
function vItem(v){const on=REV[v.id]>Date.now();
  return`<div class="vi" id="v-${v.id}"><div class="vil"><div><b>${esc(v.label)}</b> <span class="tg">${esc(v.kind)}</span></div><div class="vnum ${on?'rev':''}">${esc(on||VK[v.kind]?v.value:maskVal(v.value,v.kind))}</div>${v.note?`<div class="faint">${esc(v.note)}</div>`:''}</div>
  <div class="via">${VK[v.kind]?'':`<button class="btn sm" data-act="vrev" data-id="${v.id}">${on?'Hide':'Reveal'}</button>`}<button class="btn sm" data-act="vcopy" data-id="${v.id}">Copy</button><button class="btn sm" data-act="vedit" data-id="${v.id}">Edit</button></div></div>`}
function vForm(v){v=v||{kind:'Credit card',label:'',value:'',note:'',m:S.member!=='all'?S.member:S.members[0].id};
  modal(`<h2>${v.id?'Edit':'Add'} item</h2><p class="sub">Stored encrypted on this device. Do not enter CVV numbers or PINs.</p><div class="frm">
  <div class="fld"><label for="vk">Type</label>${sel('vk',Object.keys(VK),v.kind)}</div><div class="fld"><label for="vm">Owner</label>${sel('vm',memberOpts(),v.m)}</div>
  <div class="fld full"><label for="vl">Name</label><input id="vl" value="${esc(v.label)}" placeholder="e.g. HDFC Regalia, SBI Savings"></div>
  <div class="fld full"><label for="vv">Number</label><input id="vv" value="${esc(v.value)}" autocomplete="off" spellcheck="false" placeholder="Card, account or ID number"></div>
  <div class="fld full"><label for="vn">Note (optional)</label><input id="vn" value="${esc(v.note||'')}" placeholder="e.g. Expires 08/29, branch, nominee"></div></div>
  <div class="acts">${v.id?`<button class="btn danger" data-act="vdel" data-id="${v.id}">Delete</button>`:''}<span class="grow"></span><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="vsave" data-id="${v.id||''}">Save</button></div>`)}

/* ---------- formatting ---------- */
const nfs={},locOf=c=>c==='INR'?'en-IN':undefined;
/** dec: decimals. c: currency, the home currency unless given. */
function money(n,dec=0,c=S.cur){if(c==='JPY')dec=0;const k=c+dec;const f=nfs[k]||(nfs[k]=new Intl.NumberFormat(locOf(c),{style:'currency',currency:c,minimumFractionDigits:dec,maximumFractionDigits:dec}));return f.format(n)}
const money2=(n,c)=>money(n,2,c);
function compact(n,cu=S.cur){const a=Math.abs(n),s=n<0?'-':'';
  if(cu==='INR'){const u=a>=1e7?[a/1e7,'Cr']:a>=1e5?[a/1e5,'L']:a>=1e3?[a/1e3,'K']:[a,''];return s+'₹'+(+u[0].toFixed(u[0]<10&&u[1]?1:0))+u[1]}
  const f=nfs['c'+cu]||(nfs['c'+cu]=new Intl.NumberFormat(undefined,{style:'currency',currency:cu,notation:'compact',maximumFractionDigits:1}));return f.format(n)}
const sgn=(n,f=money)=>(n<0?'−':'+')+f(Math.abs(n));
const fd=(s,y=true)=>dt(s).toLocaleDateString('en-IN',{day:'numeric',month:'short',...(y?{year:'numeric'}:{})});
/** 1–22 Nov 2026, or 1 Oct – 22 Nov 2026 */
const fspan=(a,b)=>a===b?fd(a):a.slice(0,7)===b.slice(0,7)?`${+a.slice(8)}–${fd(b)}`:`${fd(a,a.slice(0,4)!==b.slice(0,4))} – ${fd(b)}`;
const pc=(a,b)=>b?Math.round(a/b*100):0,plur=(n,w,ws)=>`${n.toLocaleString('en-IN')} ${n===1?w:ws||w+'s'}`;
const today=()=>iso(new Date());
const memOf=id=>S.members.find(m=>m.id===id)||{name:'—',color:'#98A2B3'};
/* Coloured owner tag, shown wherever a row belongs to a family member. */
const ownTag=id=>{const m=memOf(id);return`<span class="tg own" style="--c:${m.color}"><i class="dot" style="--c:${m.color}"></i>${esc(m.name)}</span>`};
const acctOf=id=>S.accts.find(a=>a.id===id)||{name:'Unknown',type:'bank'};

/* ---------- currencies: payments and holdings as seen from the home currency ---------- */
const acur=a=>(a&&a.cur)||S.cur,rate=(c,d)=>E.rateOn(S.rates,c,S.cur,d||today()),toHome=(v,c,d)=>{const r=rate(c,d);return r==null?0:v*r};
const usedCurs=()=>[...new Set([S.cur,...S.accts.map(acur),...S.hold.map(h=>h.cur||S.cur),...Object.keys(S.rates)])];
const curOpts=()=>[...new Set([...usedCurs(),...E.CURS])];
const noRate=()=>[...new Set([...S.accts.filter(a=>!a.closed).map(acur),...S.hold.map(h=>h.cur||S.cur)])].filter(c=>rate(c)==null);
const memo=fn=>{let k0=null,v;return()=>{const k=S._rv+'|'+S.tx.length+'|'+S.hold.length+'|'+S.accts.length+'|'+S.cur;if(k!==k0){v=fn();k0=k}return v}};
/** Every payment with amt in the home currency. Foreign ones are thin copies that remember the original amount (nat) and currency (cu). */
const HTX=memo(()=>{const cu=new Map(S.accts.filter(a=>a.cur&&a.cur!==S.cur).map(a=>[a.id,a.cur]));if(!cu.size)return S.tx;
  return S.tx.map(t=>{const c=cu.get(t.acct);return c?Object.create(t,{amt:{value:Math.round(toHome(t.amt,c,t.d)*100)/100},nat:{value:t.amt},cu:{value:c}}):t})});
const HH=memo(()=>S.hold.map(h=>h.cur&&h.cur!==S.cur?Object.create(h,{value:{value:toHome(h.value,h.cur)},invested:{value:toHome(h.invested,h.cur)},nat:{value:h.value},cu:{value:h.cur}}):h));
/** A payment's own amount, with the home value beside it when the currencies differ. */
const txAmt=t=>`${(t.nat??t.amt)>0?'+':'−'}${money2(Math.abs(t.nat??t.amt),t.cu)}`;
const txSub=t=>[t.cu?(rate(t.cu,t.d)==null?'no rate yet':'≈ '+money(Math.abs(t.amt))):'',t.fx?`${money2(t.fx.a,t.fx.c)} abroad`:''].filter(Boolean).join(' · ');

/* ---------- ranges & metrics ---------- */
const bounds=memo(()=>{let mx='0000',mn='9999';for(const t of S.tx){if(t.d>mx)mx=t.d;if(t.d<mn)mn=t.d}return S.tx.length?{mn,mx}:null});
/* Accounts whose newest statement is still missing. A period that runs past them is not compared with an earlier one. */
const BEHIND=memo(()=>{const b=bounds(),T=new Map(),o={};if(!b)return o;for(const t of HTX())(T.get(t.acct)||T.set(t.acct,[]).get(t.acct)).push(t);for(const m of ['all',...S.members.map(x=>x.id)])o[m]=E.behind(S.accts.filter(a=>m==='all'||a.member===m),T,b.mx);return o});
function getRange(){const b=bounds();if(!b)return null;const r=E.period(S.range,S.off,b.mn,b.mx),l=BEHIND()[S.member];if(l&&l.share>.25&&r.end>addDays(l.d,10)&&r.from<=b.mx){r.late=l;r.prevOk=false}return r}
const lateTxt=l=>`${listN(l.ids.map(i=>acctOf(i).name),2)} ${l.ids.length===1?'stops':'stop'} on ${fd(l.d)}`;
const RANGES=[['m0','Month'],['3m','3 months'],['6m','6 months'],['12m','12 months'],['fy','Financial year'],['5y','5 years'],['10y','10 years'],['all','All time']],PMAIN=['m0','3m','12m','fy','all'];
function fyCount(){const b=bounds();return b?fyStart(+b.mx.slice(0,4),+b.mx.slice(5,7))-fyStart(+b.mn.slice(0,4),+b.mn.slice(5,7))+1:0}
const inMember=t=>S.member==='all'||t.m===S.member;
const base=()=>S.member==='all'?HTX():HTX().filter(inMember);
const within=(a,f,t)=>a.filter(x=>x.d>=f&&x.d<=t);
const sums=E.flows;
/** What the period before is called, in words: the same days when this one is unfinished. */
const prevTxt=rg=>rg.pf?fspan(rg.pf,rg.pt):'';
function byCat(a){const o={};for(const t of a)if(!NONSPEND.has(t.cat))o[t.cat]=(o[t.cat]||0)-t.amt;return Object.entries(o).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1])}
function merchants(a){const o={};for(const t of a)if(!NONSPEND.has(t.cat)&&t.amt<0){const k=mkey(t.desc);const e=o[k]||(o[k]={k,sum:0,n:0,cat:t.cat,last:''});e.sum-=t.amt;e.n++;if(t.d>e.last)e.last=t.d}return Object.values(o).sort((a,b)=>b.sum-a.sum)}
function buckets(rg,a){const to=rg.end,from=rg.from>rg.mn?rg.from:rg.mn,ks=monthKeys(from,to),out=[];
  if(ks.length>30){const f0=fyStart(+from.slice(0,4),+from.slice(5,7)),f1=fyStart(+to.slice(0,4),+to.slice(5,7));for(let fy=f0;fy<=f1;fy++)out.push({label:`FY${String(fy).slice(2)}`,full:fyLabel(fy),from:`${fy}-04-01`,to:`${fy+1}-03-31`,...sums(within(a,`${fy}-04-01`,`${fy+1}-03-31`))});return out}
  if(ks.length>=2){const g={};for(const t of a)(g[t.d.slice(0,7)]||(g[t.d.slice(0,7)]=[])).push(t);ks.forEach((k,i)=>{const [y,m]=k.split('-').map(Number),part=monthEnd(k)>rg.mx;out.push({label:new Date(y,m-1,1).toLocaleDateString('en-IN',{month:'short'})+(m===1||i===0?" '"+String(y).slice(2):''),full:mFull(k)+(part?` (up to ${fd(rg.mx,false)})`:''),part,from:k+'-01',to:monthEnd(k),...sums(g[k]||[])})})}
  else for(let s=from;s<=to;s=addDays(s,7)){const e=addDays(s,6)<to?addDays(s,6):to;out.push({label:fd(s,false),full:fspan(s,e),from:s,to:e,...sums(within(a,s,e))})}
  return out}
/* ---------- charts ---------- */
function nice(v){if(v<=0)return 1;const p=Math.pow(10,Math.floor(Math.log10(v))),f=v/p;return(f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p}
function spark(v,col,w=110,h=34){if(v.length<2)return'<span></span>';const mx=Math.max(...v),mn=Math.min(...v),sp=(mx-mn)||1;
  const pts=v.map((x,i)=>[2+i*(w-4)/(v.length-1),h-4-(x-mn)/sp*(h-8)]);const l=pts.map(p=>p.map(n=>n.toFixed(1)).join(',')).join(' ');const e=pts[pts.length-1];
  return`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polygon points="2,${h} ${l} ${w-2},${h}" fill="${col}" fill-opacity=".14"/><polyline points="${l}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${e[0]}" cy="${e[1]}" r="3" fill="${col}"/></svg>`}
function cashChart(el,B){const W=Math.max(300,el.clientWidth),H=W>560?400:240,m={l:50,r:8,t:12,b:28};
  const mx=Math.max(1,...B.map(b=>Math.max(b.inc,b.sp))),mnv=Math.min(0,...B.map(b=>b.net));const ymax=nice(mx),ymin=mnv<0?-nice(-mnv):0;
  const y=v=>m.t+(H-m.t-m.b)*(1-(v-ymin)/(ymax-ymin));const band=(W-m.l-m.r)/B.length,bw=Math.min(22,band*.26);let s=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Income versus spending by period">`;
  for(let i=0;i<=4;i++){const v=ymin+(ymax-ymin)*i/4;s+=`<line class="grid-l" x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l-8}" y="${y(v)+4}" text-anchor="end">${compact(v)}</text>`}
  const step=Math.ceil(B.length/Math.max(1,Math.floor((W-m.l)/58)));let pts=[];
  B.forEach((b,i)=>{const cx=m.l+band*(i+.5);const hi=Math.max(1,y(0)-y(b.inc)),hs=Math.max(1,y(0)-y(b.sp));
    s+=`<rect class="b-in${b.part?" part":""}" x="${cx-bw-1.5}" y="${y(b.inc)}" width="${bw}" height="${hi}" rx="3"/><rect class="b-out${b.part?" part":""}" x="${cx+1.5}" y="${y(b.sp)}" width="${bw}" height="${hs}" rx="3"/>`;
    pts.push([cx,y(b.net)]);if(i%step===0)s+=`<text x="${cx}" y="${H-8}" text-anchor="middle">${esc(b.label)}</text>`});
  s+=`<polyline points="${pts.map(p=>p.join(',')).join(' ')}" fill="none" class="net-l" stroke-linejoin="round" stroke-linecap="round"/>`;
  pts.forEach(p=>s+=`<circle class="net-d" cx="${p[0]}" cy="${p[1]}" r="${pts.length>16?2:3.2}"/>`);
  B.forEach((b,i)=>{const tip=`<b>${esc(b.full)}</b><br>Income ${money(b.inc)}<br>Spent ${money(b.sp)}<br>Kept ${sgn(b.net)}`;s+=`<rect class="hit" data-act="dates" data-from="${b.from}" data-to="${b.to}" x="${m.l+band*i}" y="${m.t}" width="${band}" height="${H-m.t-m.b}" fill="transparent" data-tip="${esc(tip)}"/>`});
  el.innerHTML=s+'</svg>'}
function donut(el,items,total,center){const R=72,C=2*Math.PI*R;let off=0,s=`<svg width="190" height="190" viewBox="0 0 190 190" role="img" aria-label="Breakdown"><g transform="rotate(-90 95 95)"><circle cx="95" cy="95" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="24"/>`;
  items.forEach(([n,v,c])=>{const len=v/total*C,g=items.length>1?Math.min(3,len*.2):0;s+=`<circle class="seg" data-seg="${esc(n)}" cx="95" cy="95" r="${R}" fill="none" stroke="${c}" stroke-width="24" stroke-dasharray="${Math.max(0,len-g)} ${C-len+g}" stroke-dashoffset="${-off}" data-tip="${esc(`<b>${n}</b><br>${money(v)} · ${pc(v,total)}%`)}"/>`;off+=len});
  el.innerHTML=s+`</g></svg><div class="ctr"><small>${esc(center[0])}</small><b class="num">${esc(center[1])}</b></div>`}

/* ---------- ui helpers ---------- */
let toastT;
function copyText(t,msg){const done=()=>toast(msg||'Copied');const fb=()=>{const ta=document.createElement('textarea');ta.value=t;ta.style.cssText='position:fixed;opacity:0';document.body.appendChild(ta);ta.select();try{document.execCommand('copy');done()}catch(e){toast('Copy was blocked by the browser')}ta.remove()};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(done,fb);else fb()}
/** o.undo adds an Undo button, o.alt [label, action, value] one more, o.busy keeps it open. */
function toast(m,o){o=o||{};const t=$('#toast');t.innerHTML=`<span>${esc(m)}</span>${o.alt?`<button data-act="${o.alt[1]}" data-v="${esc(o.alt[2]||'')}">${esc(o.alt[0])}</button>`:''}${o.undo&&undoS?'<button data-act="undo">Undo</button>':''}`;t.classList.add('on');clearTimeout(toastT);if(!o.busy)toastT=setTimeout(hideToast,o.undo||o.alt?9000:3200)}
const hideToast=()=>$('#toast').classList.remove('on');
function a11yFix(root){root.querySelectorAll('select:not([aria-label]),input:not([type=hidden]):not([aria-label]),textarea:not([aria-label])').forEach(el=>{if(el.labels&&el.labels.length)return;const r=el.closest('.srow,.fld,.lr,td,.tools')||el.parentElement;const t=r&&r.querySelector('.st b,label,small,b');const x=((t&&t.textContent)||el.placeholder||el.title||'').trim();if(x)el.setAttribute('aria-label',x)})}
let mFocus=null;
function modal(html,cls=''){const m=$('#modal'),fresh=m.hidden,sc=m.scrollTop;if(fresh)mFocus=document.activeElement;m.hidden=false;m.innerHTML=`<div class="sheet ${cls}" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;const sh=m.firstElementChild,hh=sh.querySelector('h2,h3');if(hh){hh.id='mtitle';sh.setAttribute('aria-labelledby','mtitle')}else sh.setAttribute('aria-label','Dialog');a11yFix(sh);if(fresh){m.scrollTop=0;sh.focus({preventScroll:true})}else{sh.classList.add('still');m.scrollTop=sc}}
function closeModal(){const m=$('#modal');if(m.hidden)return;m.hidden=true;m.innerHTML='';S.ax=null;if(mFocus&&mFocus.isConnected)mFocus.focus({preventScroll:true});mFocus=null}
/** Keeps the keyboard focus on the same control when a dialog is redrawn. */
function keep(fn){const e=document.activeElement,id=e&&e.id,k=e&&e.dataset&&e.dataset.act?`[data-act="${e.dataset.act}"][data-v="${CSS.escape(e.dataset.v||'')}"]`:'';fn();const n=id?$('#'+CSS.escape(id)):k?$('#modal '+k):null;if(n)n.focus({preventScroll:true})}
const sel=(id,opts,cur,extra='')=>`<select id="${id}" ${extra}>${opts.map(o=>{const [v,l]=Array.isArray(o)?o:[o,o];return`<option value="${esc(v)}" ${String(v)===String(cur)?'selected':''}>${esc(l)}</option>`}).join('')}</select>`;
const memberOpts=()=>S.members.map(m=>[m.id,m.name]);
/* ---------- views ---------- */
const ICON={
upd:'<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
filter:'<path d="M3 5h18M6 12h12M10 19h4"/>',
overview:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
tx:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
cards:'<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20"/>',
inv:'<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
rec:'<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
ana:'<path d="M3 20h18"/><path d="M5 16l4-5 4 3 6-8"/><circle cx="19" cy="6" r="1.3"/>',
gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
bal:'<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8"/><path d="M3 20h18"/>',
up:'<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
vault:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',plus:'<path d="M12 5v14M5 12h14"/>',dots:'<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'};
const svg=(p,s=18)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
Object.assign(ICON,{
bal:'<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8"/><path d="M3 20h18"/>',
data:'<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/><path d="M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
palette:'<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.5-1-2.6 0-.9.7-1.5 1.7-1.5H17a4 4 0 0 0 4-4c0-4.500-4-8.200-9-8.200z"/><path d="M7.500 11h.01M10 7.500h.01M14.500 7.500h.01"/>',
people:'<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20a6.500 6.500 0 0 1 13 0"/><path d="M16 4.800a3.500 3.500 0 0 1 0 6.400M18.500 14.500a6.500 6.500 0 0 1 3 5.500"/>',
coin:'<circle cx="12" cy="12" r="9"/><path d="M9 8h6M9 11h6M9 8c4 0 4 6 0 6l4.500 4"/>',tag:'<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><path d="M8 8h.01"/>',shield:'<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
sync:'<path d="M20 11a8 8 0 0 0-14.300-4L3 10M3 4v6h6"/><path d="M4 13a8 8 0 0 0 14.300 4L21 14M21 20v-6h-6"/>',box:'<rect x="3" y="4" width="18" height="5" rx="1.500"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M12 12v5M9.500 14.500L12 17l2.500-2.500"/>',
wrench:'<path d="M14.500 6.500a4.500 4.500 0 0 0-6 5.700L3 17.700 6.300 21l5.500-5.500a4.500 4.500 0 0 0 5.700-6L14.500 12.500 11.500 9.500z"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
check:'<path d="M5 12.500l4.500 4.500L19 7.500"/>',warn:'<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',left:'<path d="M15 6l-6 6 6 6"/>',right:'<path d="M9 6l6 6-6 6"/>',search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.300-4.300"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>',edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/>',cal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',file:'<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5"/>',paste:'<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3h6v2M9 11h6M9 15h4"/>',flame:'<path d="M12 3c1 4 5 5.500 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 1.500 1.500 2 2 2 0-3-.5-5 1-8z"/>'});
const TABS=[['overview','Overview',ICON.overview,'Summary'],['bal','Accounts',ICON.bal],['inv','Investments',ICON.inv,'Wealth'],['ana','Analytics',ICON.ana],['tx','Transactions',ICON.tx,'Money'],['cards','Cards',ICON.cards],['rec','Recurring',ICON.rec],['vault','Vault',ICON.vault,'Yours'],['up','Data and imports',ICON.data]];
const SETV=['settings','upd'];
const HEAD={overview:['Overview','What came in, what went out and what you have'],bal:['Accounts','What you have and owe, account by account'],tx:['Transactions','Search, filter and correct every payment'],cards:['Cards','What you spent, what you owe and when it is due'],rec:['Recurring','Bills, subscriptions and income that repeat'],inv:['Investments','What you own and what it is worth'],ana:['Analytics','Where your money goes, and what is changing'],vault:['Vault','Card and ID numbers, kept masked'],up:['Data and imports','Add statements, and check that every number is complete']};
/* the data check, for the whole family, worked out once per change */
const HEALTH=memo(()=>{const h=E.health({...S,tx:HTX(),hold:HH()},today(),'all'),nr=noRate();if(nr.length)h.unshift({k:'norate',sev:3,curs:nr});return h});
const unsortedN=memo(()=>HEALTH().filter(x=>x.k==='recv'||x.k==='other').reduce((a,x)=>a+x.n,0));
const mustFix=()=>HEALTH().filter(x=>x.sev>=2);
function renderChrome(){
  const tb=$('#tabs'),mode=SETV.includes(S.view)?'set':'main';
  const btn=(k,l,ic,x)=>`<button data-act="view" data-v="${k}">${svg(ic,18)}<span>${l}</span>${x||''}</button>`;
  if(tb.dataset.ready!==mode){
    tb.innerHTML=mode==='main'?TABS.map(([k,l,ic,g])=>(g?`<div class="navh">${g}</div>`:'')+btn(k,l,ic,k==='up'||k==='tx'?`<em class="nb" id="nb-${k}"></em>`:'')).join('')
      :`<button class="sback" data-act="sback">${svg(ICON.left,18)}<span>Back to app</span></button><div class="sfind">${svg(ICON.search,16)}<input id="sq" type="search" placeholder="Find a setting" aria-label="Find a setting" value="${esc(S.sq||'')}"></div><div id="snav"></div>`;
    tb.dataset.ready=mode;const br=document.querySelector('.top .brand');if(br){const c=br.cloneNode(true);c.classList.add('sidebrand');tb.prepend(c)}}
  if(mode==='set')$('#snav').innerHTML=setNav();
  tb.querySelectorAll('button[data-v]').forEach(b=>{const on=b.dataset.act==='sgo'?S.view==='settings'&&!S.sq&&b.dataset.v===S.sec:b.dataset.v===S.view;on?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')});
  {const n=S.tx.length?mustFix().length:0,e=$('#nb-up');if(e){e.textContent=n||'';e.title=n?plur(n,'thing')+' to check':''}}
  {let ft=$('#sidefoot');if(!ft){ft=document.createElement('div');ft.id='sidefoot';tb.appendChild(ft)}
   const st=!sy.on?['off','Sync is off']:sy.err==='conflict'?['warn','Sync needs your choice']:sy.err?['warn','Sync problem']:['ok',sy.last?'Synced '+agoTxt(sy.last):'Sync is on'],b=bounds(),n=S.tx.length?mustFix().length:0;
   ft.innerHTML=(b&&mode==='main'?`<button class="dcard" data-act="view" data-v="up"><span class="dcr"><i class="sfd ${n?'warn':'ok'}"></i><b>${n?plur(n,'thing')+' to check':'Numbers look complete'}</b></span><small>${BEHIND().all.share>.25?'Statements up to '+fd(BEHIND().all.d):'Data up to '+fd(b.mx)}</small></button>`:'')+`<div class="sfl"><button class="sfrow" data-act="sgo" data-v="sync" title="Open sync settings"><i class="sfd ${st[0]}"></i><span>${st[1]}</span></button>${lockMeta?`<button class="sflock" data-act="locknow" title="Lock now" aria-label="Lock now">${svg(ICON.vault,16)}</button>`:''}</div>`}
  const dk=(k,l,ic)=>`<button class="${S.view===k?'on':''}" data-act="view" data-v="${k}">${svg(ic||ICON[k],20)}<span>${l}</span></button>`;
  $('#dock').innerHTML=dk('overview','Home')+dk('tx','Activity')+`<button class="fab" data-act="add" aria-label="Add a payment">${svg(ICON.plus,24)}</button>`+dk('bal','Accounts')+`<button data-act="more" class="${['cards','rec','up','vault','ana','inv','settings','upd'].includes(S.view)?'on':''}">${svg(ICON.dots,20)}<span>More</span></button>`;
  $('#lockbtn').hidden=!lockMeta;
  const who=!['up','settings','upd'].includes(S.view)&&S.members.length>1,per=['overview','ana','tx','cards'].includes(S.view)&&bounds()&&!(S.view==='ana'&&['years','people'].includes(S.ana));
  {const h=SETV.includes(S.view)?null:HEAD[S.view];$('#ptitle').innerHTML=h?`<h1>${h[0]}</h1><span>${h[1]}</span>`:'<b class="pt">Settings</b>'}
  const rg=per?getRange():null,more=!PMAIN.includes(S.range),canB=rg&&S.range!=='all'&&rg.from>rg.mn;
  $('#bar').innerHTML=(who?`<div class="mem" role="group" aria-label="Family member"><button class="pill" aria-pressed="${S.member==='all'}" data-act="member" data-v="all">Everyone</button>${S.members.map(m=>`<button class="pill" aria-pressed="${S.member===m.id}" data-act="member" data-v="${m.id}"><span class="dot" style="--c:${m.color}"></span>${esc(m.name)}</button>`).join('')}</div>`:'')+
   (rg?`<div class="grow"></div><div class="step"><button class="btn icon sm" data-act="pstep" data-v="1" aria-label="Earlier period" ${canB?'':'disabled'}>${svg(ICON.left,16)}</button><span class="stl"><b>${esc(rg.label)}</b><small>${fspan(rg.from<rg.mn&&S.range==='all'?rg.mn:rg.from,rg.end)}</small></span><button class="btn icon sm" data-act="pstep" data-v="-1" aria-label="Later period" ${S.off>0&&S.range!=='all'?'':'disabled'}>${svg(ICON.right,16)}</button></div>
   <div class="pills" role="group" aria-label="Period">${RANGES.filter(([k])=>PMAIN.includes(k)).map(([k,l])=>`<button class="pill" aria-pressed="${S.range===k}" data-act="range" data-v="${k}">${k==='fy'?'FY':l}</button>`).join('')}</div>
   <select class="fysel ${more?'on':''}" id="fysel" aria-label="More periods"><option value="">More…</option>${RANGES.filter(([k])=>!PMAIN.includes(k)).map(([k,l])=>`<option value="${k}" ${S.range===k?'selected':''}>${l}</option>`).join('')}${Array.from({length:fyCount()},(_,i)=>`<option value="fy|${i}" ${S.range==='fy'&&S.off===i&&i?'selected':''}>${fyLabel(fyStart(+rg.mx.slice(0,4),+rg.mx.slice(5,7))-i)}</option>`).join('')}</select>`:'')}
/* ---------- analytics ---------- */
const CH=[];const cc=n=>CC[n]||'#98A2B3';
function chart(id,fn){CH.push([id,fn])}
function drawCharts(){CH.forEach(([id,fn])=>{const el=document.getElementById(id);if(el){el._W=el.clientWidth;try{fn(el)}catch(e){console.error(e);el.innerHTML='<div class="muted">This chart could not be drawn.</div>'}}})}
function mono(pts){const n=pts.length;if(n<2)return'';const dx=[],m=[],t=[];
  for(let i=0;i<n-1;i++){dx[i]=pts[i+1][0]-pts[i][0];m[i]=dx[i]===0?0:(pts[i+1][1]-pts[i][1])/dx[i]}
  t[0]=m[0];t[n-1]=m[n-2];for(let i=1;i<n-1;i++)t[i]=m[i-1]*m[i]<=0?0:(m[i-1]+m[i])/2;
  for(let i=0;i<n-1;i++){if(m[i]===0){t[i]=t[i+1]=0}else{const a=t[i]/m[i],b=t[i+1]/m[i],h=Math.hypot(a,b);if(h>3){const k=3/h;t[i]=k*a*m[i];t[i+1]=k*b*m[i]}}}
  let d='';for(let i=0;i<n-1;i++){const h=dx[i]/3,x0=pts[i][0],y0=pts[i][1],x1=pts[i+1][0],y1=pts[i+1][1];d+=`C${(x0+h).toFixed(1)},${(y0+t[i]*h).toFixed(1)} ${(x1-h).toFixed(1)},${(y1-t[i+1]*h).toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`}return d}
const mLabel=(y,m)=>new Date(y,m-1,1).toLocaleDateString('en-IN',{month:'short',year:'2-digit'});
const mFull=k=>{const [y,m]=k.split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString('en-IN',{month:'long',year:'numeric'})};
function monthStats(a){const g={};for(const t of a){const k=t.d.slice(0,7);const e=g[k]||(g[k]={inc:0,sp:0,inv:0,recv:0,cats:{}});if(t.cat==='Income')e.inc+=t.amt;else if(t.cat==='Investments')e.inv-=t.amt;else if(t.cat===RECV)e.recv+=t.amt;else if(t.cat!=='Transfers'){e.sp-=t.amt;e.cats[t.cat]=(e.cats[t.cat]||0)-t.amt}}return g}
let MSc=null,MSk='';function MS(){const k=S.tx.length+'|'+S.member+'|'+S._rv;if(MSk!==k){MSc=monthStats(base());MSk=k}return MSc}
function fyTotals(ms){const o={};for(const k in ms){const [y,m]=k.split('-').map(Number),fy=fyStart(y,m),e=o[fy]||(o[fy]={inc:0,sp:0,inv:0,months:Array(12).fill(null),cats:{}});const i=m>=4?m-4:m+8,x=ms[k];e.inc+=x.inc;e.sp+=x.sp;e.inv+=x.inv;e.months[i]=x;for(const c in x.cats)e.cats[c]=(e.cats[c]||0)+x.cats[c]}return o}
function fyComplete(fy){const b=bounds();return b.mn<=`${fy}-04-05`&&b.mx>=`${fy+1}-03-25`}
const seg=(act,opts,cur)=>`<div class="segc">${opts.map(([v,l])=>`<button class="${v===cur?'on':''}" aria-pressed="${v===cur}" data-act="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;
const acard=(cls,title,right,body)=>`<section class="card ${cls}"><div class="ch"><h2 class="h">${title}</h2>${right||''}</div>${body}</section>`;
const ticksX=(keys,W,m)=>{const N=keys.length,band=(W-m.l-m.r)/Math.max(1,N-1);let s='';
  if(N>36){keys.forEach((k,i)=>{if(k.endsWith('-01'))s+=`<text x="${m.l+i*band}" y="${0}" text-anchor="middle" class="xt">${k.slice(0,4)}</text>`})}
  else{const step=Math.ceil(N/Math.max(2,Math.floor((W-m.l-m.r)/66)));keys.forEach((k,i)=>{if(i%step===0){const [y,mo]=k.split('-').map(Number);s+=`<text x="${m.l+i*band}" y="0" text-anchor="middle" class="xt">${mLabel(y,mo)}</text>`}})}
  return s};

/* ---- the data check in words: what is wrong, what it does to your numbers, and the button that fixes it ---- */
const mon=k=>['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+k.slice(5,7)-1]+' '+k.slice(0,4);
const listN=(a,n=3)=>a.slice(0,n).join(', ')+(a.length>n?` and ${a.length-n} more`:'');
function sayCheck(x){const a=x.a&&acctOf(x.a),nm=a&&a.name;
  switch(x.k){
  case'norate':return{t:`No exchange rate for ${x.curs.join(', ')}`,d:'Accounts in this currency count as zero in your totals until you give a rate.',b:'Set the rate',act:'sgo',v:'currency'};
  case'break':return{t:`${nm}: ${money(x.v,0,acur(a))} moved between ${fd(x.from)} and ${fd(x.to)} with no statement`,d:'One statement ends and the next starts on a different balance, so at least one in between is missing. Spending and income for those days are incomplete.',b:'Import it',act:'import'};
  case'gap':return{t:`${nm}: no transactions in ${listN(x.months.map(mon))}`,d:'A month with nothing between two statements usually means a statement is missing. Import it so totals stay right.',b:'Import it',act:'import'};
  case'dup':return{t:`${plur(x.n,'payment')} may be counted twice (${money(x.v)})`,d:'Same account, day and amount, brought in by two different files.',b:'Compare them',act:'dups'};
  case'recv':return{t:`${plur(x.n,'payment')} received that nobody has explained (${money(x.v)})`,d:'Not counted as income until you say so. It could be a friend paying you back, a refund or real income.',b:'Sort them',act:'dtab',v:'sort'};
  case'other':return{t:`${plur(x.n,'transaction')} without a category (${money(x.v)})`,d:'They count as spending, but no chart can say on what. One answer sorts every payment to the same payee.',b:'Sort them',act:'dtab',v:'sort'};
  case'cardpay':return{t:x.cards?`About ${money(x.v)} of card bills has no matching card spending`:`${money(x.v)} of card bills, but no card statement`,d:'Paying a card bill is not spending; what you bought with the card is. Import the card statements of the last 12 months to see where this money went.',b:'Import card statement',act:'import'};
  case'past':return{t:`${plur(x.n,'deposit')} past maturity (${money(x.v)})`,d:`${listN(x.names)}. Still counted in your net worth. Renew the date, or remove it if the money was paid out.`,b:'Review',act:'view',v:'bal'};
  case'nobal':return{t:`${plur(x.n,'account')} without a balance`,d:`${listN(x.accts.map(i=>acctOf(i).name))}. Left out of your net worth.`,b:'Set balance',act:'setbal',id:x.accts[0]};
  case'soon':return{t:`${plur(x.n,'deposit')} maturing within 30 days (${money(x.v)})`,d:x.hs.slice(0,3).map(i=>S.hold.find(h=>h.id===i)).map(h=>`${h.name} on ${fd(h.maturity)}`).join(' · '),b:'Open',act:'view',v:'inv'};
  case'old':return{t:`${plur(x.n,'account')} not updated for more than 45 days`,d:`${listN(x.accts.map(i=>acctOf(i).name))}. Import the latest statement.`,b:'Import',act:'import'}}}
const checkRow=x=>{const c=sayCheck(x);return`<div class="reviewq s${x.sev}"><i class="ckd" aria-hidden="true">${svg(x.sev===1?ICON.info:ICON.warn,16)}</i><div><b>${esc(c.t)}</b><span>${esc(c.d)}</span></div><button class="btn sm" data-act="${c.act}"${c.v?` data-v="${c.v}"`:''}${c.id?` data-id="${c.id}"`:''}>${c.b}</button></div>`};
function attentionCards(){const l=HEALTH().filter(x=>!x.a||S.member==='all'||acctOf(x.a).member===S.member);if(!l.length)return'';const n=3;
  return`<section class="card s12 attn" aria-label="Needs attention"><div class="ch"><div><h2 class="h">Needs attention</h2><div class="cs">Things that make the numbers on this page less complete</div></div>${l.length>n?`<button class="btn sm link" data-act="view" data-v="up">See all ${l.length}</button>`:''}</div>${l.slice(0,n).map(checkRow).join('')}</section>`}
/** What the last import did, until you close it. */
function impBanner(){const l=S._last;if(!l)return'';return`<section class="card done" aria-label="Import result"><i class="ckd" aria-hidden="true">${svg(ICON.check,18)}</i><div class="dnb"><b>${esc(l.t)}</b><span>${l.bits.map(esc).join(' · ')}</span></div><div class="dna">${l.src&&l.added?`<button class="btn sm" data-act="srcview" data-id="${l.src}">See them</button>`:''}${unsortedN()&&l.added?`<button class="btn sm" data-act="dtab" data-v="sort">Sort ${unsortedN()} unsorted</button>`:''}${undoS?'<button class="btn sm" data-act="undo">Undo</button>':''}<button class="btn icon sm" data-act="lastx" aria-label="Close">${svg(ICON.x,15)}</button></div></section>`}
/* ===== People: income, spending and savings rate per person ===== */
/** The same months, by category: who spends on what, and which share of the family's total each person makes up. */
function peopleCats(rows,keys){const from=keys[0]+'-01',cs={},R=rows.map(r=>r.m);for(const t of HTX())if(t.d>=from&&!NONSPEND.has(t.cat)){const e=cs[t.cat]||(cs[t.cat]={t:0});e.t-=t.amt;e[t.m]=(e[t.m]||0)-t.amt}
  const L=Object.entries(cs).filter(x=>x[1].t>0).sort((a,b)=>b[1].t-a[1].t);if(!L.length)return'';
  return`<section class="card s12"><div class="ch"><div><h2 class="h">Who spends on what</h2><div class="cs">The same ${keys.length} months. The bar shows how each category splits between you.</div></div></div><div class="scroll"><table class="tbl"><thead><tr><th>Category</th><th class="wbar"></th>${R.map(m=>`<th class="r"><span class="dot" style="--c:${m.color}"></span> ${esc(m.name)}</th>`).join('')}<th class="r">Together</th></tr></thead><tbody>${L.map(([c,e])=>`<tr><td>${esc(c)}</td><td class="wbar"><span class="split3 sm">${R.map(m=>(e[m.id]||0)>0?`<i style="width:${e[m.id]/e.t*100}%;background:${m.color}"></i>`:'').join('')}</span></td>${R.map(m=>`<td class="r num">${e[m.id]?money(e[m.id]):'<span class="faint">—</span>'}</td>`).join('')}<td class="r num"><b>${money(e.t)}</b></td></tr>`).join('')}</tbody></table></div></section>`}
function anaPeople(rg){const to=rg.end,keys=monthKeys(iso(new Date(+to.slice(0,4),+to.slice(5,7)-6,1)),to).slice(-6);
  const rows=S.members.map(m=>{const ms=monthStats(HTX().filter(t=>t.m===m.id)),sp=keys.map(k=>(ms[k]||{sp:0}).sp),inc=keys.reduce((x,k)=>x+(ms[k]||{inc:0}).inc,0),tot=sp.reduce((x,y)=>x+y,0);
    return{m,sp,inc,tot,rate:inc>0?(inc-tot)/inc*100:null}}).filter(r=>r.tot||r.inc);
  if(!rows.length)return empty('No transactions to compare yet.');
  const mx=Math.max(1,...rows.flatMap(r=>r.sp));
  return`<div class="grid"><section class="card s12"><div class="ch"><div><h2 class="h">By person, last ${keys.length} months</h2><div class="cs">Transfers between your own accounts are left out. Savings rate is income minus spending, as a share of income.</div></div></div><div class="scroll"><table class="tbl"><thead><tr><th>Person</th>${keys.map(k=>`<th class="r">${mon(k).split(' ')[0]}</th>`).join('')}<th class="r">Spent</th><th class="r">Income</th><th class="r">Savings rate</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${ownTag(r.m.id)}</td>${r.sp.map(v=>`<td class="r num" title="${money2(v)}"><span class="mbar" style="--h:${Math.round(v/mx*100)}%"></span>${compact(v)}</td>`).join('')}<td class="r num">${money(r.tot)}</td><td class="r num">${money(r.inc)}</td><td class="r num ${r.rate==null?'faint':r.rate>=0?'in':'out'}">${r.rate==null?'—':r.rate.toFixed(0)+'%'}</td></tr>`).join('')}</tbody></table></div></section>${peopleCats(rows,keys)}</div>`}
function anaView(){const rg=getRange();if(!rg)return empty('Nothing to analyse yet','Import a statement and your trends appear here.');
  const sub=S.ana||'trends',T=[['trends','Trends'],['cats','Categories'],['spree','Sprees'],['patterns','Habits'],['years','Years'],['people','People']].filter(x=>x[0]!=='people'||S.members.length>1);
  return`<div class="segc tabs2" role="group" aria-label="Analytics">${T.map(([v,l])=>`<button class="${v===sub?'on':''}" aria-pressed="${v===sub}" data-act="anasub" data-v="${v}">${l}</button>`).join('')}</div>`+({trends:anaTrends,cats:anaCats,spree:anaSpree,patterns:anaPatterns,years:anaYears,people:anaPeople}[sub]||anaTrends)(rg,within(base(),rg.from,rg.end))}

/* ===== Trends ===== */
const kst=(l,v,d,c='')=>`<div class="card stat s3"><span class="sl">${l}</span><span class="sv num ${c}">${v}</span><span class="ss"><span>${d}</span></span></div>`;
function anaTrends(rg){const ms=MS(),to=rg.end,b=bounds();let from=rg.from>rg.mn?rg.from:rg.mn;/* trend charts need some history: show at least 6 months */{const six=addMonths(to.slice(0,7),-5)+'-01';if(from>six)from=six>rg.mn?six:rg.mn}
  const keys=monthKeys(from,to),full=E.fullMonths(keys,b.mn,b.mx),F=full.length?full:keys,N=F.length,z={inc:0,sp:0,inv:0,recv:0,cats:{}},g=k=>ms[k]||z,sum=f=>F.reduce((a,k)=>a+g(k)[f],0),inc=sum('inc'),sp=sum('sp'),iv=sum('inv'),avgS=sp/N,spv=F.map(k=>g(k).sp),med=E.median(spv),rate=inc>0?(inc-sp)/inc*100:null;
  const nets=F.map(k=>g(k).inc-g(k).sp),bi=nets.indexOf(Math.max(...nets)),wi=spv.indexOf(Math.max(...spv)),sd=Math.sqrt(spv.reduce((a,x)=>a+(x-avgS)**2,0)/N),cv=avgS?sd/avgS*100:0;
  const nw=netWorth(),liquid=nw.cash+HH().filter(inMember).filter(h=>['Stocks','Mutual Funds','FD / RD','Gold'].includes(h.type)).reduce((a,h)=>a+h.value,0),run=med>0?liquid/med:0,half=Math.floor(N/2),e1=half>=2?spv.slice(0,half).reduce((a,x)=>a+x,0)/half:0,e2=half>=2?spv.slice(-half).reduce((a,x)=>a+x,0)/half:0,ch=e1?(e2-e1)/e1*100:null,fc=forecast();
  /* which category moved the average */
  const cs=(ks,c)=>ks.reduce((a,k)=>a+(g(k).cats[c]||0),0)/Math.max(1,ks.length),A=half>=2?[...new Set(F.flatMap(k=>Object.keys(g(k).cats)))].map(c=>[c,cs(F.slice(-half),c)-cs(F.slice(0,half),c)]).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])):[];
  chart('ch-stream',el=>streamChart(el,keys,ms,S.stream||'stack'));chart('ch-cum',el=>cumChart(el,keys,ms));chart('ch-rate',el=>rateChart(el,keys,ms));
  const mL=k=>mLabel(...k.split('-').map(Number)),say=[ch!=null&&Math.abs(ch)>=5?`Spending is <b>${ch>0?'rising':'falling'}</b>: the last ${half} months average ${money(e2)}, against ${money(e1)} in the ${half} months at the start (${sgn(ch,x=>x.toFixed(0)+'%')}).`:ch!=null?`Spending is <b>steady</b>, around ${money(med)} a month.`:'',A[0]&&ch!=null&&Math.abs(ch)>=5?`<b>${esc(A[0][0])}</b> moved most, ${sgn(A[0][1])} a month${A[1]?`, then ${esc(A[1][0])} (${sgn(A[1][1])})`:''}.`:'',`<b>${mFull(F[wi])}</b> cost most (${money(spv[wi])}) and <b>${mFull(F[bi])}</b> was your best month (${sgn(nets[bi])} kept).`,iv>0&&inc>0?`You invested ${money(iv/N)} a month, ${pc(iv,inc)}% of income.`:''].filter(Boolean);
  return`<div class="grid">${kst('A usual month costs',money(med),`middle of ${N} whole month${N>1?'s':''}, ${money(avgS)} on average`)}${kst('You keep',rate==null?'—':rate.toFixed(0)+'%',rate==null?'no income in this period':`${money((inc-sp)/N)} a month. ${rate>=30?'Strong':rate>=15?'Healthy':rate>=0?'Tight':'More goes out than in'}`,rate==null?'':rate>=15?'in':rate<0?'out':'')}${kst('Month to month',cv<15?'Very steady':cv<30?'Fairly steady':'Up and down',`usually within ${money(sd)} of the average`)}${kst('You could live on',run?(run>=24?(run/12).toFixed(1)+' years':run.toFixed(1)+' months'):'—',run?`${compact(liquid)} in the bank and easy to sell, at your usual month`:'add balances to see this')}
  <section class="card s12 words"><h2 class="h">What stands out</h2><ul>${say.map(x=>`<li>${x}</li>`).join('')}</ul><p class="faint">Averages use whole months only${keys.length>N?`, so ${mFull(keys[keys.length-1])} is left out until it is complete`:''}.</p></section>
  ${acard('s12','Spending by category over time',seg('streammode',[['stack','Stacked'],['stream','Flow'],['pct','Share']],S.stream||'stack'),'<div id="ch-stream" class="chart"></div><div id="ch-stream-l" class="legend"></div>')}
  ${acard('s6','Kept and invested, added up','<span class="legend"><span><i class="acc"></i>Kept as cash</span><span><i class="in"></i>Invested</span></span>','<div id="ch-cum" class="chart"></div>')}
  ${acard('s6','Share of income you keep','<span class="legend"><span><i class="in"></i>Month</span><span><i class="acc"></i>6-month average</span></span>','<div id="ch-rate" class="chart"></div>')}
  ${fc?acard('s12','If nothing changes, the next 3 months','<span class="faint">From your recent months and the same months last year</span>',`<div class="outlook">${fc.map(o=>`<div class="ol"><span class="sl">${o.label}</span><b class="num ${o.net>=0?'in':'out'}">${sgn(o.net)}</b><small>${compact(o.inc)} in · ${compact(o.sp)} out</small></div>`).join('')}</div>`):''}</div>`}

/* ===== Sprees: short bursts far above normal, and what sits above your usual month ===== */
function anaSpree(rg,cur){const all=base(),b=bounds(),L=E.sprees(all,rg.from,rg.end),over=L.reduce((a,x)=>a+x.over,0),mo=rg.end.slice(0,7),V=E.versusUsual(all,mo,b.mn,b.mx),free=cur.filter(t=>t.amt<0&&!NONSPEND.has(t.cat)&&!E.FIXED.has(t.cat)),fs=free.reduce((a,t)=>a-t.amt,0),we=free.filter(t=>[0,6].includes(dt(t.d).getDay())).reduce((a,t)=>a-t.amt,0),wp=fs?we/fs*100:0;
  const who={},cats={};for(const s of L){s.who.forEach(([k,v])=>who[k]=(who[k]||0)+v);s.cats.forEach(([k,v])=>cats[k]=(cats[k]||0)+v)}const tw=Object.entries(who).sort((a,b)=>b[1]-a[1]),tc=Object.entries(cats).sort((a,b)=>b[1]-a[1]);
  const small=free.filter(t=>-t.amt<=(S.cur==='INR'?500:10)),sv=small.reduce((a,t)=>a-t.amt,0),days=Math.max(1,daysBetween(rg.from>rg.mn?rg.from:rg.mn,rg.end)+1);
  /* payees you go back to more than before */
  const cnt=a=>{const o={};for(const t of a)if(t.amt<0&&!NONSPEND.has(t.cat)&&!E.FIXED.has(t.cat)){const k=mkey(t.desc),e=o[k]||(o[k]={n:0,v:0,cat:t.cat});e.n++;e.v-=t.amt}return o},c1=cnt(cur),c0=rg.prevOk?cnt(within(all,rg.pf,rg.pt)):null,hab=Object.entries(c1).map(([k,e])=>({k,...e,p:c0&&c0[k]?c0[k].n:0,pv:c0&&c0[k]?c0[k].v:0})).filter(x=>x.n>=3).sort((a,b)=>c0?(b.v-b.pv)-(a.v-a.pv):b.v-a.v).slice(0,8);
  const vr=V?V.rows.filter(r=>r.now>r.usual*V.share).slice(0,10):[],vmx=Math.max(1,...vr.map(r=>Math.max(r.now,r.hi)));
  return`<div class="grid">${kst('Spending sprees',String(L.length),L.length?`${money(over)} above your normal days`:'none in this period')}${kst('Spending by choice',money(fs),`${money(fs/days)} a day, leaving out rent, loans, tax and bills`)}${kst('On weekends',wp.toFixed(0)+'%',wp>38?'more than the 29% two days would take':wp<22?'less than the 29% two days would take':'about what two days out of seven would take')}${kst('Small payments',money(sv),`${plur(small.length,'payment')} of ${money(S.cur==='INR'?500:10)} or less`)}
  <section class="card s12"><div class="ch"><div><h2 class="h">Your sprees</h2><div class="cs">Days when you spent at least 2.5 times your normal, bills left out. Click one to see its payments.</div></div></div>${L.length?`<div class="sprl">${L.slice(0,12).map(s=>`<button class="spr" data-act="dates" data-from="${s.from}" data-to="${s.to}"><span class="spd"><b>${fspan(s.from,s.to)}</b><small>${plur(s.days,'day')} · ${plur(s.n,'payment')}</small></span><span class="spb"><span class="spx"><i style="width:${Math.min(100,s.usual/s.total*100)}%"></i><u style="width:${Math.max(0,100-s.usual/s.total*100)}%"></u></span><small>${s.cats.slice(0,3).map(([c,v])=>`<span><i class="dot" style="--c:${CC[c]}"></i>${esc(c)} ${compact(v)}</span>`).join('')}<span class="faint">most at ${esc(pretty(s.who[0][0]))}</span></small></span><span class="spv"><b class="num">${money(s.total)}</b><small>${s.x>=10?'over 10':s.x.toFixed(1)}× your normal ${compact(s.usual)}</small></span></button>`).join('')}</div>${tw.length?`<p class="spnote2">Across all of them most went to <b>${esc(tc[0][0])}</b> (${money(tc[0][1])})${tw[0]?`, and the payee you spent most with was <b>${esc(pretty(tw[0][0]))}</b> (${money(tw[0][1])})`:''}.</p>`:''}`:'<p class="muted">No day stands far above the others. Pick a longer period to look further back.</p>'}</section>
  ${V?`<section class="card s6"><div class="ch"><div><h2 class="h">Above your usual ${V.partial?'pace':'month'}</h2><div class="cs">${mFull(V.month)}${V.partial?` up to ${fd(b.mx,false)}`:''} against the middle of the ${V.n} months before. The band is your normal range.</div></div></div><div class="rows">${vr.map(r=>`<button class="crow" data-act="catm" data-v="${esc(r.c)}" data-m="${V.month}"><span class="dot" style="--c:${CC[r.c]}"></span><span class="nm">${esc(r.c)}</span><span class="num">${money(r.now)}</span><span class="cbar band" style="--c:${CC[r.c]}"><s style="left:${Math.max(0,r.lo)/vmx*100}%;width:${(r.hi-Math.max(0,r.lo))/vmx*100}%"></s><i style="width:${r.now/vmx*100}%"></i><u style="left:${r.usual/vmx*100}%"></u></span><small>${r.usual?`usually ${money(r.usual)} for the whole month`:'you do not usually spend on this'}${V.partial&&r.usual?r.now>r.usual?` · already ${compact(r.now-r.usual)} over`:' · ahead of pace':r.usual?` · ${compact(r.now-r.usual)} over`:''}</small></button>`).join('')||'<p class="muted">Nothing is above your usual. Well done.</p>'}</div></section>`:''}
  <section class="card ${V?'s6':'s12'}"><div class="ch"><div><h2 class="h">${c0?'Places you go more':'Places you go often'}</h2><div class="cs">${c0?`Payments and money compared with ${prevTxt(rg)}`:'Three or more payments in this period'}</div></div></div><div class="rows">${hab.map(h=>`<button class="lr lb" data-act="payee" data-v="${esc(h.k)}"><span class="lm"><b class="ln"><span class="dot" style="--c:${CC[h.cat]}"></span> ${esc(pretty(h.k))}</b><span class="lsub">${plur(h.n,'time')}${c0?` · before: ${h.p||'none'}`:''} · ${money(h.v/h.n)} each time</span></span><span class="num">${money(h.v)}${c0?`<small class="${h.v>h.pv?'out':'in'}">${sgn(h.v-h.pv,compact)}</small>`:''}</span></button>`).join('')||'<p class="muted">No payee with three or more payments.</p>'}</div></section></div>`}
function forecast(){const ms=MS(),b=bounds();let keys=Object.keys(ms).sort();if(keys.length<4)return null;
  if(monthEnd(keys[keys.length-1])>addDays(b.mx,2))keys.pop();if(keys.length<4)return null;
  const get=(k,f)=>ms[k]?ms[k][f]:0,avg=(a,f)=>a.length?a.reduce((x,k)=>x+get(k,f),0)/a.length:0,l3=keys.slice(-3),p3=keys.slice(-6,-3),out=[];
  let [y,m]=keys[keys.length-1].split('-').map(Number);
  for(let i=1;i<=3;i++){m++;if(m>12){m=1;y++}const o={label:mLabel(y,m)},prev=`${y-1}-${pad(m)}`;
    for(const f of['inc','sp']){const bs=.6*avg(l3,f)+.4*(p3.length?avg(p3,f):avg(l3,f));o[f]=ms[prev]?.7*bs+.3*get(prev,f):bs}o.net=o.inc-o.sp;out.push(o)}
  return out}
function streamChart(el,keys,ms,mode){const W=Math.max(320,el.clientWidth),H=370,m={l:mode==='stream'?14:54,r:14,t:14,b:30},N=keys.length;
  if(N<2){el.innerHTML='<div class="muted" style="padding:30px 0">Pick a range of at least two months to see the flow.</div>';return}
  const tot={};keys.forEach(k=>{const e=ms[k];if(e)for(const c in e.cats)tot[c]=(tot[c]||0)+Math.max(0,e.cats[c])});
  const all=Object.entries(tot).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).map(x=>x[0]),top=all.slice(0,8),rest=all.slice(8),names=[...top];if(rest.length)names.push('Other categories');
  let vals=names.map(n=>keys.map(k=>{const e=ms[k];if(!e)return 0;return n==='Other categories'?rest.reduce((a,c)=>a+Math.max(0,e.cats[c]||0),0):Math.max(0,e.cats[n]||0)}));
  const sumAt=i=>vals.reduce((a,v)=>a+v[i],0),totals=keys.map((_,i)=>sumAt(i));
  if(mode==='pct')vals=vals.map(v=>v.map((x,i)=>totals[i]?x/totals[i]*100:0));
  const baseL=keys.map((_,i)=>mode==='stream'?-sumAt(i)/2:0),lo=[],up=[];let cum=baseL.slice();
  vals.forEach(v=>{lo.push(cum.slice());cum=cum.map((c,i)=>c+v[i]);up.push(cum.slice())});
  const maxTop=Math.max(...cum,1),minBase=Math.min(...baseL,0);let ymin,ymax;
  if(mode==='pct'){ymin=0;ymax=100}else if(mode==='stream'){ymax=maxTop*1.06;ymin=minBase*1.06}else{ymin=0;ymax=nice(maxTop)}
  const x=i=>m.l+i*(W-m.l-m.r)/(N-1),y=v=>m.t+(H-m.t-m.b)*(1-(v-ymin)/(ymax-ymin)),id='sg'+uid();
  let s=`<svg class="reveal" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Spending by category over time"><defs>${names.map((n,j)=>{const c=n==='Other categories'?'#98A2B3':cc(n);return`<linearGradient id="${id}${j}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".88"/><stop offset="1" stop-color="${c}" stop-opacity=".78"/></linearGradient>`}).join('')}</defs>`;
  if(mode!=='stream'){for(let i=0;i<=4;i++){const v=ymin+(ymax-ymin)*i/4;s+=`<line class="grid-l" x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l-8}" y="${y(v)+4}" text-anchor="end">${mode==='pct'?Math.round(v)+'%':compact(v)}</text>`}}
  for(let j=names.length-1;j>=0;j--){const U=keys.map((_,i)=>[x(i),y(up[j][i])]),L=keys.map((_,i)=>[x(i),y(lo[j][i])]);
    s+=`<path d="M${U[0][0]},${U[0][1]}${mono(U)}L${L[N-1][0]},${L[N-1][1]}${mono(L.slice().reverse())}Z" fill="url(#${id}${j})" stroke="var(--surface)" stroke-width=".8" stroke-linejoin="round"/>`}
  s+=`<g transform="translate(0,${H-9})">${ticksX(keys,W,m)}</g><line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H-m.b}"/>`;
  const band=(W-m.l-m.r)/(N-1);keys.forEach((k,i)=>{const rows=names.map((n,j)=>[n,vals[j][i],j]).filter(r=>r[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,7);
    const tip=`<b>${mFull(k)}</b><br>`+rows.map(r=>`<span style="color:${r[0]==='Other categories'?'#98A2B3':cc(r[0])}">●</span> ${esc(r[0])} ${mode==='pct'?r[1].toFixed(0)+'%':compact(r[1])}`).join('<br>')+`<br><b>Total ${money(totals[i])}</b>`;
    s+=`<rect class="hit" data-x="${x(i)}" x="${x(i)-band/2}" y="${m.t}" width="${band}" height="${H-m.t-m.b}" fill="transparent" data-tip="${esc(tip)}"/>`});
  el.innerHTML=s+'</svg>';
  const lg=document.getElementById('ch-stream-l');if(lg)lg.innerHTML=names.map(n=>`<span><i style="background:${n==='Other categories'?'#98A2B3':cc(n)}"></i>${esc(n)}</span>`).join('')}
function cumChart(el,keys,ms){const W=Math.max(300,el.clientWidth),H=280,m={l:54,r:12,t:12,b:30},N=keys.length;if(N<2){el.innerHTML='<div class="muted" style="padding:30px 0">Needs two or more months.</div>';return}
  let a=0,b=0;const A=[],B=[];keys.forEach(k=>{const e=ms[k]||{inc:0,sp:0,inv:0};a+=e.inc-e.sp-e.inv;b+=e.inv;A.push(a);B.push(b)});
  const hi=Math.max(...A,...B,1),lo=Math.min(0,...A,...B),ymax=nice(hi),ymin=lo<0?-nice(-lo):0,x=i=>m.l+i*(W-m.l-m.r)/(N-1),y=v=>m.t+(H-m.t-m.b)*(1-(v-ymin)/(ymax-ymin)),id='cg'+uid();
  let s=`<svg class="reveal" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".38"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>`;
  for(let i=0;i<=4;i++){const v=ymin+(ymax-ymin)*i/4;s+=`<line class="grid-l" x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l-8}" y="${y(v)+4}" text-anchor="end">${compact(v)}</text>`}
  const PA=A.map((v,i)=>[x(i),y(v)]),PB=B.map((v,i)=>[x(i),y(v)]);
  s+=`<path d="M${PA[0][0]},${y(0)}L${PA[0][0]},${PA[0][1]}${mono(PA)}L${PA[N-1][0]},${y(0)}Z" fill="url(#${id})"/><path d="M${PA[0][0]},${PA[0][1]}${mono(PA)}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/><path d="M${PB[0][0]},${PB[0][1]}${mono(PB)}" fill="none" stroke="var(--in)" stroke-width="2.4" stroke-linecap="round"/>`;
  s+=`<g transform="translate(0,${H-9})">${ticksX(keys,W,m)}</g><line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H-m.b}"/>`;
  const band=(W-m.l-m.r)/(N-1);keys.forEach((k,i)=>{s+=`<rect class="hit" data-x="${x(i)}" x="${x(i)-band/2}" y="${m.t}" width="${band}" height="${H-m.t-m.b}" fill="transparent" data-tip="${esc(`<b>${mFull(k)}</b><br>Kept as cash to date ${money(A[i])}<br>Invested to date ${money(B[i])}`)}"/>`});
  el.innerHTML=s+'</svg>'}
function rateChart(el,keys,ms){const W=Math.max(300,el.clientWidth),H=280,m={l:44,r:12,t:12,b:30},N=keys.length;if(N<2){el.innerHTML='<div class="muted" style="padding:30px 0">Needs two or more months.</div>';return}
  const R=keys.map(k=>{const e=ms[k];return e&&e.inc>0?clamp((e.inc-e.sp)/e.inc*100)*1-(((e.inc-e.sp)/e.inc*100)<0?clamp(-(e.inc-e.sp)/e.inc*100)*2:0):null}),MA=R.map((_,i)=>{const w=R.slice(Math.max(0,i-5),i+1).filter(v=>v!=null);return w.length?w.reduce((a,v)=>a+v,0)/w.length:null});
  const x=i=>m.l+(i+.5)*(W-m.l-m.r)/N,y=v=>m.t+(H-m.t-m.b)*(1-(v+100)/200),band=(W-m.l-m.r)/N,bw=Math.max(2,Math.min(22,band*.62));
  let s=`<svg class="reveal" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  [-100,-50,0,50,100].forEach(v=>{s+=`<line class="grid-l" x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}" ${v===0?'style="stroke:var(--faint)"':''}/><text x="${m.l-8}" y="${y(v)+4}" text-anchor="end">${v}%</text>`});
  R.forEach((v,i)=>{if(v==null)return;const h=Math.max(1.5,Math.abs(y(v)-y(0)));s+=`<rect class="${v>=0?'b-in':'b-out'}" x="${x(i)-bw/2}" y="${v>=0?y(v):y(0)}" width="${bw}" height="${h}" rx="3" style="animation-delay:${i*8}ms"/>`});
  const pts=MA.map((v,i)=>v==null?null:[x(i),y(v)]).filter(Boolean);if(pts.length>1)s+=`<path d="M${pts[0][0]},${pts[0][1]}${mono(pts)}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/>`;
  const keys2=keys.map(k=>k);s+=`<g transform="translate(0,${H-9})">${ticksX(keys2,W,{l:m.l+band/2,r:m.r+band/2})}</g><line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H-m.b}"/>`;
  keys.forEach((k,i)=>{const e=ms[k]||{inc:0,sp:0};const r=e.inc>0?(e.inc-e.sp)/e.inc*100:null;s+=`<rect class="hit" data-x="${x(i)}" x="${x(i)-band/2}" y="${m.t}" width="${band}" height="${H-m.t-m.b}" fill="transparent" data-tip="${esc(`<b>${mFull(k)}</b><br>${r==null?'No income':'Savings rate '+r.toFixed(0)+'%'}<br>Income ${money(e.inc)}<br>Spent ${money(e.sp)}`)}"/>`});
  el.innerHTML=s+'</svg>'}

/* ===== Categories ===== */
function anaCats(rg,cur){if(!cur.length)return empty('Nothing in this period','Pick another period above.');chart('ch-sank',el=>sankey(el,cur));chart('ch-tree',el=>treemap(el,cur));
  const prv=rg.prevOk?within(base(),rg.pf,rg.pt):[],pm=Object.fromEntries(byCat(prv)),cm=Object.fromEntries(byCat(cur));
  const mv=[...new Set([...Object.keys(cm),...Object.keys(pm)])].map(n=>({n,d:(cm[n]||0)-(pm[n]||0),c:cm[n]||0,p:pm[n]||0})).filter(x=>Math.abs(x.d)>=1).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d)).slice(0,8),mx=Math.max(...mv.map(x=>Math.abs(x.d)),1);
  const ft=fyTotals(MS()),fys=Object.keys(ft).map(Number).sort((a,b)=>a-b),done=fys.filter(fyComplete),latest=fys[fys.length-1];
  const cats=[...new Set(fys.flatMap(f=>Object.keys(ft[f].cats)))].filter(c=>!NONSPEND.has(c)).sort((a,b)=>(ft[latest].cats[b]||0)-(ft[latest].cats[a]||0));
  const rows=cats.map(c=>{const ser=fys.map(f=>Math.max(0,ft[f].cats[c]||0)),last=ser[ser.length-1],prev=ser[ser.length-2];let cg=null;if(done.length>=2){const a=ft[done[0]].cats[c]||0,z=ft[done[done.length-1]].cats[c]||0;if(a>0&&z>0)cg=(Math.pow(z/a,1/(done.length-1))-1)*100}
    return`<tr><td><b><span class="dot" style="--c:${cc(c)}"></span> ${esc(c)}</b></td><td>${spark(ser,cc(c))}</td><td class="r num">${money(last)}</td><td class="r num">${prev&&fyComplete(latest)?dChip(last,prev,true):'—'}</td><td class="r num ${cg==null?'faint':cg>8?'out':cg<0?'in':''}">${cg==null?'—':(cg>=0?'+':'')+cg.toFixed(1)+'%'}</td></tr>`}).join('');
  return`<div class="grid">${acard('s12','From income to where it went','<span class="faint">Hover a band for the exact amount</span>','<div id="ch-sank" class="chart"></div>')}
  ${acard('s7','Who you paid','<span class="faint">Bigger tile, more money. Click one to see its payments</span>','<div id="ch-tree" class="chart tree"></div>')}
  ${acard('s5','What changed',rg.prevOk?`<span class="faint">against ${prevTxt(rg)}</span>`:'',`<div class="rows">${!rg.prevOk?'<div class="muted">'+(rg.late?lateTxt(rg.late)+'. Import the latest statements to compare.':'There is no complete earlier period to compare with. Pick a shorter one.')+'</div>':mv.map(x=>`<button class="crow" data-act="cat" data-v="${esc(x.n)}"><span class="dot" style="--c:${cc(x.n)}"></span><span class="nm">${esc(x.n)}</span><span class="num ${x.d>0?'out':'in'}">${sgn(x.d,compact)}</span><span class="cbar" style="--c:${x.d>0?'var(--out)':'var(--in)'}"><i style="width:${Math.abs(x.d)/mx*100}%"></i></span><small>${compact(x.p)} before, ${compact(x.c)} now</small></button>`).join('')||'<div class="muted">Not enough data.</div>'}</div>`)}
  ${acard('s12','Category growth by financial year',done.length<2?'<span class="faint">Growth rate needs two full years</span>':`<span class="faint">Growth is the yearly rate across ${done.length} full years</span>`,`<div class="scroll"><table class="tbl"><thead><tr><th>Category</th><th>Trend</th><th class="r">${fyLabel(latest)}${fyComplete(latest)?'':' so far'}</th><th class="r">vs last year</th><th class="r">Growth a year</th></tr></thead><tbody>${rows}</tbody></table></div>`)}</div>`}
function sankey(el,cur){const c=sums(cur),spend=Object.entries(Object.fromEntries(byCat(cur))).sort((a,b)=>b[1]-a[1]),inv=-cur.filter(t=>t.cat==='Investments').reduce((a,t)=>a+t.amt,0);
  const R=spend.slice(0,8).map(([n,v])=>({n,v,c:cc(n)})),rest=spend.slice(8).reduce((a,x)=>a+x[1],0);if(rest>0)R.push({n:'Other categories',v:rest,c:'#98A2B3'});if(inv>0)R.push({n:'Investments',v:inv,c:CC.Investments});
  const saved=c.inc-c.sp-Math.max(0,inv);if(saved>0)R.push({n:'Left over',v:saved,c:'#14A870'});
  if(c.recv>0&&c.inc<c.sp+Math.max(0,inv))R._r=Math.min(c.recv,c.sp+Math.max(0,inv)-c.inc);const total=R.reduce((a,x)=>a+x.v,0);if(!total){el.innerHTML='<div class="muted" style="padding:30px 0">No spending in this period.</div>';return}
  const L=[];if(c.inc>0)L.push({n:'Income',v:Math.min(c.inc,total),c:'var(--accent)'});const def=total-L.reduce((a,x)=>a+x.v,0);if(R._r)L.push({n:'Received',v:R._r,c:CC[RECV]});if(def-(R._r||0)>0.5)L.push({n:'From savings',v:def-(R._r||0),c:'#E8B72E'});
  const W=Math.max(340,el.clientWidth),narrow=W<560,ml=narrow?64:120,mr=narrow?112:200,nw=14,pad=10,gap=8,H=Math.max(300,R.length*38+pad*2),scale=(H-pad*2-gap*(R.length-1))/total,xl=ml,xr=W-mr,xm=(xl+xr)/2;
  let ry=pad;const rpos=R.map(r=>{const o={...r,y:ry,h:r.v*scale};ry+=o.h+gap;return o});
  const lh=L.reduce((a,x)=>a+x.v*scale,0)+gap*(L.length-1);let ly=pad+((ry-gap-pad)-lh)/2;const lpos=L.map(l=>{const o={...l,y:ly,h:l.v*scale,cur:ly};ly+=o.h+gap;return o});
  const id='sk'+uid();let s=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Income flow to spending categories"><defs>`;
  rpos.forEach((r,i)=>{lpos.forEach((l,j)=>{s+=`<linearGradient id="${id}${i}_${j}" x1="0" x2="1"><stop offset="0" style="stop-color:${l.c}"/><stop offset="1" stop-color="${r.c}"/></linearGradient>`})});s+='</defs>';
  let band='',li=0,rc=0;rpos.forEach((r,i)=>{let remain=r.v,ry0=r.y;while(remain>1e-6&&li<lpos.length){const l=lpos[li],avail=(l.y+l.h)-l.cur,take=Math.min(remain*scale,avail),h=take;const y0=l.cur,y1=ry0;
      band+=`<path class="band" style="animation-delay:${i*70}ms" fill="url(#${id}${i}_${li})" d="M${xl+nw},${y0}C${xm},${y0} ${xm},${y1} ${xr},${y1}L${xr},${y1+h}C${xm},${y1+h} ${xm},${y0+h} ${xl+nw},${y0+h}Z" data-tip="${esc(`<b>${l.n} → ${r.n}</b><br>${money(take/scale)}<br>${pc(take/scale,total)}% of the flow`)}"/>`;
      l.cur+=take;ry0+=take;remain-=take/scale;if(l.cur>=l.y+l.h-1e-6)li++}});
  s+=band;lpos.forEach(l=>{s+=`<rect x="${xl}" y="${l.y}" width="${nw}" height="${l.h}" rx="4" style="fill:${l.c}"/><text x="${xl-8}" y="${l.y+l.h/2-2}" text-anchor="end" style="fill:var(--fg);font-weight:600;font-size:12.5px">${l.n}</text><text x="${xl-8}" y="${l.y+l.h/2+13}" text-anchor="end">${compact(l.v)}</text>`});
  let lt=-99;rpos.forEach(r=>{const ty=Math.max(lt+15,r.y+Math.max(2,r.h)/2+(r.h>26?-2:4));lt=ty+(r.h>26?14:0);s+=`<rect x="${xr}" y="${r.y}" width="${nw}" height="${Math.max(2,r.h)}" rx="4" fill="${r.c}"/><text x="${xr+nw+8}" y="${ty}" style="fill:var(--fg);font-weight:600;font-size:12.5px">${esc(r.n)}</text>${r.h>26?`<text x="${xr+nw+8}" y="${ty+15}">${compact(r.v)} · ${pc(r.v,total)}%</text>`:''}`});
  el.innerHTML=s+'</svg>'}
function squarify(items,x,y,w,h){const total=items.reduce((a,i)=>a+i.v,0),k=w*h/total;let rest=items.map(i=>({...i,a:i.v*k})),X=x,Y=y,W=w,H=h;const out=[];
  const worst=(row,side)=>{const s=row.reduce((a,r)=>a+r.a,0),mx=Math.max(...row.map(r=>r.a)),mn=Math.min(...row.map(r=>r.a));return Math.max(side*side*mx/(s*s),s*s/(side*side*mn))};
  while(rest.length){const side=Math.min(W,H);let row=[rest[0]],i=1;while(i<rest.length&&worst(row.concat(rest[i]),side)<=worst(row,side)){row.push(rest[i]);i++}
    const s=row.reduce((a,r)=>a+r.a,0);
    if(W>=H){const cw=s/H;let yy=Y;for(const r of row){const rh=r.a/cw;out.push({...r,x:X,y:yy,w:cw,h:rh});yy+=rh}X+=cw;W-=cw}
    else{const ch=s/W;let xx=X;for(const r of row){const rw=r.a/ch;out.push({...r,x:xx,y:Y,w:rw,h:ch});xx+=rw}Y+=ch;H-=ch}
    rest=rest.slice(row.length)}
  return out}
function treemap(el,cur){const ms=merchants(cur).slice(0,36);if(!ms.length){el.innerHTML='<div class="muted" style="padding:30px 0">No spending in this period.</div>';return}
  const W=el.clientWidth,H=el.clientHeight||380,tiles=squarify(ms.map(m=>({v:m.sum,k:m.k,cat:m.cat,n:m.n})),0,0,W,H),tot=ms.reduce((a,m)=>a+m.sum,0);
  el.style.position='relative';el.innerHTML=tiles.map((t,i)=>`<button class="tm" data-act="payee" data-v="${esc(t.k)}" ${t.w>74&&t.h>40?'':`aria-label="${esc(pretty(t.k))} ${money(t.v)}"`} style="left:${t.x+2}px;top:${t.y+2}px;width:${Math.max(0,t.w-4)}px;height:${Math.max(0,t.h-4)}px;--c:${cc(t.cat)||'#98A2B3'};animation-delay:${i*22}ms" data-tip="${esc(`<b>${pretty(t.k)}</b><br>${esc(t.cat)}<br>${money(t.v)} · ${t.n} payment${t.n>1?'s':''}<br>${pc(t.v,tot)}% of this view`)}">${t.w>74&&t.h>40?`<b>${esc(pretty(t.k))}</b><span class="num">${compact(t.v)}</span>`:''}</button>`).join('')}

/* ===== Patterns ===== */
function anaPatterns(rg,cur){const all=base(),years=[...new Set(all.map(t=>t.d.slice(0,4)))].sort(),yr=years.includes(S.calYear)?S.calYear:years[years.length-1];
  chart('ch-cal',el=>calendar(el,yr));chart('ch-dom',el=>domChart(el,cur,rg));
  const sp=cur.filter(t=>!NONSPEND.has(t.cat)&&t.amt<0),totSp=sp.reduce((a,t)=>a-t.amt,0),th=S.cur==='INR'?[0,100,500,1000,5000,25000,100000,Infinity]:[0,5,20,50,200,1000,5000,Infinity];
  const hb=th.slice(0,-1).map((lo,i)=>{const a=sp.filter(t=>-t.amt>=lo&&-t.amt<th[i+1]);return{label:i===0?`Under ${compact(th[1])}`:th[i+1]===Infinity?`${compact(lo)}+`:`${compact(lo)}–${compact(th[i+1])}`,n:a.length,v:a.reduce((x,t)=>x-t.amt,0)}}),hmx=Math.max(...hb.map(b=>b.n),1);
  const small=hb.slice(0,2),sn=small.reduce((a,b)=>a+b.n,0),sv=small.reduce((a,b)=>a+b.v,0);
  const stat={};for(const t of all)if(!NONSPEND.has(t.cat)&&t.amt<0){const e=stat[t.cat]||(stat[t.cat]={n:0,s:0,q:0});const v=-t.amt;e.n++;e.s+=v;e.q+=v*v}
  const an=sp.map(t=>{const e=stat[t.cat];if(!e||e.n<8)return null;const mean=e.s/e.n,sd=Math.sqrt(Math.max(0,e.q/e.n-mean*mean)),v=-t.amt,z=sd?(v-mean)/sd:0;return z>=3&&v>=mean*2.5?{t,z,x:v/mean}:null}).filter(Boolean).sort((a,b)=>b.z-a.z).slice(0,8);
  return`<div class="grid">${acard('s12','Daily spending calendar',`<span style="display:flex;gap:6px;flex-wrap:wrap">${years.slice(-12).map(y=>`<button class="pill" aria-pressed="${y===yr}" data-act="calyear" data-v="${y}">${y}</button>`).join('')}</span>`,'<div class="scroll"><div id="ch-cal" class="chart"></div></div>')}
  ${acard('s6','Day of the month','<span class="faint">Average spend on each date</span>','<div id="ch-dom" class="chart"></div>')}
  ${acard('s6','Day of the week','<span class="faint">Total in this period</span>',weekday(cur))}
  ${acard('s6','Size of payments',`<span class="faint">${sn} small ones make up ${pc(sv,totSp)}% of spending</span>`,`<div class="rows">${hb.map(b=>`<div class="lrow" style="grid-template-columns:110px minmax(0,1fr) 48px 72px"><span class="muted">${b.label}</span><div class="prog" style="--c:var(--accent)"><i style="width:${b.n/hmx*100}%"></i></div><span class="num">${b.n}</span><span class="num muted" style="text-align:right">${compact(b.v)}</span></div>`).join('')}</div>`)}
  ${acard('s6','Unusual payments','<span class="faint">Far above normal for their category</span>',`<div class="rows">${an.map(a=>`<button class="lr lb" data-act="txopen" data-id="${a.t.id}"><span class="lm"><b class="ln">${esc(pretty(mkey(a.t.desc)))}</b><span class="lsub">${fd(a.t.d)} · ${a.x.toFixed(1)} times a normal ${esc(a.t.cat)} payment</span></span><span class="num">${money(-a.t.amt)}</span></button>`).join('')||'<div class="muted">Nothing unusual in this period.</div>'}</div>`)}</div>`}
function calendar(el,yr){const all=base().filter(t=>t.d.startsWith(yr)&&!NONSPEND.has(t.cat)&&t.amt<0),day={};all.forEach(t=>{const e=day[t.d]||(day[t.d]={v:0,n:0,top:{}});e.v-=t.amt;e.n++;const k=mkey(t.desc);e.top[k]=(e.top[k]||0)-t.amt});
  const vs=Object.values(day).map(d=>d.v).sort((a,b)=>a-b),q=p=>vs.length?vs[Math.min(vs.length-1,Math.floor(vs.length*p))]:0,th=[q(.4),q(.7),q(.9),q(.98)],g=3,cs=Math.max(11,Math.min(22,Math.floor((el.clientWidth-30)/54)-g)),ox=30,oy=22,jan=new Date(+yr,0,1),off=(jan.getDay()+6)%7;
  const W=ox+54*(cs+g),H=oy+7*(cs+g)+4;let s=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily spending in ${yr}">`;
  ['Mon','Wed','Fri'].forEach((d,i)=>{s+=`<text x="0" y="${oy+i*2*(cs+g)+cs-2+(cs+g)*0}" style="font-size:10px">${d}</text>`});
  let lastM=-1;for(let n=0;n<366;n++){const d=new Date(+yr,0,1+n);if(d.getFullYear()!==+yr)break;const idx=n+off,col=Math.floor(idx/7),row=idx%7,k=iso(d),e=day[k],lvl=!e?0:e.v<=th[0]?1:e.v<=th[1]?2:e.v<=th[2]?3:e.v<=th[3]?4:5;
    if(d.getMonth()!==lastM&&row<=3){lastM=d.getMonth();s+=`<text x="${ox+col*(cs+g)}" y="12" style="font-size:10px">${d.toLocaleDateString('en-IN',{month:'short'})}</text>`}
    const top=e?Object.entries(e.top).sort((a,b)=>b[1]-a[1])[0]:null,tip=`<b>${fd(k)}</b><br>${e?money(e.v)+' · '+e.n+' payment'+(e.n>1?'s':'')+(top?'<br>Top: '+esc(pretty(top[0])):''):'No spending'}`;
    s+=`<rect class="cell"${e?` data-act="dates" data-from="${k}" data-to="${k}"`:''} x="${ox+col*(cs+g)}" y="${oy+row*(cs+g)}" width="${cs}" height="${cs}" rx="3.5" style="fill:${lvl?`color-mix(in srgb,var(--out) ${[0,22,38,58,78,100][lvl]}%,var(--surface-2))`:'var(--surface-2)'};animation-delay:${col*14}ms" data-tip="${esc(tip)}"/>`}
  const tot=Object.values(day).reduce((a,d)=>a+d.v,0),busy=Object.entries(day).sort((a,b)=>b[1].v-a[1].v)[0];
  s+='</svg>';el.innerHTML=s+`<div class="legend" style="margin-top:8px"><span>${money(tot)} in ${yr}</span>${busy?`<span>Busiest day ${fd(busy[0],false)}, ${money(busy[1].v)}</span>`:''}<span style="margin-left:auto;display:flex;gap:4px;align-items:center">Less ${[0,22,38,58,78,100].map(p=>`<i style="width:12px;height:12px;border-radius:3px;margin:0;background:${p?`color-mix(in srgb,var(--out) ${p}%,var(--surface-2))`:'var(--surface-2)'}"></i>`).join('')} More</span></div>`}
function domChart(el,cur,rg){const W=Math.max(300,el.clientWidth),H=240,m={l:44,r:8,t:12,b:26},a=Array(31).fill(0),from=rg.from>rg.mn?rg.from:rg.mn,to=rg.end,months=Math.max(1,monthKeys(from,to).length);
  cur.forEach(t=>{if(!NONSPEND.has(t.cat)&&t.amt<0)a[+t.d.slice(8)-1]-=t.amt});const v=a.map(x=>x/months),mx=nice(Math.max(...v,1)),band=(W-m.l-m.r)/31,y=n=>m.t+(H-m.t-m.b)*(1-n/mx),top=v.indexOf(Math.max(...v));
  let s=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;for(let i=0;i<=3;i++){const n=mx*i/3;s+=`<line class="grid-l" x1="${m.l}" x2="${W-m.r}" y1="${y(n)}" y2="${y(n)}"/><text x="${m.l-8}" y="${y(n)+4}" text-anchor="end">${compact(n)}</text>`}
  v.forEach((n,i)=>{const bw=Math.max(2,band*.66);s+=`<rect x="${m.l+i*band+(band-bw)/2}" y="${y(n)}" width="${bw}" height="${Math.max(1,y(0)-y(n))}" rx="3" style="fill:var(--accent);opacity:${i===top?1:.4};transform-box:fill-box;transform-origin:50% 100%;animation:grow .7s cubic-bezier(.2,.8,.2,1) backwards;animation-delay:${i*14}ms" data-tip="${esc(`<b>Day ${i+1}</b><br>${money(n)} on average`)}"/>`;if((i+1)%5===0||i===0)s+=`<text x="${m.l+i*band+band/2}" y="${H-8}" text-anchor="middle">${i+1}</text>`});
  el.innerHTML=s+'</svg>'}

/* ===== Years ===== */
function anaYears(){const ms=MS(),ft=fyTotals(ms),fys=Object.keys(ft).map(Number).sort((a,b)=>b-a),metric=S.hm||'sp';
  if(!fys.length)return empty('No data yet');
  const val=(e,x)=>!x?null:metric==='sp'?x.sp:metric==='inc'?x.inc:metric==='net'?x.inc-x.sp:(x.inc>0?(x.inc-x.sp)/x.inc*100:null);
  const allv=fys.flatMap(f=>ft[f].months.map(x=>val(null,x))).filter(v=>v!=null),mxv=Math.max(...allv.map(Math.abs),1),lov=Math.min(...allv.map(Math.abs),mxv);
  const cell=(v,i,r)=>{if(v==null)return`<div class="c" style="opacity:.35">·</div>`;const sgn=metric==='sp'?'out':metric==='inc'?'in':(v>=0?'in':'out'),p=i===12?0:Math.round(8+44*(Math.abs(v)-lov)/((mxv-lov)||1));
    return`<div class="c cell" style="background:color-mix(in srgb,var(--${sgn}) ${p}%,var(--surface-2));animation-delay:${(r+i)*14}ms" data-tip="${esc(metric==='rate'?v.toFixed(0)+'%':money(v))}">${metric==='rate'?Math.round(v)+'%':compact(v)}</div>`};
  const MN=['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'];
  const matrix=`<div class="scroll"><div class="hm" style="grid-template-columns:78px repeat(12,minmax(54px,1fr)) 84px"><div></div>${MN.map(m=>`<div class="rl" style="justify-content:center">${m}</div>`).join('')}<div class="rl" style="justify-content:center">Year</div>
  ${fys.map((f,r)=>{const e=ft[f],tv=val(null,metric==='rate'?{inc:e.inc,sp:e.sp}:{inc:e.inc,sp:e.sp});return`<div class="rl">${fyLabel(f).replace('FY ','')}</div>${e.months.map((x,i)=>cell(val(null,x),i,r)).join('')}${cell(tv,12,r)}`}).join('')}</div></div>`;
  const rows=fys.map((f,i)=>{const e=ft[f],prev=ft[f-1],net=e.inc-e.sp-e.inv;return`<tr><td>${fyLabel(f)}${fyComplete(f)?'':' <span class="tag">so far</span>'}</td><td class="r num">${compact(e.inc)}</td><td class="r num">${compact(e.sp)}</td><td class="r num">${compact(e.inv)}</td><td class="r num ${net>=0?'in':'out'}">${net>=0?'+':'−'}${compact(Math.abs(net))}</td><td class="r num">${e.inc>0?Math.round((e.inc-e.sp)/e.inc*100)+'%':'—'}</td><td class="r">${prev&&prev.sp&&fyComplete(f)&&fyComplete(f-1)?dChip(e.sp,prev.sp,true):'—'}</td></tr>`}).join('');
  chart('ch-yoy',el=>yoyChart(el,ft,fys));
  return`<div class="grid">${acard('s12','Year by month',seg('hmetric',[['sp','Spent'],['inc','Income'],['net','Kept'],['rate','Savings rate']],metric),matrix)}
  ${acard('s12','Year over year spending','<span class="faint">Financial years, April to March. Click a year to hide it</span>','<div id="ch-yoy" class="chart"></div><div id="ch-yoy-l" class="legend" style="margin-top:10px"></div>')}
  ${acard('s12','Year summary','',`<div class="scroll"><table class="tbl" style="min-width:520px"><thead><tr><th>Year</th><th class="r">Income</th><th class="r">Spent</th><th class="r">Invested</th><th class="r">Left over</th><th class="r">Savings rate</th><th class="r">Spending vs year before</th></tr></thead><tbody>${rows}</tbody></table></div>`)}</div>`}
function yoyChart(el,ft,fys){const W=Math.max(320,el.clientWidth),H=330,m={l:54,r:14,t:12,b:30},hide=S._yoy||(S._yoy={}),list=fys.slice().sort((a,b)=>a-b),col=i=>`hsl(${210-Math.round(i*(190/Math.max(1,list.length-1)))} 72% ${i===list.length-1?52:58}%)`;
  const shown=list.filter(f=>!hide[f]);let mxv=1;shown.forEach(f=>ft[f].months.forEach(x=>{if(x&&x.sp>mxv)mxv=x.sp}));const ymax=nice(mxv),x=i=>m.l+i*(W-m.l-m.r)/11,y=v=>m.t+(H-m.t-m.b)*(1-v/ymax),MN=['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar'];
  let s=`<svg class="reveal" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;for(let i=0;i<=4;i++){const v=ymax*i/4;s+=`<line class="grid-l" x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l-8}" y="${y(v)+4}" text-anchor="end">${compact(v)}</text>`}
  MN.forEach((n,i)=>{s+=`<text x="${x(i)}" y="${H-9}" text-anchor="middle">${n}</text>`});
  list.forEach((f,i)=>{if(hide[f])return;const pts=ft[f].months.map((mm,j)=>mm?[x(j),y(mm.sp)]:null),latest=i===list.length-1;let run=[];const flush=()=>{if(run.length>1)s+=`<path d="M${run[0][0]},${run[0][1]}${mono(run)}" fill="none" stroke="${col(i)}" stroke-width="${latest?3.2:1.8}" stroke-linecap="round" opacity="${latest?1:.8}"/>`;else if(run.length===1)s+=`<circle cx="${run[0][0]}" cy="${run[0][1]}" r="3" fill="${col(i)}"/>`;run=[]};pts.forEach(p=>{if(p)run.push(p);else flush()});flush()});
  s+=`<line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H-m.b}"/>`;const band=(W-m.l-m.r)/11;
  MN.forEach((n,j)=>{const rows=shown.map(f=>[f,ft[f].months[j]]).filter(r=>r[1]).sort((a,b)=>b[1].sp-a[1].sp).slice(0,8);s+=`<rect class="hit" data-x="${x(j)}" x="${x(j)-band/2}" y="${m.t}" width="${band}" height="${H-m.t-m.b}" fill="transparent" data-tip="${esc(`<b>${n}</b><br>`+rows.map(r=>`<span style="color:${col(list.indexOf(r[0]))}">●</span> ${fyLabel(r[0]).replace('FY ','')} ${compact(r[1].sp)}`).join('<br>'))}"/>`});
  el.innerHTML=s+'</svg>';const lg=document.getElementById('ch-yoy-l');if(lg)lg.innerHTML=list.slice().reverse().map(f=>`<button class="ychip ${hide[f]?'off':''}" data-act="yoytog" data-v="${f}"><i style="background:${col(list.indexOf(f))}"></i>${fyLabel(f).replace('FY ','')}</button>`).join('')}
function weekday(a){const t=Array(7).fill(0);for(const x of a)if(!NONSPEND.has(x.cat))t[(dt(x.d).getDay()+6)%7]-=x.amt;const mx=Math.max(...t,1);const L='MTWTFSS';
  return`<div class="wk">${t.map((v,i)=>`<div class="${v===mx?'mx':''}" data-tip="${esc(['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][i]+'<br>'+money(v))}"><i style="height:${Math.max(3,v/mx*130)}px"></i>${L[i]}</div>`).join('')}</div>`}
function render(){if(!SETV.includes(S.view))S.back=S.view;CH.length=0;renderChrome();const v={ana:anaView,overview,bal:balView,tx:txView,cards,inv,rec,up:dataView,vault:vaultView,settings:settingsView,upd:updView}[S.view]||overview;$('#main').innerHTML=(['overview','tx','bal','up'].includes(S.view)?bkBanner():'')+(SETV.includes(S.view)||S.view==='vault'?'':impBanner())+v();$('#main').dataset.view=S.view;after()}
let lastSig='';
function after(){
  const sig=S.view+'|'+S.range+'|'+S.off+'|'+S.member+'|'+S.sec+'|'+S.dtab+'|'+S.ana,fresh=sig!==lastSig;lastSig=sig;const m=$('#main');m.classList.toggle('noanim',!fresh);
  if(fresh&&!matchMedia('(prefers-reduced-motion:reduce)').matches)runTickers(m);
  drawCharts();
  if(waiting.length)takeWaiting();if(S.view==='tx')renderTxRows();if(S.view==='settings'&&S.sq)filterSettings();a11yFix(m);
  if(S._mig){const n=S._mig;delete S._mig;save();S._last={t:'Income is counted more strictly now',bits:[`${plur(n,'payment')} received from people or firms the app does not know used to count as income. They now wait under “Received, not explained” until you sort them`],added:n};render()}}
const TICK={m:v=>money(v),c:v=>compact(v),p:v=>Math.round(v)+'%',n:v=>String(Math.round(v))};
const tick=(v,f='m')=>`<span data-n="${v}" data-f="${f}">${TICK[f](v)}</span>`;
function runTickers(root){root.querySelectorAll('[data-n]').forEach(el=>{const to=+el.dataset.n,f=TICK[el.dataset.f],t0=performance.now(),d=700;const step=t=>{const k=Math.min(1,(t-t0)/d),e=k===1?1:1-Math.pow(2,-10*k);el.textContent=f(to*e);if(k<1)requestAnimationFrame(step)};requestAnimationFrame(step)})}
const clamp=v=>Math.max(0,Math.min(100,v));
function nextDue(day,from=new Date()){const y=from.getFullYear(),m=from.getMonth(),mk=(yy,mm)=>new Date(yy,mm,Math.min(day,new Date(yy,mm+1,0).getDate()));let d=mk(y,m);const t0=new Date(y,m,from.getDate());if(d<t0)d=mk(y,m+1);return{date:d,days:Math.round((d-t0)/864e5)}}
function upcoming(){const b=bounds();if(!b)return[];return recurring().filter(x=>x.sign<0&&x.next>=addDays(b.mx,-1)&&x.next<=addDays(b.mx,30)).sort((a,c)=>a.next<c.next?-1:1)}
function onboard(){let dis=false;try{dis=localStorage.getItem('pocketbook.onb')==='1'}catch(e){}
  if(S.tx.length||(dis&&(S.hold.length||S.accts.length)))return'';const st=[['Add a statement','PDF, Excel or CSV from your bank or card. It is read here and never uploaded.','import','Choose files',S.uploads.length],['Add your family','So every account and payment has an owner.','sgo','Add people',S.members.length>1,'family'],['Add accounts and cards by hand','For cash, or when you have no statement yet.','acctnew','Add one',S.accts.length],['Type in a payment','Pick the person, the card or account, the amount and the currency.','add','Add payment',0]];
  return`<section class="card start"><h2>Start here</h2><p>Your balances, spending and trends fill in as soon as the first statement is in.</p><div class="stg">${st.map(([t,d,a,b,done,v],i)=>`<div><i class="${done?'dn':''}">${done?svg(ICON.check,16):i+1}</i><b>${t}</b><span>${d}</span><button class="btn sm ${i?'':'primary'}" data-act="${a}"${v?` data-v="${v}"`:''}>${b}</button></div>`).join('')}</div></section>`}
function dChip(cur,prev,invert){if(!prev||prev===0)return'';const p=(cur-prev)/Math.abs(prev)*100;if(!isFinite(p))return'';const up=p>=0,good=invert?!up:up;
  return`<span class="chip ${Math.abs(p)<.5?'':good?'good':'bad'}">${up?'▲':'▼'} ${Math.abs(p).toFixed(0)}%</span>`}
function empty(t,d='',x=''){return`<section class="card empty"><b>${t}</b><p class="muted">${d||'Drop a statement anywhere on this page, or choose a file.'}</p><div class="dbt"><button class="btn primary" data-act="import">Import a file</button>${x}</div></section>`}
/** Tiny labelled trend. pts: numbers, oldest first. */
const delta=(cur,prev,good,rg)=>{if(!rg.prevOk||prev==null)return`<span class="faint">${rg.late?'Not compared, statements missing':'No earlier period to compare'}</span>`;const d=cur-prev;if(Math.abs(d)<1||(prev&&Math.abs(d/prev)<.005))return'<span class="chip">Same</span> <span>as before</span>';const up=d>0,ok=good==null?null:up===good,p=prev?Math.abs(d/prev*100):null;
  return`<span class="chip ${ok==null?'':ok?'good':'bad'}">${up?'▲':'▼'} ${p==null||p>999?compact(Math.abs(d)):p.toFixed(0)+'%'}</span> <span>${compact(Math.abs(d))} ${up?'more':'less'} than ${prevTxt(rg)}</span>`};
function verdict(c,p,rg,cats,pm){const kept=c.net,rate=c.inc>0?kept/c.inc*100:null,when=rg.label.toLowerCase().startsWith('last')?'in the '+rg.label.toLowerCase():rg.kind==='all'?'over all your records':'in '+rg.label;
  const w=rate==null?['No income yet','warn']:rate>=30?['Strong','ok']:rate>=15?['Healthy','ok']:rate>=0?['Tight','warn']:['Overspent','bad'];
  const head=rate==null?`You spent ${money(c.sp)} ${when}${rg.partial?' so far':''}`:kept>=0?`You kept ${money(kept)} ${when}${rg.partial?' so far':''}`:`You spent ${money(-kept)} more than came in ${when}`;
  const s=[];if(rate!=null)s.push(kept>=0?`That is ${rate.toFixed(0)}% of the ${money(c.inc)} you earned.`:`${money(c.inc)} came in and ${money(c.sp)} went out.`);
  if(rg.prevOk&&p.nSp){const d=c.sp-p.sp,mv=cats.map(([n,v])=>[n,v-(pm[n]||0)]);for(const n in pm)if(!cats.some(x=>x[0]===n))mv.push([n,-pm[n]]);
    if(Math.abs(d)>Math.max(1,p.sp*.03)){const top=mv.filter(x=>x[1]*d>0&&Math.abs(x[1])>Math.abs(d)*.15).sort((a,b)=>Math.abs(b[1])-Math.abs(a[1])).slice(0,2);
      s.push(`Spending is ${money(Math.abs(d))} ${d>0?'higher':'lower'} than ${prevTxt(rg)}${top.length?`, mostly ${top.map(x=>`${x[0]} (${sgn(x[1],compact)})`).join(' and ')}`:''}.`)}
    else s.push(`Spending is about the same as ${prevTxt(rg)}.`)}
  else if(rg.late)s.push(`${lateTxt(rg.late)}, so this period is not complete yet. Import the latest statements to compare it with an earlier one.`);
  else if(cats[0])s.push(`The biggest cost is ${cats[0][0]} at ${money(cats[0][1])}, ${pc(cats[0][1],c.sp)}% of spending.`);
  return{w,head,body:s.join(' '),rate}}
/** Where every rupee went: one line per flow, so the headline numbers can be checked. */
function flowTable(c,rg){const L=[['Income',c.inc,c.nInc,'Salary, interest, dividends and people who pay you every month','inc','in'],['Spent',-c.sp,c.nSp,c.refund?`After ${money(c.refund)} of refunds`:'Everything in a spending category','sp','out'],['Invested',-c.inv,c.nInv,c.inv>=0?'Put into funds, deposits, PPF and so on':'More came back from investments than you put in','inv',''],['Received, not explained',c.recv,c.nRecv,'Not counted as income until you sort it','recv',''],['Moved between your accounts',null,c.nMoved,`${money(c.moved)} of transfers and card bills. Neither income nor spending`,'mv','']];
  return`<details class="how" ${(S._how??innerWidth>=1200)?'open':''}><summary data-act="how">How these numbers are worked out</summary><div class="flows">${L.map(([l,v,n,d,k,cl])=>`<button class="flw" data-act="flow" data-v="${k}" ${n?'':'disabled'}><span><b>${l}</b><small>${d}</small></span><span class="faint">${plur(n,'payment')}</span><span class="num ${cl}">${v==null?'not counted':(v<0?'−':'')+money(Math.abs(v))}</span></button>`).join('')}</div><p class="faint">Dates: ${fspan(rg.from<rg.mn?rg.mn:rg.from,rg.end)}.${rg.partial?` ${rg.late?`${lateTxt(rg.late)}, so nothing is compared until newer statements are in.`:`Your data ends on ${fd(rg.mx)}, so this period is compared with the same days before it (${prevTxt(rg)}), not with a whole one.`}`:''}</p></details>`}
function splitBar(c){const inv=Math.max(0,c.inv),left=Math.max(0,c.inc-c.sp-inv),T=Math.max(c.inc,c.sp+inv);if(T<=0)return'';const P=[['Spent',c.sp,'out'],['Invested',inv,'acc'],['Left over',left,'in']].filter(x=>x[1]>0);
  return`<div class="split3" role="img" aria-label="${P.map(x=>x[0]+' '+money(x[1])).join(', ')}">${P.map(([l,v,k])=>`<i class="${k}" style="width:${v/T*100}%" data-tip="${esc(`<b>${l}</b><br>${money(v)} · ${pc(v,c.inc||T)}%${c.inc?' of income':''}`)}"></i>`).join('')}</div><div class="legend">${P.map(([l,v,k])=>`<span><i class="${k}"></i>${l} <b class="num">${compact(v)}</b></span>`).join('')}</div>`}
const lastMonths=n=>{const b=bounds(),k=b.mx.slice(0,7),f=b.mn.slice(0,7);return monthKeys((addMonths(k,1-n)>f?addMonths(k,1-n):f)+'-01',b.mx)};
function overview(){
  const rg=getRange();if(!rg)return onboard()+(S.hold.length||S.accts.length?`<div class="grid">${nwCard()}</div>`:'');
  const all=base(),cur=within(all,rg.from,rg.end),prv=rg.prevOk?within(all,rg.pf,rg.pt):[],c=sums(cur),p=sums(prv),cats=byCat(cur),pm=Object.fromEntries(byCat(prv)),ms=MS(),l6=lastMonths(6),V=verdict(c,p,rg,cats,pm);
  const tile=(l,v,cl,d,ser,col,k)=>`<button class="card stat s3" data-act="flow" data-v="${k}"><span class="sl">${l}</span><span class="sv num ${cl}">${v}</span><span class="ss">${d}</span><span class="sp6">${spark(ser,col)}<small>last ${ser.length} months</small></span></button>`;
  const ser=f=>l6.map(k=>ms[k]?f(ms[k]):0);
  const cmx=Math.max(1,...cats.slice(0,7).map(x=>Math.max(x[1],pm[x[0]]||0)));
  const mems=S.members.map(m=>{const mt=cur.filter(t=>t.m===m.id),f=sums(mt);return{m,f,cat:byCat(mt)[0],mer:merchants(mt)[0]}}).filter(x=>x.f.nSp||x.f.nInc),mx=Math.max(1,...mems.map(x=>x.f.sp));
  const big=cur.filter(t=>t.amt<0&&!NONSPEND.has(t.cat)).sort((a,b)=>a.amt-b.amt).slice(0,6),up=upcoming().slice(0,6),sprs=E.sprees(all,rg.from,rg.end).slice(0,3);
  const mpay=()=>merchants(cur).slice(0,mems.length>1&&S.member==='all'?4:6).map(m=>`<button class="lr lb" data-act="payee" data-v="${esc(m.k)}"><span class="lm"><b class="ln">${esc(pretty(m.k))}</b><span class="lsub">${plur(m.n,'payment')} · ${esc(m.cat)}</span></span><span class="num">${money(m.sum)}</span></button>`).join('')||'<p class="muted">Nothing yet.</p>';
  chart('cash',el=>cashChart(el,buckets(rg,cur)));
  return onboard()+`<div class="grid">
   <section class="card s8 hero"><div class="hrow"><span class="word ${V.w[1]}">${V.w[0]}</span><span class="faint">${rg.late?'Statements up to '+fd(rg.late.d):rg.partial?'Data up to '+fd(rg.mx):fspan(rg.from<rg.mn?rg.mn:rg.from,rg.end)}</span></div><h2>${V.head}</h2><p>${esc(V.body)}</p>${splitBar(c)}${flowTable(c,rg)}</section>
   ${nwCard()}
   ${tile('Income',money(c.inc),'',delta(c.inc,p.inc,true,rg),ser(x=>x.inc),'var(--in)','inc')}
   ${tile('Spent',money(c.sp),'',delta(c.sp,p.sp,false,rg),ser(x=>x.sp),'var(--out)','sp')}
   ${tile('Invested',(c.inv<0?'−':'')+money(Math.abs(c.inv)),'',c.inv<0?'<span>more came back than you put in</span>':delta(c.inv,p.inv,true,rg),ser(x=>Math.max(0,x.inv)),'var(--accent)','inv')}
   ${tile('Received, not explained',money(c.recv),'',c.nRecv?`<span class="chip warn">${plur(c.nRecv,'payment')}</span> <span>not in income yet</span>`:'<span>Nothing waiting</span>',ser(x=>x.recv),'var(--warn)','recv')}
   ${attentionCards()}
   <section class="card s8"><div class="ch"><div><h2 class="h">Money in and out</h2><div class="cs">Click a bar to see its payments${rg.partial?'. The last one is not finished yet':''}</div></div><span class="legend"><span><i class="in"></i>Income</span><span><i class="out"></i>Spent</span><span><i class="nl"></i>Kept</span></span></div><div id="cash" class="chart"></div></section>
   <section class="card s4"><div class="ch"><div><h2 class="h">Where it went</h2><div class="cs">${rg.prevOk?'The thin mark is '+prevTxt(rg):'Share of your spending'}</div></div><button class="btn sm link" data-act="anaopen" data-v="cats">More</button></div><div class="rows">${cats.slice(0,7).map(([n,v])=>{const q=pm[n]||0,d=v-q;return`<button class="crow" data-act="cat" data-v="${esc(n)}"><span class="dot" style="--c:${CC[n]}"></span><span class="nm">${esc(n)}</span><span class="num">${money(v)}</span><span class="cbar" style="--c:${CC[n]}"><i style="width:${v/cmx*100}%"></i>${rg.prevOk&&q?`<u style="left:${q/cmx*100}%"></u>`:''}</span><small>${pc(v,c.sp)}% of spending${rg.prevOk?` · ${Math.abs(d)<1?'same as before':sgn(d,compact)}`:''}</small></button>`}).join('')||'<p class="muted">No spending in this period.</p>'}</div></section>
   ${mems.length>1&&S.member==='all'?`<section class="card s4"><div class="ch"><div><h2 class="h">By person</h2><div class="cs">Who spent what</div></div><button class="btn sm link" data-act="anaopen" data-v="people">More</button></div><div class="rows">${mems.map(({m,f,cat})=>`<button class="crow" data-act="member" data-v="${m.id}"><span class="dot" style="--c:${m.color}"></span><span class="nm">${esc(m.name)}</span><span class="num">${money(f.sp)}</span><span class="cbar" style="--c:${m.color}"><i style="width:${f.sp/mx*100}%"></i></span><small>${cat?`most on ${esc(cat[0])}`:''}${f.inc>0?` · earned ${compact(f.inc)}`:''}</small></button>`).join('')}</div><h2 class="h h3b">Who you paid most</h2><div class="rows">${mpay()}</div></section>`:`<section class="card s4"><div class="ch"><div><h2 class="h">Who you paid most</h2><div class="cs">All payments to the same payee together</div></div></div><div class="rows">${mpay()}</div></section>`}
   <section class="card s4"><div class="ch"><div><h2 class="h">Largest payments</h2><div class="cs">In this period</div></div></div><div class="rows">${big.map(t=>`<button class="lr lb" data-act="txopen" data-id="${t.id}"><span class="lm"><b class="ln">${esc(pretty(mkey(t.desc)))}</b><span class="lsub">${fd(t.d,false)} · ${esc(t.cat)} · ${esc(memOf(t.m).name)}</span></span><span class="num">${money(-t.amt)}</span></button>`).join('')||'<p class="muted">Nothing yet.</p>'}</div></section>
   <section class="card s4"><div class="ch"><div><h2 class="h">${up.length?'Coming up':'Spending sprees'}</h2><div class="cs">${up.length?`About ${compact(upcoming().reduce((a,x)=>a+x.amt,0))} expected in the 30 days after your data ends`:'Days far above your normal spending'}</div></div><button class="btn sm link" data-act="${up.length?'view':'anaopen'}" data-v="${up.length?'rec':'spree'}">More</button></div><div class="rows">${up.length?up.map(x=>`<button class="lr lb" data-act="payee" data-v="${esc(x.k)}"><span class="lm"><b class="ln">${esc(pretty(x.k))}</b><span class="lsub">around ${fd(x.next,false)} · ${x.cad.toLowerCase()}</span></span><span class="num">${money(x.amt)}</span></button>`).join(''):sprs.map(spreeRow).join('')||'<p class="muted">None in this period.</p>'}</div>${up.length&&sprs[0]?`<button class="spnote" data-act="anaopen" data-v="spree">${svg(ICON.flame,16)}<span>${sprs.length>1?plur(sprs.length,'spending spree'):'A spending spree'}: ${compact(sprs.reduce((a,x)=>a+x.over,0))} above usual</span></button>`:''}</section>
  </div>`}
const spreeRow=s=>`<button class="lr lb" data-act="dates" data-from="${s.from}" data-to="${s.to}"><span class="lm"><b class="ln">${fspan(s.from,s.to)}</b><span class="lsub">mostly ${esc(s.cats[0][0])} · ${esc(pretty(s.who[0][0]))}</span></span><span class="num">${money(s.total)}</span></button>`;
function nwCard(){const nw=netWorth(),ser=nwSeries(12),v=ser.map(x=>x.c),gross=nw.cash+nw.inv||1;
  return`<section class="card s4 nw"><div class="ch"><div><h2 class="h">Net worth</h2><div class="cs">What you have, less what you owe on cards</div></div><button class="btn sm link" data-act="view" data-v="bal">Open</button></div><div class="big num">${money(nw.total)}</div>
   <div class="split3" role="img" aria-label="Bank ${money(nw.cash)}, investments ${money(nw.inv)}"><i class="in" style="width:${Math.max(0,nw.cash)/gross*100}%"></i><i class="acc" style="width:${nw.inv/gross*100}%"></i></div>
   <div class="nwl"><div><i class="in"></i>In the bank<b class="num">${money(nw.cash)}</b></div><div><i class="acc"></i>Investments<b class="num">${money(nw.inv)}</b></div>${nw.due?`<div><i class="out"></i>Owed on cards<b class="num">−${money(Math.abs(nw.due))}</b></div>`:''}</div>
   ${S.members.length>1&&S.member==='all'?`<div class="nwl nwm">${S.members.map(m=>{S.member=m.id;const t=netWorth().total;S.member='all';return t?`<div><i style="background:${m.color}"></i>${esc(m.name)}<b class="num">${money(t)}</b></div>`:''}).join('')}</div>`:''}${v.length>1?`<div class="nws">${spark(v,'var(--in)',300,54)}<small>Bank balance since ${mFull(ser[0].k)}: ${sgn(v[v.length-1]-v[0],compact)}</small></div>`:''}${nw.unknown?`<p class="faint">${plur(nw.unknown,'account')} without a balance ${nw.unknown===1?'is':'are'} left out.</p>`:''}</section>`}
/** Bank balance at each month end, from the statements. Starts where every account that has a balance is known. */
function nwSeries(n){const b=bounds();if(!b)return[];const ks=monthKeys(n?addMonths(b.mx.slice(0,7),1-n)+'-01':b.mn,b.mx),ac=S.accts.filter(a=>!a.closed&&a.type!=='card'&&a.sub!=='PPF'&&a.bal!=null&&inMember({m:a.member}));if(!ac.length)return[];
  const T=TXA(),sr=ac.map(a=>E.balanceSeries(a,T.get(a.id)||[],ks).map((v,i)=>v==null?null:toHome(v,acur(a),monthEnd(ks[i])))),out=[];
  ks.forEach((k,i)=>{const l=sr.map(s=>s[i]).filter(v=>v!=null);if(!l.length)return;const h=S.hist[k],iv=h?S.members.filter(m=>S.member==='all'||m.id===S.member).reduce((x,m)=>x+(h[m.id]||0),0):null;out.push({k,i,v:l.reduce((x,y)=>x+y,0),known:l.length,of:ac.length,iv})});
  while(out.length&&out[0].known<out[out.length-1].known&&out.filter(x=>x.known===out[out.length-1].known).length>1)out.shift();if(out[0]){const i0=out[0].i,same=sr.filter(s=>s[i0]!=null);out.forEach(o=>o.c=same.reduce((x,s)=>x+(s[o.i]??0),0))}return out}
const TXA=memo(()=>{const m=new Map();for(const t of S.tx)(m.get(t.acct)||m.set(t.acct,[]).get(t.acct)).push(t);return m});
/* ---------- transactions: search reads plain words, see parseQuery in js/engine.js ---------- */
const HAY=memo(()=>{const ac=new Map(S.accts.map(a=>[a.id,`${a.name} ${a.bank||''} ${a.no||''}`])),mm=new Map(S.members.map(m=>[m.id,m.name])),h=new Map();for(const t of S.tx)h.set(t.id,`${t.desc} ${t.cat} ${ac.get(t.acct)||''} ${mm.get(t.m)||''} ${t.nt||''}${t.fx?' '+t.fx.c:''}`.toLowerCase());return h});
const amtsOf=t=>[t.amt,...(t.nat!=null?[t.nat]:[]),...(t.fx?[t.fx.a]:[])];
const PQ=()=>E.parseQuery(S.q,today());
const searchTx=o=>{const h=HAY();return HTX().filter(t=>E.matchQuery(o,t,h.get(t.id)||'',amtsOf(t)))};
function sayQuery(o){const l=[];if(o.words.length)l.push('contains “'+o.words.join(' ')+'”');if(o.nums.length)l.push('amount '+o.nums.join(', '));if(o.min!=null&&o.max!=null)l.push(`${money(o.min)} to ${money(o.max)}`);else if(o.min!=null)l.push(`${o.minX?'over':'at least'} ${money(o.min)}`);else if(o.max!=null)l.push(`${o.maxX?'under':'at most'} ${money(o.max)}`);
  if(o.from&&o.to)l.push(fspan(o.from,o.to));else if(o.from)l.push('from '+fd(o.from));else if(o.to)l.push('up to '+fd(o.to));if(o.dir)l.push(o.dir==='in'?'money in':'money out');if(o.refund)l.push('refunds');if(o.unsorted)l.push('without a category');return l}
const ownDates=()=>!!(S.ffrom||S.fto||S.fsrc);
function txFilterN(){return S.fcats.length+S.faccts.length+(S.ffrom||S.fto?1:0)+(S.fmin||S.fmax?1:0)+(S.fsrc?1:0)}
function clearFilters(){Object.assign(S,{fcats:[],faccts:[],ftype:'all',ffrom:'',fto:'',fmin:'',fmax:'',fsrc:'',q:'',page:0,xo:null})}
function txFilterUI(){const n=txFilterN(),T=TXA(),ac=S.accts.filter(a=>T.has(a.id)&&inMember({m:a.member}));
  return`<div class="tools"><div class="sbox">${svg(ICON.search,18)}<input id="q" type="search" placeholder="Try: swiggy over 500 nov · meera hdfc · 1,250 · last month refunds" value="${esc(S.q)}" aria-label="Search transactions" autocomplete="off"></div>
  <div class="seg" role="group" aria-label="Type">${[['all','All'],['out','Money out'],['in','Money in']].map(([v,l])=>`<button class="pill" aria-pressed="${S.ftype===v}" data-act="ftype" data-v="${v}">${l}</button>`).join('')}</div>
  <button class="btn fbtn" data-act="fpanel" aria-expanded="${S.fp}">${svg(ICON.filter,16)}Filters${n?`<span class="cnt">${n}</span>`:''}</button></div>
  <div id="qsay"></div>
  <div class="fpan ${S.fp?'open':''}" id="fpan"><div><div class="fin">
   <div class="fg fr"><div class="fld"><label for="ff1">From</label><input id="ff1" type="date" value="${S.ffrom}" data-change="fdate" data-k="ffrom"></div><div class="fld"><label for="ff2">To</label><input id="ff2" type="date" value="${S.fto}" data-change="fdate" data-k="fto"></div><div class="fld"><label for="ff3">At least</label><input id="ff3" type="number" min="0" inputmode="decimal" value="${esc(S.fmin)}" data-change="fdate" data-k="fmin" placeholder="Any amount"></div><div class="fld"><label for="ff4">At most</label><input id="ff4" type="number" min="0" inputmode="decimal" value="${esc(S.fmax)}" data-change="fdate" data-k="fmax" placeholder="Any amount"></div></div>
   ${ac.length?`<div class="fg"><p class="fgl">Account or card</p><div class="chips">${ac.map(a=>`<button class="fchip" style="--c:${memOf(a.member).color}" aria-pressed="${S.faccts.includes(a.id)}" data-act="fchip" data-k="a" data-v="${a.id}">${esc(a.name)}${S.members.length>1?` <small>${esc(memOf(a.member).name)}</small>`:''}</button>`).join('')}</div></div>`:''}
   <div class="fg"><p class="fgl">Category</p><div class="chips">${CATS.map(([c,col])=>`<button class="fchip" style="--c:${col}" aria-pressed="${S.fcats.includes(c)}" data-act="fchip" data-k="c" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>
  </div></div></div>`}
function txView(){if(!S.tx.length)return empty('No transactions yet');
  return`<div id="txf">${txFilterUI()}</div><div class="txsum" id="txsum"></div><div class="card txcard"><div id="txrows"></div></div>`}
function txFiltered(){const rg=getRange(),o=PQ();let a=base();
  /* a search or a date filter looks at everything on record, so a payment is never missed because of the period picked above */
  if(o.any){const h=HAY();a=a.filter(t=>E.matchQuery(o,t,h.get(t.id)||'',amtsOf(t)))}else if(!ownDates())a=within(a,rg.from,rg.to);
  if(S.fsrc)a=a.filter(t=>t.src===S.fsrc);if(S.ffrom)a=a.filter(t=>t.d>=S.ffrom);if(S.fto)a=a.filter(t=>t.d<=S.fto);if(S.fmin)a=a.filter(t=>amtsOf(t).some(v=>Math.abs(v)>=+S.fmin));if(S.fmax)a=a.filter(t=>amtsOf(t).some(v=>Math.abs(v)<=+S.fmax));
  if(S.fcats.length)a=a.filter(t=>S.fcats.includes(t.cat));if(S.faccts.length)a=a.filter(t=>S.faccts.includes(t.acct));
  if(S.ftype==='out')a=a.filter(t=>t.amt<0);if(S.ftype==='in')a=a.filter(t=>t.amt>0);
  const {k,dir}=S.sort;return a.slice().sort((x,y)=>k==='d'?(x.d<y.d?-1:x.d>y.d?1:0)*dir:(Math.abs(x.amt)-Math.abs(y.amt))*dir)}
const catOpts=c=>CATS.map(([n])=>`<option ${n===c?'selected':''}>${esc(n)}</option>`).join('');
function txRow(t,i){const ac=acctOf(t.acct),op=S.xo===t.id,sub=txSub(t),pair=t.xf&&S.tx.find(x=>x!==t&&x.xf===t.xf),src=t.src&&S.uploads.find(u=>u.id===t.src),f=(l,v)=>`<div><small>${l}</small><p>${v}</p></div>`;
  return`<div class="txr${op?' open':''}" id="t-${t.id}" style="--i:${Math.min(i,14)}"><div class="tx" data-act="xrow" data-id="${t.id}" role="button" tabindex="0" aria-expanded="${op}"><span class="d">${fd(t.d)}</span><span class="ds"><b title="${esc(t.desc)}">${esc(t.desc)}</b><small>${esc(ac.name)} ${ownTag(t.m)}${t.nt?` <i class="ntx">${esc(t.nt)}</i>`:''}</small></span>
    <span class="c"><span class="tg" style="--c:${CC[t.cat]||'#999'}">${esc(t.cat)}</span></span><span class="a num ${t.amt>0?'in':''}">${txAmt(t)}${sub?`<small>${sub}</small>`:''}</span></div>
    <div class="txd"><div>${op?txDetail(t,ac,pair,src,f):''}</div></div></div>`}
function txDetail(t,ac,pair,src,f){return`<div class="txg">${f('Full description',esc(t.desc))}${f('Account',esc(ac.name))}${f('Owner',ownTag(t.m))}${f('Date',fd(t.d))}${t.b!=null?f('Balance after it',money2(t.b,t.cu)):''}${t.nt?f('Note',esc(t.nt)):''}${pair?f('Transfer',`${t.amt<0?'to':'from'} ${esc(acctOf(pair.acct).name)}`):''}${f('Came from',src?esc(src.name):'Added by hand')}
    <div><small>Category</small><select class="csel" data-change="cat" data-id="${t.id}" aria-label="Category">${catOpts(t.cat)}</select></div>
    <div class="txa"><button class="btn sm" data-act="txedit" data-id="${t.id}">${svg(ICON.edit,14)}Edit</button><button class="btn sm" data-act="payee" data-v="${esc(mkey(t.desc))}">All from this payee</button><button class="btn sm" data-act="txsplit" data-id="${t.id}">Split</button><button class="btn sm" data-act="cpy" data-id="${t.id}">Copy</button></div></div>`}
function renderTxRows(){const el=$('#txrows');if(!el)return;const a=txFiltered(),pages=Math.max(1,Math.ceil(a.length/S.limit));S.page=Math.max(0,Math.min(S.page,pages-1));const off=S.page*S.limit,rows=a.slice(off,off+S.limit),c=sums(a);
  const inn=a.reduce((x,t)=>x+(t.amt>0?t.amt:0),0),out=a.reduce((x,t)=>x-(t.amt<0?t.amt:0),0),o=PQ(),say=sayQuery(o),src=S.fsrc&&S.uploads.find(u=>u.id===S.fsrc);
  $('#qsay').innerHTML=o.any||txFilterN()?`<div class="qsay">${o.any?`<span>${say.map(x=>`<b>${esc(x)}</b>`).join(' · ')}</span>`:''}${src?`<span>From <b>${esc(src.name)}</b></span>`:''}${o.any&&!o.from&&!o.to&&!ownDates()?'<span class="faint">across all dates</span>':''}<button class="btn sm link" data-act="fclear">Clear</button></div>`:'';
  $('#txsum').innerHTML=[['Payments',a.length.toLocaleString('en-IN'),''],['Money in',money2(inn),'in'],['Money out',money2(out),'out'],['Counted as spending',money2(c.sp),'']].map(([l,v,k])=>`<div><span class="sl">${l}</span><b class="num ${k}">${v}</b></div>`).join('')+`<div class="txx"><button class="btn sm" data-act="copytsv">Copy for Excel</button><button class="btn sm" data-act="dlcsv">Save as CSV</button></div>`;
  const arrow=k=>S.sort.k===k?(S.sort.dir<0?' ↓':' ↑'):'',dayT={};if(S.sort.k==='d')for(const t of rows){const e=dayT[t.d]||(dayT[t.d]={v:0,n:0});e.v+=t.amt;e.n++}
  let last='';el.innerHTML=`<div class="tx hd"><button data-act="sort" data-v="d">Date${arrow('d')}</button><span>Description</span><span>Category</span><button data-act="sort" data-v="a" class="r">Amount${arrow('a')}</button></div>`+
   (rows.map((t,i)=>{let h='';if(S.sort.k==='d'&&t.d!==last){last=t.d;h=`<div class="txday"><b>${dt(t.d).toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'})}</b>${dayT[t.d].n>1?`<span class="num">${sgn(dayT[t.d].v)}</span>`:''}</div>`}return h+txRow(t,i)}).join('')||`<div class="empty"><b>Nothing matches</b><p class="muted">${S.member!=='all'?`Only ${esc(memOf(S.member).name)} is shown. `:''}Try fewer words, or an amount such as 1,250.</p><button class="btn sm" data-act="fclear">Clear search and filters</button></div>`)+
   (a.length>S.limit?`<div class="pager"><span class="muted">${(off+1).toLocaleString('en-IN')}–${Math.min(off+S.limit,a.length).toLocaleString('en-IN')} of ${a.length.toLocaleString('en-IN')}</span><div class="pg"><button class="btn sm" data-act="pgprev" ${S.page<=0?'disabled':''}>‹ Prev</button><span>Page ${S.page+1} of ${pages}</span><button class="btn sm" data-act="pgnext" ${S.page>=pages-1?'disabled':''}>Next ›</button></div><label class="muted">Per page <select class="csel" data-change="perpage" aria-label="Rows per page">${[25,50,100,200].map(n=>`<option ${n===S.limit?'selected':''}>${n}</option>`).join('')}</select></label></div>`:'')}
function txRefresh(){S.page=0;const f=$('#txf');if(f){const q=$('#q'),pos=q&&q.selectionStart,had=q&&document.activeElement===q;f.innerHTML=txFilterUI();a11yFix(f);const n=$('#q');if(had&&n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}}renderTxRows()}
/** Opens Transactions showing exactly one thing. */
function gotoTx(o){clearFilters();Object.assign(S,o);S.view='tx';render();scrollTo(0,0)}

/* ---------- add or edit a payment: who, which account or card, what, how much, in any currency ---------- */
function lastUsed(){try{return JSON.parse(localStorage.getItem('pf.last')||'{}')}catch(e){return{}}}
function payForm(p){const l=lastUsed(),b=S.members[0].id;
  if(!S.ax||p){const m=S.member!=='all'?S.member:S.members.some(x=>x.id===l.m)?l.m:b;S.ax={type:'out',amt:'',desc:'',d:today(),nt:'',cat:'',m,acct:S.accts.some(a=>a.id===l.a&&a.member===m)?l.a:'',...(p||{})}}
  const x=S.ax,ac=S.accts.filter(a=>!a.closed&&a.sub!=='PPF'&&(x.type==='mv'||a.member===x.m)||a.id===x.acct);if(x.type!=='mv'&&!ac.some(a=>a.id===x.acct))x.acct=ac[0]?ac[0].id:'cash';
  const A0=S.accts.find(a=>a.id===x.acct),acu=acur(A0),cu=x.cur||acu,fx=cu!==acu,r=fx?fxGuess(cu,acu,x.d):1,ch=x.chg||(fx&&r&&x.amt?String(Math.round(x.amt*r*100)/100):''),auto=x.desc?categorize(x.desc,x.type==='in'?1:-1):'',shown=x.cat||auto,pop=topCatsOf(x.type);
  const chip=(act,v,on,t,s)=>`<button type="button" class="fchip" ${s?`style="--c:${s}"`:''} aria-pressed="${on}" data-act="${act}" data-v="${esc(v)}">${t}</button>`;
  modal(`<h2>${x.id?'Edit payment':'Add a payment'}</h2>
  <div class="segc big" role="group" aria-label="Type">${[['out','Spent'],['in','Received'],...(x.id?[]:[['mv','Moved between accounts']])].map(([v,t])=>`<button type="button" class="${x.type===v?'on':''}" aria-pressed="${x.type===v}" data-act="axt" data-v="${v}">${t}</button>`).join('')}</div>
  <div class="amtrow"><label class="vh" for="tamt">Amount</label><input id="tamt" type="number" step="0.01" min="0" inputmode="decimal" placeholder="0" value="${esc(x.amt)}"><select id="tcur" data-change="axre" aria-label="Currency">${curOpts().map(c=>`<option ${c===cu?'selected':''}>${c}</option>`).join('')}</select></div>
  ${fx?`<div class="frm fxr"><div class="fld"><label for="tchg">Charged to the account, in ${acu}</label><input id="tchg" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(ch)}" placeholder="Amount on the statement"></div><p class="faint">${r?`1 ${cu} = ${(+r.toFixed(4))} ${acu}, your last rate. Correct the amount if the statement says otherwise.`:`No rate for ${cu} yet. Type what the account was charged; it is remembered.`}</p></div>`:''}
  ${x.type==='mv'?`<div class="frm"><div class="fld"><label for="tacct">From</label>${sel('tacct',ac.map(a=>[a.id,a.name+' · '+memOf(a.member).name]),x.acct,'data-change="axre"')}</div><div class="fld"><label for="tto">To</label>${sel('tto',ac.filter(a=>a.id!==x.acct).map(a=>[a.id,a.name+' · '+memOf(a.member).name]),x.to)}</div></div>`:
  `${S.members.length>1?`<div class="fg"><p class="fgl">Who</p><div class="chips">${S.members.map(m=>chip('axm',m.id,m.id===x.m,esc(m.name),m.color)).join('')}</div></div>`:''}
  <div class="fg"><p class="fgl">${x.type==='in'?'Into':'Paid from'}</p><div class="chips">${ac.map(a=>chip('axa',a.id,a.id===x.acct,`${svg(a.type==='card'?ICON.cards:ICON.bal,14)}${esc(a.name)}`)).join('')}${ac.some(a=>/^cash/i.test(a.name))?'':chip('axa','cash',x.acct==='cash','Cash')}<button type="button" class="fchip new" data-act="acctnew">+ New account or card</button></div></div>`}
  <div class="frm"><div class="fld full"><label for="tdesc">${x.type==='mv'?'Description (optional)':x.type==='in'?'From whom, or what for':'Where, or what for'}</label><input id="tdesc" list="payees" autocomplete="off" placeholder="${x.type==='mv'?'e.g. To savings':'e.g. Swiggy dinner'}" value="${esc(x.desc)}"><datalist id="payees">${payees().map(k=>`<option value="${esc(k)}">`).join('')}</datalist></div>
  <div class="fld"><label for="tdate">Date</label><input id="tdate" type="date" value="${x.d}" max="${addDays(today(),366)}"><span class="qd"><button type="button" class="btn sm link" data-act="axd" data-v="0">Today</button><button type="button" class="btn sm link" data-act="axd" data-v="1">Yesterday</button></span></div>
  <div class="fld"><label for="tnote">Note (optional)</label><input id="tnote" value="${esc(x.nt)}" placeholder="Shared with, reason, bill number"></div></div>
  ${x.type==='mv'?'':`<div class="fg"><p class="fgl">Category</p><div class="chips" id="axc">${axCats(x,shown,pop,chip)}</div></div>`}
  <div class="acts">${x.id?`<button class="btn danger" data-act="txdel" data-id="${x.id}">Delete</button>`:''}<span class="grow"></span><button class="btn" data-act="close">Cancel</button>${x.id?'':'<button class="btn" data-act="txsave" data-v="more">Save and add another</button>'}<button class="btn primary" data-act="txsave">Save</button></div>`)}
const axCats=(x,shown,pop,chip)=>[...new Set([shown,...pop].filter(Boolean))].slice(0,8).map(c=>chip('axc',c,c===shown,esc(c)+(c===shown&&!x.cat?' <small>suggested</small>':''),CC[c])).join('')+`<select id="tcat" data-change="axcat" aria-label="Other category"><option value="">Other…</option>${CATS.map(([n])=>`<option>${esc(n)}</option>`).join('')}</select>`;
const axRead=()=>{const x=S.ax;if(!x||!$('#tamt'))return;const g=i=>$('#'+i)&&$('#'+i).value;x.amt=g('tamt');x.desc=g('tdesc');x.d=g('tdate')||x.d;x.nt=g('tnote');x.cur=g('tcur');if($('#tchg'))x.chg=g('tchg');if($('#tacct')){x.acct=g('tacct');x.to=g('tto')}};
const fxGuess=(from,to,d)=>{const a=rate(from,d),b=rate(to,d);return a!=null&&b?a/b:null};
const topCats=memo(()=>{const o={},i={};for(const t of S.tx.slice(-1500)){const g=t.amt<0?o:i;if(t.cat!=='Other'&&t.cat!=='Transfers')g[t.cat]=(g[t.cat]||0)+1}const f=(g,x)=>[...new Set([...Object.entries(g).sort((a,b)=>b[1]-a[1]).map(e=>e[0]),...x])].slice(0,7);return{out:f(o,['Dining','Groceries','Shopping','Transport','Housing']),in:f(i,['Income',RECV])}});
{const t=topCats;var topCatsOf=ty=>t()[ty==='in'?'in':'out']}
const payees=memo(()=>merchants(S.tx.slice(-3000)).sort((a,b)=>b.n-a.n).slice(0,60).map(m=>pretty(m.k)));
function txSave(more){axRead();const x=S.ax,amt=parseFloat(x.amt);if(!(amt>0))return toast('Enter an amount');if(x.type!=='mv'&&!String(x.desc||'').trim())return toast('Say where, or what for');
  if(x.acct==='cash'){const nm=S.members.length>1?`Cash · ${memOf(x.m).name}`:'Cash';let c=S.accts.find(a=>a.name===nm&&a.member===x.m);if(!c){c={id:uid(),name:nm,type:'bank',member:x.m};S.accts.push(c)}x.acct=c.id}
  const ac=acctOf(x.acct),acu=acur(ac),cu=x.cur||acu,fx=cu!==acu;let v=amt;if(fx){v=parseFloat(x.chg);if(!(v>0)){const r=fxGuess(cu,acu,x.d);if(!r)return toast(`Enter what the account was charged in ${acu}`);v=amt*r}if(acu===S.cur)E.setRate(S.rates,cu,x.d,Math.round(v/amt*1e6)/1e6)}
  v=Math.round(v*100)/100;const o={d:x.d,desc:String(x.desc||'').trim(),nt:String(x.nt||'').trim()||undefined,fx:fx?{c:cu,a:amt}:undefined};
  if(x.type==='mv'){const to=S.accts.find(a=>a.id===x.to);if(!to||to.id===x.acct)return toast('Choose two different accounts');const r=fxGuess(acu,acur(to),x.d);if(!r)return toast('Set an exchange rate for these currencies first');const xf=uid(),desc=o.desc||`To ${to.name}`;
    S.tx.push({id:uid(),...o,desc,amt:-v,acct:x.acct,m:ac.member,cat:'Transfers',xf,xo:'Other'},{id:uid(),...o,desc:o.desc||`From ${ac.name}`,amt:Math.round(v*r*100)/100,acct:to.id,m:to.member,cat:'Transfers',xf,xo:RECV})}
  else{const a=x.type==='in'?v:-v;o.amt=a;o.acct=x.acct;o.m=ac.member||x.m;
    if(x.id){const t=S.tx.find(y=>y.id===x.id);mark('edit');if(t.xf&&(t.amt!==a||t.acct!==x.acct))unlinkXf(t);if(x.cat)o.cat=x.cat;if(t.amt!==a)delete t.b;Object.assign(t,o)}
    else S.tx.push({id:uid(),...o,cat:x.cat||categorize(o.desc,a)})}
  try{localStorage.setItem('pf.last',JSON.stringify({m:x.m,a:x.acct}))}catch(e){}
  save();const keep={type:x.type,m:x.m,acct:x.acct,to:x.to,d:x.d};S.ax=null;render();if(more){payForm(keep);toast('Saved. Add the next one')}else{closeModal();toast(x.id?'Saved':'Added',x.id?{undo:1}:null)}}
/* ---------- accounts ---------- */
function nwChart(el){const s=nwSeries(0).slice(-60),N=s.length;if(N<2){el.innerHTML='<p class="muted pad">Needs balances from two or more months. Import statements that list a balance.</p>';return}
  const W=Math.max(300,el.clientWidth),H=W>400?380:240,m={l:56,r:12,t:12,b:28},hi=Math.max(...s.map(x=>x.v+(x.iv||0)),1),lo=Math.min(0,...s.map(x=>x.v)),ymax=nice(hi),ymin=lo<0?-nice(-lo):0,x=i=>m.l+i*(W-m.l-m.r)/(N-1),y=v=>m.t+(H-m.t-m.b)*(1-(v-ymin)/(ymax-ymin)),id='nw'+uid();
  let o=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bank balance by month"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--in)" stop-opacity=".28"/><stop offset="1" stop-color="var(--in)" stop-opacity="0"/></linearGradient></defs>`;
  for(let i=0;i<=4;i++){const v=ymin+(ymax-ymin)*i/4;o+=`<line class="grid-l" x1="${m.l}" x2="${W-m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l-8}" y="${y(v)+4}" text-anchor="end">${compact(v)}</text>`}
  const P=s.map((e,i)=>[x(i),y(e.v)]);o+=`<path d="M${P[0][0]},${y(0)}L${P[0].join()}${mono(P)}L${P[N-1][0]},${y(0)}Z" fill="url(#${id})"/><path d="M${P[0].join()}${mono(P)}" fill="none" stroke="var(--in)" stroke-width="2.4" stroke-linecap="round"/>`;
  const Q=s.map((e,i)=>e.iv==null?null:[x(i),y(e.v+e.iv)]).filter(Boolean);if(Q.length>1)o+=`<path d="M${Q[0].join()}${mono(Q)}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linecap="round"/>`;else if(Q.length)o+=`<circle cx="${Q[0][0]}" cy="${Q[0][1]}" r="4" fill="var(--accent)"/>`;
  o+=`<g transform="translate(0,${H-8})">${ticksX(s.map(e=>e.k),W,m)}</g><line class="guide" x1="0" x2="0" y1="${m.t}" y2="${H-m.b}"/>`;const b=(W-m.l-m.r)/(N-1);
  s.forEach((e,i)=>{o+=`<rect class="hit" data-x="${x(i)}" x="${x(i)-b/2}" y="${m.t}" width="${b}" height="${H-m.t-m.b}" fill="transparent" data-tip="${esc(`<b>End of ${mFull(e.k)}</b><br>In the bank ${money(e.v)}${e.iv!=null?`<br>Investments ${money(e.iv)}`:''}${e.known<e.of?`<br>${e.known} of ${e.of} accounts known`:''}`)}"/>`});el.innerHTML=o+'</svg>'}
const covKeys=n=>{const b=bounds();if(!b)return[];const e=b.mx.slice(0,7),f=addMonths(e,1-n);return monthKeys((f>b.mn.slice(0,7)?f:b.mn.slice(0,7))+'-01',b.mx)};
const COV={ok:['Statement adds up','every row matches the running balance'],data:['Has payments','no balance to prove it is complete'],quiet:['Nothing happened','the balances on both sides agree'],gap:['Missing','no payments and nothing explains why'],late:['Not imported yet','after the last statement'],none:['Before the first record','']};
const covStrip=(a,ks)=>`<span class="cov" role="img" aria-label="Statement coverage">${E.coverage(a,TXA().get(a.id)||[],S.uploads,ks).map(c=>`<i class="cv ${c.s}" data-tip="${esc(`<b>${mFull(c.k)}</b><br>${COV[c.s][0]}${c.n?` · ${plur(c.n,'payment')}`:''}`)}"></i>`).join('')}</span>`;
function balView(){const nw=netWorth();
  if(!S.accts.length&&!S.hold.length)return empty('No accounts yet','They are created when you import a statement. You can also add one by hand.','<button class="btn" data-act="acctnew">Add an account</button>');
  const accs=nw.accs.filter(a=>a.sub!=='PPF'),bank=accs.filter(a=>a.type!=='card'),cs=accs.filter(a=>a.type==='card'),t0=today(),fds=S.hold.filter(h=>inMember(h)&&h.type==='FD / RD').sort((a,b)=>(a.maturity||'9')<(b.maturity||'9')?-1:1),ks=covKeys(12);
  const stat=(l,v,sub,cls='')=>`<div class="card stat s3"><span class="sl">${l}</span><span class="sv num ${cls}">${v}</span><span class="ss"><span>${sub}</span></span></div>`;
  const row=a=>{const b=curBal(a),c=acur(a),old=a.balAsOf&&daysBetween(a.balAsOf,t0)>45;return`<div class="lr acr"><button class="lm" data-act="acctx" data-id="${a.id}" title="Show its transactions"><span class="ln">${esc(a.name)}${c!==S.cur?` <span class="tg">${c}</span>`:''}${a.closed?' <span class="tg">Closed</span>':old?' <span class="tg warn">Old balance</span>':''}</span><span class="lsub">${ownTag(a.member)}${a.no?` ••${esc(a.no)} ·`:''} ${a.balAsOf?`as of ${fd(a.balAsOf)}`:'no balance yet'}</span></button>${covStrip(a,ks)}<div class="lv">${b==null?'':`<span class="num ${b<0?'out':''}">${money2(b,c)}${c!==S.cur?`<small>${rate(c)==null?'no rate yet':'≈ '+money(toHome(b,c))}</small>`:''}</span>`}<button class="btn sm" data-act="setbal" data-id="${a.id}">${b==null?'Set balance':'Edit'}</button></div></div>`};
  chart('ch-nw',nwChart);
  return`<div class="grid">${stat('Net worth',money(nw.total),plur(nw.known,'account')+' with a balance')}${stat('Bank balance',money(nw.cash),nw.unknown?`${plur(nw.unknown,'account')} without a balance`:'across your accounts')}${stat('Investments',money(nw.inv),plur(S.hold.filter(inMember).length,'holding'))}${stat('Owed on cards',money(Math.abs(nw.due)),nw.due?'still to pay':'none recorded',nw.due?'out':'')}
   <section class="card s6"><div class="ch"><div><h2 class="h">Money over time</h2><div class="cs">Worked out backwards from your statements. Investments join in from the month you started tracking them.</div></div><span class="legend"><span><i class="in"></i>In the bank</span><span><i class="acc"></i>With investments</span></span></div><div id="ch-nw" class="chart"></div></section>
   <section class="card s6">${balMatrix()}</section>
   <section class="card s12"><div class="ch"><div><h2 class="h">Bank accounts</h2><div class="cs">Closing balance of the latest statement plus anything after it. The squares are the last ${ks.length} months: <i class="cv ok"></i> adds up <i class="cv data"></i> has payments <i class="cv quiet"></i> nothing happened <i class="cv gap"></i> missing <i class="cv late"></i> not imported yet</div></div><button class="btn sm" data-act="acctnew">+ Add account or card</button></div>${bank.map(row).join('')||'<p class="muted">Import a bank statement to add accounts.</p>'}</section>
   ${cs.length?`<section class="card s12"><div class="ch"><div><h2 class="h">Credit cards</h2><div class="cs">What you owe on each card</div></div><button class="btn sm link" data-act="view" data-v="cards">Open Cards</button></div>${cs.map(row).join('')}</section>`:''}
   <section class="card s12"><div class="ch"><div><h2 class="h">Fixed deposits</h2><div class="cs">${fds.length?`${fds.length} on record · ${money2(fds.reduce((x,h)=>x+toHome(h.value,h.cur||S.cur),0))} in total`:'None found in your statements'}</div></div><button class="btn sm link" data-act="view" data-v="inv">Open Investments</button></div>
    ${fds.map(h=>{const dl=h.maturity?daysBetween(t0,h.maturity):null,past=dl!=null&&dl<0;return`<div class="lr"><div class="lm"><span class="ln">${esc(h.name)} ${h.rate?`<span class="tg ok">${h.rate}%</span>`:''}${past?' <span class="tg warn">Past maturity</span>':''}</span><span class="lsub">${ownTag(h.m)} ${h.maturity?`Matures ${fd(h.maturity)}${past?', still counted in your net worth':` · in ${dl} days`}`:'No maturity date'}</span></div><div class="lv"><span class="num">${money2(h.value,h.cur)}</span>${past?`<button class="btn sm" data-act="fdpaid" data-id="${h.id}">It was paid out</button>`:''}<button class="btn sm" data-act="edithold" data-id="${h.id}">Edit</button></div></div>`}).join('')}</section>
  </div>`}
function balMatrix(){const ms=S.members,bal=(a)=>toHome(curBal(a)||0,acur(a)),bankOf=m=>S.accts.filter(a=>a.member===m&&a.type!=='card'&&a.sub!=='PPF'&&!a.closed).reduce((x,a)=>x+bal(a),0),dueOf=m=>S.accts.filter(a=>a.member===m&&a.type==='card'&&!a.closed).reduce((x,a)=>x+Math.min(0,bal(a)),0),hOf=(m,t)=>HH().filter(h=>h.m===m&&h.type===t).reduce((x,h)=>x+h.value,0);
  const rows=[['Bank balance',m=>bankOf(m.id)]];for(const [t] of HT)if(S.hold.some(h=>h.type===t))rows.push([t==='FD / RD'?'Fixed deposits':t,m=>hOf(m.id,t)]);if(S.accts.some(a=>a.type==='card'&&a.bal!=null))rows.push(['Owed on cards',m=>dueOf(m.id)]);
  const tot=m=>rows.reduce((x,r)=>x+r[1](m),0),cols=ms.length>1,cell=v=>`<td class="r num ${v<0?'out':''}">${v?money(v):'<span class="faint">—</span>'}</td>`;
  return`<div class="ch"><div><h2 class="h">Who has what</h2><div class="cs">Latest known values, in ${S.cur}</div></div></div><div class="scroll"><table class="tbl mtx"><thead><tr><th></th>${cols?ms.map(m=>`<th class="r"><span class="dot" style="--c:${m.color}"></span> ${esc(m.name)}</th>`).join(''):''}<th class="r">Total</th></tr></thead><tbody>${rows.map(([l,f])=>`<tr><td>${esc(l)}</td>${cols?ms.map(m=>cell(f(m))).join(''):''}${cell(ms.reduce((x,m)=>x+f(m),0))}</tr>`).join('')}<tr class="tot"><td>Net worth</td>${cols?ms.map(m=>cell(tot(m))).join(''):''}${cell(ms.reduce((x,m)=>x+tot(m),0))}</tr></tbody></table></div>`}
/* ---- balances, each in its account's own currency ---- */
function curBal(a){if(a.bal==null)return null;let b=a.bal;if(a.balAsOf)for(const t of TXA().get(a.id)||[])if(t.d>a.balAsOf)b+=t.amt;return Math.round(b*100)/100}
function netWorth(){const accs=S.accts.filter(a=>inMember({m:a.member}));let cash=0,due=0,known=0,unknown=0;
  for(const a of accs){if(a.sub==='PPF'||a.closed)continue;const b=curBal(a);if(b==null){unknown++;continue}known++;const v=toHome(b,acur(a));if(a.type==='card')due+=Math.min(0,v);else cash+=v}
  const inv=HH().filter(inMember).reduce((x,h)=>x+h.value,0);return{cash,due,inv,total:cash+due+inv,known,unknown,accs}}
/** One form for everything about an account or card. */
function acctForm(a,o={}){const nw=!(a&&a.id);a={type:'bank',member:S.ax?S.ax.m:S.member!=='all'?S.member:S.members[0].id,name:'',...(a||{}),...o};const b=nw?null:curBal(a),c=a.cur||S.cur,card=a.type==='card';S._af=a;
  modal(`<h2>${nw?'Add an account or card':esc(a.name)}</h2><p class="sub">Imports keep the balance up to date. What you type here is used until a newer statement arrives.</p><div class="frm">
  <div class="fld"><label for="sbt">Type</label>${sel('sbt',[['bank','Bank account or cash'],['card','Credit card']],a.type,'data-change="sbre"')}</div><div class="fld"><label for="sbm">Owner</label>${sel('sbm',memberOpts(),a.member)}</div>
  <div class="fld full"><label for="sbn">Name</label><input id="sbn" value="${esc(a.name)}" placeholder="${card?'e.g. HDFC Regalia':'e.g. HDFC Savings'}"></div>
  <div class="fld"><label for="sbb">Bank</label><input id="sbb" value="${esc(a.bank||'')}" placeholder="e.g. ICICI"></div><div class="fld"><label for="sbno">Last 4 digits</label><input id="sbno" inputmode="numeric" maxlength="4" value="${esc(a.no||'')}" placeholder="Matches statements to it"></div>
  <div class="fld"><label for="sbc2">Currency</label>${sel('sbc2',curOpts(),c,'data-change="sbre"')}</div>${c!==S.cur?`<div class="fld"><label for="sbr">1 ${c} in ${S.cur}</label><input id="sbr" type="number" step="any" min="0" inputmode="decimal" value="${rate(c)||''}" placeholder="Today's rate"></div>`:''}
  <div class="fld"><label for="sbv">${card?'Amount owed now':'Balance'} (${c})</label><input id="sbv" inputmode="decimal" value="${b==null?'':card?Math.abs(b):b}" placeholder="Leave empty if unknown"></div><div class="fld"><label for="sbd">As of</label><input id="sbd" type="date" value="${today()}"></div>
  ${card?`<div class="fld"><label for="sbl">Credit limit</label><input id="sbl" type="number" min="0" inputmode="decimal" value="${a.limit||''}"></div><div class="fld"><label for="sbdue">Payment due on day</label><input id="sbdue" type="number" min="1" max="31" value="${a.due||''}" placeholder="1 to 31"></div>`:''}
  ${nw?'':`<div class="fld full"><label class="chk"><input type="checkbox" id="sbc" ${a.closed?'checked':''}> This account is closed. Keep its history but leave it out of net worth.</label></div>`}</div>
  <div class="acts">${nw?'':`<button class="btn danger" data-act="acctdel" data-id="${a.id}">Delete</button>`}<span class="grow"></span><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="sbsave" data-id="${a.id||''}">Save</button></div>`)}
function acctSave(id){const g=i=>$('#'+i)?String($('#'+i).value).trim():'',v=parseFloat(g('sbv').replace(/,/g,'')),name=g('sbn'),nb=canonBank(g('sbb')),nm=g('sbm'),c=g('sbc2'),type=g('sbt');let a=S.accts.find(x=>x.id===id);const nw=!a;
  if(!name&&!nb)return toast('Give it a name');if(c!==S.cur){const r=parseFloat(g('sbr'));if(!(r>0))return toast(`Enter how much 1 ${c} is worth in ${S.cur}`);if(r!==rate(c))E.setRate(S.rates,c,today(),r)}
  if(nw){a={id:uid()};S.accts.push(a)}const before=nw?null:curBal(a);
  Object.assign(a,{name:name||`${nb} ${type==='card'?'Card':'Savings'}`,type,cur:c===S.cur?undefined:c,no:g('sbno').replace(/\D/g,'').slice(-4)||undefined});
  if(type==='card'){a.limit=+g('sbl')||undefined;const d=Math.round(+g('sbdue'));a.due=d>=1&&d<=31?d:undefined}
  if(isFinite(v)){const n=type==='card'?-Math.abs(v):v;if(before==null||Math.abs(n-before)>0.004){a.bal=n;a.balAsOf=g('sbd')||today();a.balSrc='me'}}
  if($('#sbc'))a.closed=$('#sbc').checked||undefined;
  if(nb!==(a.bank||'')){if(a.bank&&nb&&!nw)renameBank(a.bank,nb,a.member);else a.bank=nb||undefined}
  if(nm!==a.member){for(const t of S.tx)if(t.acct===a.id)t.m=nm;a.member=nm}
  repairData();save();render();if(S.ax&&nw){S.ax.m=a.member;S.ax.acct=a.id;payForm()}else if(S.imp&&nw){S.imp.acct=a.id;showImport()}else closeModal();toast('Saved')}

/* ---------- cards ---------- */
function cards(){const cs=S.accts.filter(a=>a.type==='card'&&!a.closed&&inMember({m:a.member})),rg=getRange();
  if(!cs.length)return empty('No credit cards yet','Import a card statement (PDF, Excel or CSV). The card number, limit, amount due and due date are read from it when it prints them.','<button class="btn" data-act="acctnew" data-v="card">Add a card by hand</button>');
  const by=new Map();if(rg)for(const t of HTX())if(cs.some(c=>c.id===t.acct))(by.get(t.acct)||by.set(t.acct,[]).get(t.acct)).push(t);
  const L=cs.map(c=>{const a=by.get(c.id)||[],b=curBal(c),owed=b==null?null:Math.max(0,-toHome(b,acur(c)));return{c,cur:rg?within(a,rg.from,rg.end):[],prv:rg&&rg.prevOk?within(a,rg.pf,rg.pt):[],owed,lim:c.limit?toHome(c.limit,acur(c)):0,due:c.dueOn&&c.dueOn>=today()?{d:c.dueOn,n:daysBetween(today(),c.dueOn)}:c.due?(n=>({d:iso(n.date),n:n.days}))(nextDue(c.due)):null}});
  const T=L.reduce((a,x)=>a+sums(x.cur).sp,0),Tp=L.reduce((a,x)=>a+sums(x.prv).sp,0),ow=L.filter(x=>x.owed!=null).reduce((a,x)=>a+x.owed,0),lim=L.filter(x=>x.lim&&x.owed!=null),lt=lim.reduce((a,x)=>a+x.lim,0),lu=lim.reduce((a,x)=>a+x.owed,0),nd=L.filter(x=>x.due).sort((a,b)=>a.due.n-b.due.n)[0];
  const st=(l,v,d)=>`<div class="card stat s3"><span class="sl">${l}</span><span class="sv num">${v}</span><span class="ss">${d}</span></div>`;
  return`<div class="grid">${st('Spent on cards',money(T),rg?delta(T,Tp,false,rg):'')}${st('Owed now',money(ow),`<span>${plur(L.filter(x=>x.owed!=null).length,'card')} with a balance</span>`)}${st('Limit used',lt?pc(lu,lt)+'%':'—',`<span>${lt?`${compact(lu)} of ${compact(lt)}. Under 30% is good for your credit score`:'Add limits to see this'}</span>`)}${st('Next payment',nd?fd(nd.due.d,false):'—',`<span>${nd?esc(nd.c.name)+' · '+dueTxt(nd.due.n):'Set a due day on a card'}</span>`)}
   ${L.map(({c,cur,prv,owed,lim,due})=>{const sp=sums(cur).sp,cats=byCat(cur).slice(0,5),mx=cats[0]?cats[0][1]:1,u=lim&&owed!=null?pc(owed,lim):null;
    return`<section class="card s6"><div class="ch"><div><h2 class="h">${esc(c.name)}</h2><div class="cs">${ownTag(c.member)}${c.no?` ••${esc(c.no)}`:''}</div></div><button class="btn sm" data-act="setbal" data-id="${c.id}">Edit</button></div>
     <div class="cnum"><div><span class="sl">Spent</span><b class="num">${money(sp)}</b>${rg?`<span class="ss">${delta(sp,sums(prv).sp,false,rg)}</span>`:''}</div><div><span class="sl">Owed now</span><b class="num">${owed==null?'—':money(owed)}</b>${owed==null?'<span class="ss"><span>import a statement or set it</span></span>':''}</div></div>
     ${u!=null?`<div class="prog" style="--c:var(--${u>70?'out':u>30?'warn':'in'})"><i style="width:${Math.min(100,u)}%"></i></div><p class="faint">${u}% of the ${compact(lim)} limit used</p>`:''}
     <div class="duerow"><span>${due?`Payment due ${fd(due.d,false)}${c.dueAmt&&c.dueOn===due.d?` · ${money2(c.dueAmt,acur(c))}`:''}`:'No due day set'}</span>${due?`<span class="tg ${due.n<=5?'warn':''}">${dueTxt(due.n)}</span>`:`<button class="btn sm link" data-act="setbal" data-id="${c.id}">Set it</button>`}</div>
     <div class="rows">${cats.map(([n,v])=>`<button class="crow one" data-act="cardcat" data-id="${c.id}" data-v="${esc(n)}"><span class="dot" style="--c:${CC[n]}"></span><span class="nm">${esc(n)}</span><span class="cbar" style="--c:${CC[n]}"><i style="width:${v/mx*100}%"></i></span><span class="num">${money(v)}</span></button>`).join('')||'<p class="muted">No spending in this period.</p>'}</div></section>`}).join('')}</div>`}
const dueTxt=n=>n===0?'today':n===1?'tomorrow':'in '+n+' days';

/* ---------- investments ---------- */
function inv(){const hs=HH().filter(inMember);
  if(!hs.length)return empty('No investments tracked yet','Import a broker or mutual fund holdings file, a bank statement that lists deposits, or an NPS statement. PPF, Sukanya, LIC and others can be added by hand.','<button class="btn" data-act="addhold">Add by hand</button>');
  const W=hs.reduce((a,h)=>a+h.value,0),I=hs.reduce((a,h)=>a+h.invested,0),G=W-I,t0=today();
  const byT=HT.map(([n,c])=>{const l=hs.filter(h=>h.type===n);return[n,l.reduce((a,h)=>a+h.value,0),c,l.reduce((a,h)=>a+h.invested,0)]}).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
  const byM=S.members.map(m=>[m.name,hs.filter(h=>h.m===m.id).reduce((a,h)=>a+h.value,0),m.color]).filter(x=>x[1]>0),risk=byT.filter(x=>['Stocks','Mutual Funds'].includes(x[0])).reduce((a,x)=>a+x[1],0),lock=byT.filter(x=>['PPF','EPF','NPS','Sukanya Samriddhi','LIC / Insurance'].includes(x[0])).reduce((a,x)=>a+x[1],0);
  const d0=new Date(),fy=fyStart(d0.getFullYear(),d0.getMonth()+1),lim=hs.filter(h=>LIMITS[h.type]&&h.fy!=null),up=hs.filter(h=>h.maturity&&h.maturity>=t0).sort((a,b)=>a.maturity<b.maturity?-1:1).slice(0,6);
  const st=(l,v,d,c='')=>`<div class="card stat s3"><span class="sl">${l}</span><span class="sv num ${c}">${v}</span><span class="ss">${d}</span></div>`,x100=v=>I?(v/I*100).toFixed(1)+'%':'—';
  setTimeout(()=>{const d=$('[data-donut]');if(d){d._d={items:byT,total:W||1,center:['Investments',compact(W)]};donut(d,byT,W||1,d._d.center)}});
  return`<div class="grid">${st('Worth now',tick(W),`<span>${plur(hs.length,'holding')}</span>`)}${st('You put in',tick(I),`<span>across ${plur(byT.length,'type')}</span>`)}${st('Gain',sgn(G),`<span class="chip ${G>=0?'good':'bad'}">${x100(G)}</span> <span>total, not per year</span>`,G>=0?'in':'out')}${st('Can move with the market',W?pc(risk,W)+'%':'—',`<span>${pc(lock,W)}% is locked in until a set date</span>`)}
   <section class="card s7"><div class="ch"><div><h2 class="h">What it is made of</h2><div class="cs">Share of the total and gain on each type</div></div></div><div class="split"><div class="donut" data-donut></div><div class="rows">${byT.map(([n,v,c,i])=>`<div class="lrow" data-seg="${esc(n)}"><span class="dot" style="--c:${c}"></span><span class="nm">${esc(n)}</span><span class="num">${compact(v)}</span><span class="pc">${pc(v,W)}%</span><span class="pc ${v-i>=0?'in':'out'}">${i&&Math.abs(v-i)>1?sgn((v-i)/i*100,z=>z.toFixed(0)+'%'):'—'}</span></div>`).join('')}</div></div></section>
   <section class="card s5">${byM.length>1?`<div class="ch"><div><h2 class="h">By person</h2></div></div><div class="rows">${byM.map(([n,v,c])=>`<div class="crow one"><span class="dot" style="--c:${c}"></span><span class="nm">${esc(n)}</span><span class="cbar" style="--c:${c}"><i style="width:${pc(v,W)}%"></i></span><span class="num">${compact(v)}</span></div>`).join('')}</div>`:''}
     <div class="ch"><div><h2 class="h">Next to mature</h2></div></div><div class="rows">${up.map(h=>{const n=daysBetween(t0,h.maturity);return`<button class="lr lb" data-act="edithold" data-id="${h.id}"><span class="lm"><b class="ln">${esc(h.name)}</b><span class="lsub">${ownTag(h.m)} ${fd(h.maturity)} · ${n<90?`in ${n} days`:n<730?`in ${Math.round(n/30)} months`:`in ${(n/365).toFixed(1).replace('.0','')} years`}</span></span><span class="num">${money(h.value)}</span></button>`}).join('')||'<p class="muted">Nothing with a maturity date.</p>'}</div></section>
   ${lim.length?`<section class="card s12"><div class="ch"><div><h2 class="h">Deposits this financial year</h2><div class="cs">${fyLabel(fy)}, against the yearly limit that earns a tax benefit</div></div></div><div class="lims">${lim.map(h=>{const l=LIMITS[h.type],p=Math.min(100,pc(h.fy,l));return`<div><b>${esc(h.type==='Sukanya Samriddhi'?'Sukanya':h.type)}</b> ${ownTag(h.m)}<div class="prog" style="--c:${p>=100?'var(--in)':'var(--accent)'}"><i style="width:${p}%"></i></div><small>${money(h.fy)} of ${money(l)}${p<100?` · ${compact(l-h.fy)} left`:' · full'}</small></div>`}).join('')}</div></section>`:''}
   <section class="card s12"><div class="ch"><div><h2 class="h">Holdings</h2><div class="cs">Largest first</div></div><button class="btn sm" data-act="addhold">+ Add investment</button></div><div class="scroll"><table class="tbl"><thead><tr><th>Name</th><th>Type</th><th>Owner</th><th class="r">You put in</th><th class="r">Worth now</th><th class="r">Gain</th><th></th></tr></thead><tbody>
   ${hs.slice().sort((a,b)=>b.value-a.value).map(h=>{const g=h.value-h.invested;return`<tr><td><b>${esc(h.name)}</b></td><td><span class="tg" style="--c:${HC[h.type]||'#999'}">${esc(h.type)}</span></td><td>${ownTag(h.m)}</td><td class="r num">${money2(h.invested)}</td><td class="r num">${money2(h.value)}${h.cu?`<small>${money2(h.nat,h.cu)}</small>`:''}</td><td class="r num ${Math.abs(g)<0.5?'faint':g>=0?'in':'out'}">${Math.abs(g)<0.5?'—':sgn(h.invested?g/h.invested*100:0,z=>z.toFixed(1)+'%')}</td><td class="r"><button class="btn sm" data-act="edithold" data-id="${h.id}">Edit</button></td></tr>`}).join('')}</tbody></table></div></section></div>`}

/* ---------- recurring ---------- */
function rec(){const r=recurring();if(!r.length)return empty('No repeating payments found yet','They show up after three or more matching payments at a steady pace.');
  const o=r.filter(x=>x.sign<0),i=r.filter(x=>x.sign>0),ot=o.reduce((a,x)=>a+x.monthly,0),it=i.reduce((a,x)=>a+x.monthly,0),subs=o.filter(x=>x.cat==='Subscriptions'),up=o.filter(x=>x.chg>x.amt*.05),b=bounds();
  const st=(l,v,d,c='')=>`<div class="card stat s3"><span class="sl">${l}</span><span class="sv num ${c}">${v}</span><span class="ss"><span>${d}</span></span></div>`;
  const list=a=>`<div class="scroll"><table class="tbl rtbl"><thead><tr><th>Name</th><th>How often</th><th class="r">Usually</th><th class="r">A year</th><th class="r">Last paid</th><th class="r">Next</th></tr></thead><tbody>${a.map(x=>`<tr><td><button class="nmb" data-act="payee" data-v="${esc(x.k)}"><span class="dot" style="--c:${CC[x.cat]}"></span>${esc(pretty(x.k))}</button>${Math.abs(x.chg)>x.amt*.05?` <span class="chip ${(x.chg>0)===(x.sign<0)?'bad':'good'}">${x.chg>0?'▲':'▼'} ${money(Math.abs(x.chg))}</span>`:''}</td><td>${x.cad}</td><td class="r num">${money(x.amt)}</td><td class="r num muted">${compact(x.monthly*12)}</td><td class="r num muted">${fd(x.last,false)}</td><td class="r num">${fd(x.next,false)}${x.next<b.mx?' <span class="tg warn">late</span>':''}</td></tr>`).join('')}</tbody></table></div>`;
  return`<div class="grid">${st('Fixed every month',money(ot),`${money(ot*12)} a year`)}${st('Subscriptions',money(subs.reduce((a,x)=>a+x.monthly,0)),plur(subs.length,'service')+' a month')}${st('Regular income',money(it),it?`fixed costs take ${pc(ot,it)}% of it`:'none found','in')}${st('Got more expensive',String(up.length),up.length?listN(up.map(x=>pretty(x.k)),2):'no change in recent payments')}
   <section class="card s12"><div class="ch"><div><h2 class="h">Bills, EMIs, SIPs and subscriptions</h2><div class="cs">An arrow marks a last payment that differs from the usual amount. “Late” means the expected date passed before your data ends.</div></div></div>${list(o)}</section>
   ${i.length?`<section class="card s12"><div class="ch"><div><h2 class="h">Regular income</h2></div></div>${list(i)}</section>`:''}</div>`}
let RC=null,RCk='';function recurring(){const k=S.tx.length+'|'+S.member+'|'+S._rv;if(RCk!==k){RC=recurring0();RCk=k}return RC}
function recurring0(){const g={};for(const t of base()){if(t.cat==='Transfers'||t.cat===RECV)continue;const k=mkey(t.desc)+(t.amt<0?'-':'+');(g[k]||(g[k]=[])).push(t)}
  const mx=(bounds()||{}).mx||'';const out=[];
  for(const [k,a] of Object.entries(g)){if(a.length<3)continue;a.sort((x,y)=>x.d<y.d?-1:1);const am=a.map(t=>Math.abs(t.amt)).sort((x,y)=>x-y),md=am[Math.floor(am.length/2)];
    if(a.filter(t=>Math.abs(Math.abs(t.amt)-md)<=md*.25).length<a.length*.7)continue;
    const iv=[];for(let i=1;i<a.length;i++)iv.push(daysBetween(a[i-1].d,a[i].d));const si=iv.slice().sort((x,y)=>x-y),mi=si[Math.floor(si.length/2)];
    const cad=mi<=9?['Weekly',4.35]:mi<=17?['Every 2 weeks',2.17]:mi<=35?['Monthly',1]:mi<=100?['Quarterly',1/3]:mi>=330?['Yearly',1/12]:null;if(!cad)continue;
    const tol=Math.max(4,mi*.15);if(iv.filter(x=>Math.abs(x-mi)<=tol).length<iv.length*.6)continue;
    const last=a[a.length-1];if(daysBetween(last.d,mx)>mi*1.7)continue;
    out.push({k:k.slice(0,-1),sign:a[0].amt<0?-1:1,amt:md,cad:cad[0],monthly:md*cad[1],last:last.d,next:mi>=26&&mi<=35?E.shiftMonths(last.d,1):addDays(last.d,mi),cat:last.cat,n:a.length,chg:Math.round((Math.abs(last.amt)-md)*100)/100})}
  return out.sort((a,b)=>b.monthly-a.monthly)}
/* ---------- search everywhere (Ctrl K or /) ---------- */
let cmdSel=0,cmdList=[],cmdGroups=null;
const GI={'Do':'<path d="M13 2L3 14h8l-1 8 10-12h-8z"/>','Show':ICON.people,'Payments':ICON.tx,'Add':ICON.plus,'Accounts':ICON.bal,'Settings':ICON.gear};
/** "450 lunch meera hdfc" typed in the search box becomes a filled-in payment. */
function quickAdd(q){const m=q.trim().match(/^(?:add |spent |\+ ?)?(\d[\d,]*(?:\.\d{1,2})?)\s+(.*[a-z].*)$/i);if(!m)return null;let w=m[2].split(/\s+/),mem=null,ac=null,cur='';
  w=w.filter(x=>{const y=x.toLowerCase().replace(/^@/,'');if(!cur&&E.CURS.includes(y.toUpperCase())){cur=y.toUpperCase();return false}const p=S.members.find(k=>k.name.toLowerCase()===y);if(p&&!mem){mem=p;return false}return true});
  w=w.filter(x=>{const y=x.toLowerCase(),c=S.accts.filter(a=>!a.closed&&(!mem||a.member===mem.id)&&(a.name.toLowerCase().split(/\s+/).includes(y)||a.no===y));if(c.length&&(!ac||c.includes(ac))&&y!=='card'){ac=c.length===1||!ac?c[0]:ac;return false}return true});
  const desc=w.join(' ')||(ac?ac.name:'');return{amt:m[1].replace(/,/g,''),desc,cur,m:mem?mem.id:ac?ac.member:undefined,acct:ac?ac.id:undefined}}
function cmdItems(q){
  const go=k=>()=>{S.view=k;render();scrollTo(0,0)},nav=TABS.map(([k,l,ic])=>({g:'Go to',t:l,i:ic,run:go(k)})),sets=SETS.map(([k,l,ic,,,d])=>({g:'Settings',t:l,i:ICON[ic],kw:d,run:()=>k==='upd'?A.updpage():settings(k)}));
  const act=[['Add a payment',()=>A.add(),'expense spent income transfer'],['Import statements',()=>A.import(),'upload file pdf csv'],['Paste rows from a bank page or Excel',()=>A.paste(),'import'],['Sort payments without a category',()=>A.dtab({dataset:{v:'sort'}}),'uncategorised unsorted'],['Check for missing statements',()=>A.dtab({dataset:{v:'check'}}),'gaps data'],['Add an account or card',()=>A.acctnew({dataset:{}}),''],['Add an investment',()=>holdForm(),''],['Download a backup',()=>A.bkdl(),''],...(undoS?[[`Undo ${undoS.label}`,undo,'']]:[]),...(lockMeta?[['Lock now',lockNow,'']]:[]),['Theme: Light',()=>setTheme('light',$('#themebtn')),'half'],['Theme: Dark',()=>setTheme('dark',$('#themebtn')),'half'],['Theme: Total light',()=>setTheme('tlight',$('#themebtn')),''],['Theme: Total dark',()=>setTheme('tdark',$('#themebtn')),'']].map(([t,run,kw])=>({g:'Do',t,kw,run}));
  const mem=S.members.length>1?[{g:'Show',t:'Everyone',run:()=>{S.member='all';render()}},...S.members.map(m=>({g:'Show',t:m.name+' only',run:()=>{S.member=m.id;render()}}))]:[],acc=S.accts.map(a=>({g:'Accounts',t:a.name,i:a.type==='card'?ICON.cards:ICON.bal,sub:memOf(a.member).name,kw:`${a.bank||''} ${a.no||''}`,run:()=>A.acctx({dataset:{id:a.id}})}));
  const qq=q.trim().toLowerCase();if(!qq)return cmdGroups?[...nav,...act,...mem,...sets]:[...act.slice(0,6),...nav,...mem,...sets];
  const w=qq.split(/\s+/),hit=x=>w.every(a=>(x.t+' '+(x.kw||'')+' '+(x.sub||'')).toLowerCase().includes(a)),out=[],qa=quickAdd(q);
  if(!cmdGroups&&S.tx.length){const o=E.parseQuery(q,today());if(o.any){const r=searchTx(o).sort((a,b)=>a.d<b.d?1:-1),v=r.reduce((a,t)=>a+t.amt,0);r.slice(0,7).forEach(t=>out.push({g:'Payments',t:t.desc,sub:`${fd(t.d)} · ${txAmt(t)} · ${memOf(t.m).name}`,run:()=>A.txopen({dataset:{id:t.id}})}));if(r.length)out.push({g:'Payments',t:`See all ${plur(r.length,'match','matches')}`,sub:`${sgn(v)} in total`,i:ICON.search,run:()=>{S.member='all';gotoTx({q})}})}}
  if(!cmdGroups&&qa)out.push({g:'Add',t:`Add ${money(+qa.amt,qa.amt.includes('.')?2:0,qa.cur||undefined)} for “${qa.desc}”`,sub:[qa.m&&memOf(qa.m).name,qa.acct&&acctOf(qa.acct).name].filter(Boolean).join(' · '),run:()=>payForm(Object.fromEntries(Object.entries(qa).filter(x=>x[1])))});
  return[...[...nav,...act,...mem,...acc,...sets].filter(hit).slice(0,8),...out]}
function drawCmd(){cmdList=cmdItems($('#cmdq').value);if(cmdGroups)cmdList=cmdList.filter(x=>cmdGroups.includes(x.g)||x.g==='Settings');cmdSel=Math.min(cmdSel,Math.max(0,cmdList.length-1));let last='';
  $('#cmdl').innerHTML=cmdList.length?cmdList.map((x,i)=>{const h=x.g!==last?`<div class="cg" role="presentation">${esc(x.g)}</div>`:'';last=x.g;return h+`<button class="ci" role="option" data-i="${i}" aria-selected="${i===cmdSel}">${svg(x.i||GI[x.g]||'',18)}<span class="ct">${esc(x.t)}</span>${x.sub?`<small>${esc(x.sub)}</small>`:''}</button>`}).join(''):'<div class="empty">Nothing found</div>';
  const s=$('#cmdl .ci[aria-selected=true]');if(s)s.scrollIntoView({block:'nearest'})}
function openCmd(q='',groups=null){cmdGroups=groups;cmdSel=0;$('#cmd').hidden=false;$('#cmdq').value=q;drawCmd();setTimeout(()=>$('#cmdq').focus(),20)}
function closeCmd(){$('#cmd').hidden=true}
function runCmd(i){const x=cmdList[i];if(!x)return;closeCmd();x.run()}
/* ---------- parsing ---------- */
function parseCSV(text,delim){const rows=[];let r=[],f='',q=false;text=text.replace(/^﻿/,'');
  for(let i=0;i<text.length;i++){const c=text[i];if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;else if(c===delim){r.push(f);f=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;r.push(f);f='';rows.push(r);r=[]}else f+=c}
  if(f!==''||r.length){r.push(f);rows.push(r)}return rows}
const MON='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
function parseDate(s,order,defY){s=String(s??'').trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?$/i,'').replace(/T.*$/,'');if(!s)return null;let m,y,mo,d;const ok=()=>mo>=1&&mo<=12&&d>=1&&d<=31?`${y}-${pad(mo)}-${pad(d)}`:null;
  if(m=s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/)){y=+m[1];mo=+m[2];d=+m[3];return ok()}
  if(m=s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/)){y=+m[3];if(y<100)y+=2000;if(order==='mdy'){mo=+m[1];d=+m[2]}else{d=+m[1];mo=+m[2]}return ok()}
  if(m=s.match(/^(\d{1,2})[ \-\/.]([A-Za-z]{3,9})\.?[ ,\-\/.]*(\d{2,4})?$/)){mo=MON.indexOf(m[2].slice(0,3).toLowerCase())+1;if(!mo)return null;d=+m[1];y=m[3]?+m[3]:defY;if(y<100)y+=2000;return ok()}
  if(m=s.match(/^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,?(?: (\d{2,4}))?$/)){mo=MON.indexOf(m[1].slice(0,3).toLowerCase())+1;if(!mo)return null;d=+m[2];y=m[3]?+m[3]:defY;if(y<100)y+=2000;return ok()}
  if(defY&&(m=s.match(/^(\d{1,2})[\/.\-](\d{1,2})$/))){y=defY;if(order==='mdy'){mo=+m[1];d=+m[2]}else{d=+m[1];mo=+m[2]}return ok()}
  return null}
function num(s){if(typeof s==='number')return s;if(s==null)return NaN;s=String(s).trim();if(!s||/^[-–—]+$/.test(s))return NaN;let neg=false;
  if(/^\(.*\)$/.test(s))neg=true;if(/\bDR\b|\bD$/i.test(s))neg=true;if(s.includes('-')||s.includes('−'))neg=true;
  s=s.replace(/[^0-9.,]/g,'');if(!s)return NaN;const lc=s.lastIndexOf(','),ld=s.lastIndexOf('.');
  if(lc>-1&&ld>-1){s=lc>ld?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'')}else if(lc>-1){s=/,\d{1,2}$/.test(s)&&(s.match(/,/g)||[]).length===1?s.replace(',','.'):s.replace(/,/g,'')}
  const v=parseFloat(s);return isNaN(v)?NaN:neg?-v:v}
function guessOrder(vals){let dm=0,md=0;for(const v of vals){const m=String(v).match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-]\d{2,4}/);if(!m)continue;if(+m[1]>12)dm++;else if(+m[2]>12)md++}
  return dm>md?'dmy':md>dm?'mdy':(S.order||'dmy')}
function prepTable(rows){rows=rows.map(r=>r.map(c=>c==null?'':String(c).trim())).filter(r=>r.some(c=>c));
  let hi=-1;for(let i=0;i<Math.min(rows.length,40);i++){const r=rows[i],j=r.join('|').toLowerCase();if(r.filter(Boolean).length>=3&&/date|txn/.test(j)&&/amount|debit|credit|withdraw|deposit|narration|description|particular|dr|cr/.test(j)){hi=i;break}}
  if(hi<0)for(let i=0;i<Math.min(rows.length,40);i++){const j=rows[i].join('|').toLowerCase();if(rows[i].filter(Boolean).length>=3&&/qty|quantity|units|isin|instrument|symbol|scheme/.test(j)&&/ltp|avg|invested|current|nav|value|price/.test(j)){hi=i;break}}
  if(hi<0){const w=Math.max(...rows.slice(0,20).map(r=>r.length),1);return{header:Array.from({length:w},(_,i)=>`Column ${i+1}`),pre:'',rows:rows.filter(r=>r.filter(Boolean).length>=2)}}
  const header=rows[hi];return{header,pre:rows.slice(0,hi).map(r=>r.filter(Boolean).join(' ')).join('\n'),rows:rows.slice(hi+1).filter(r=>r.filter(Boolean).length>=2)}}
function detectKind(t){const j=t.header.join('|').toLowerCase();if(/qty|quantity|units|isin|instrument|scheme/.test(j)&&/ltp|avg|invested|current|nav|market value|cur\.? val/.test(j)&&!/\bdate\b|narration|debit|credit|withdraw/.test(j))return'hold';return'tx'}
function detectMap(t){const h=t.header.map(x=>x.toLowerCase()),f=re=>h.findIndex(x=>re.test(x));
  const m={date:f(/txn date|transaction date|value date|^date|date/),desc:f(/narration|description|particular|detail|payee|merchant|memo|remarks|transaction remarks/),debit:f(/withdraw|debit|paid out|money out|\bdr\b/),credit:f(/deposit|credit|paid in|money in|\bcr\b/),amt:-1,bal:f(/balance|\bbal\b/)};
  m.amt=h.findIndex((x,i)=>/amount|amt|value/.test(x)&&!/balance|closing|date|\bdt\b/.test(x)&&i!==m.debit&&i!==m.credit&&i!==m.date);
  if((m.debit>=0||m.credit>=0)&&m.amt>=0&&!/^amount$/.test(h[m.amt]))m.amt=-1;
  if(m.debit>=0&&m.credit>=0&&m.debit===m.credit){m.credit=-1}
  const rows=t.rows.slice(0,60),w=t.header.length;
  if(m.date<0){let b=0;for(let c=0;c<w;c++){const n=rows.filter(r=>parseDate(r[c],'dmy',2026)).length;if(n>b){b=n;m.date=c}}}
  if(m.amt<0&&m.debit<0&&m.credit<0){let b=0;for(let c=0;c<w;c++){if(c===m.date||c===m.bal)continue;const n=rows.filter(r=>!isNaN(num(r[c]))&&/\d/.test(r[c])).length;if(n>b){b=n;m.amt=c}}}
  if(m.desc<0){let b=0;for(let c=0;c<w;c++){if([m.date,m.amt,m.debit,m.credit,m.bal].includes(c))continue;const l=rows.reduce((a,r)=>a+(r[c]||'').length,0);if(l>b){b=l;m.desc=c}}}
  return m}
function buildTx(imp){const {table:t,map:m}=imp;const order=imp.order;const out=[];let bad=0;
  for(const r of t.rows){const d=parseDate(r[m.date],order,imp.defY);if(!d){if(r.filter(Boolean).length>2)bad++;continue}
    let a=NaN;if(m.debit>=0||m.credit>=0){const dv=m.debit>=0?Math.abs(num(r[m.debit])||0):0,cv=m.credit>=0?Math.abs(num(r[m.credit])||0):0;if(dv||cv)a=cv-dv}
    if(isNaN(a)&&m.amt>=0)a=num(r[m.amt]);if(isNaN(a)||a===0){bad++;continue}
    if(imp.flip)a=-a;let desc=(m.desc>=0?r[m.desc]:'')||r.filter((c,i)=>i!==m.date&&isNaN(num(c))).join(' ');desc=desc.replace(/\s+/g,' ').trim()||'Transaction';
    const b=m.bal>=0?cellBal(r[m.bal]):undefined;out.push({d,desc,amt:Math.round(a*100)/100,...(b!==undefined?{b}:{})})}
  return{txs:out,bad}}
function buildHold(imp){const t=imp.table,h=t.header.map(x=>x.toLowerCase()),f=re=>h.findIndex(x=>re.test(x));
  const c={name:f(/instrument|symbol|scheme|company|name|security/),qty:f(/qty|quantity|units/),avg:f(/avg|average|buy|cost price|purchase/),ltp:f(/ltp|nav|price|cmp|close/),inv:f(/invested|investment|cost value|buy value|amount invested/),val:f(/current value|cur\.? val|market value|present value|current amount|value/)};
  const o=[];for(const r of t.rows){const name=r[c.name];if(!name||/^total/i.test(name))continue;const q=c.qty>=0?num(r[c.qty]):NaN;let inv=c.inv>=0?Math.abs(num(r[c.inv])):NaN,val=c.val>=0?Math.abs(num(r[c.val])):NaN;
    if(isNaN(inv)&&!isNaN(q)&&c.avg>=0)inv=q*Math.abs(num(r[c.avg]));if(isNaN(val)&&!isNaN(q)&&c.ltp>=0)val=q*Math.abs(num(r[c.ltp]));
    if(isNaN(val)&&!isNaN(inv))val=inv;if(isNaN(inv)&&!isNaN(val))inv=val;if(isNaN(val)||!val)continue;
    const fund=/fund|growth|direct|plan|inf\w{9}|index|etf|scheme|elss|sip/i.test(name+' '+r.join(' '));
    o.push({name:name.replace(/\s+/g,' '),type:/gold|sgb/i.test(name)?'Gold':fund?'Mutual Funds':'Stocks',invested:Math.round(inv),value:Math.round(val)})}
  return o}
const loaded={};
/* Libraries are vendored in /vendor (no third-party requests, strict CSP). */
function loadScript(file){return loaded[file]||(loaded[file]=new Promise((res,rej)=>{const el=document.createElement('script');el.src='vendor/'+file;el.onload=res;el.onerror=()=>{el.remove();delete loaded[file];rej(new Error('Could not load vendor/'+file+'. Make sure the vendor folder was uploaded.'))};document.head.appendChild(el)}))}
function askPassword(file,wrong){return new Promise(res=>{modal(`<h2>This PDF is password protected</h2><p class="sub">${esc(file)}. Banks usually set the password to a mix of your name, date of birth or card digits. It stays in your browser.</p>${wrong?'<p class="out">That password did not work. Try again.</p>':''}
  <div class="fld"><label for="pw">Password</label><input id="pw" type="password" autocomplete="off"></div><div class="acts"><button class="btn" data-act="pwcancel">Skip file</button><button class="btn primary" data-act="pwok">Unlock</button></div>`);
  window.__pw=res;setTimeout(()=>$('#pw')&&$('#pw').focus(),30)})}
async function pdfRows(file,buf){await loadScript('pdf.min.js');await loadScript('pdf.worker.min.js');
  if(!window.pdfjsWorker&&window['pdfjs-dist/build/pdf.worker'])window.pdfjsWorker=window['pdfjs-dist/build/pdf.worker'];
  pdfjsLib.GlobalWorkerOptions.workerSrc='vendor/pdf.worker.min.js';
  const task=pdfjsLib.getDocument({data:new Uint8Array(buf),isEvalSupported:false});
  task.onPassword=async(update,reason)=>{const pw=await askPassword(file.name,reason===2);if(pw==null){task.destroy();return}update(pw)};
  const doc=await task.promise;closeModal();const lines=[],pages=[];
  for(let p=1;p<=doc.numPages;p++){const pg=await doc.getPage(p),tc=await pg.getTextContent();const items=tc.items.filter(i=>i.str&&i.str.trim()).map(i=>({x:i.transform[4],y:i.transform[5],w:i.width,s:i.str}));pages.push(items);
    items.sort((a,b)=>b.y-a.y||a.x-b.x);const rows=[];for(const it of items){const r=rows.find(r=>Math.abs(r.y-it.y)<3);if(r)r.it.push(it);else rows.push({y:it.y,it:[it]})}
    rows.sort((a,b)=>b.y-a.y);for(const r of rows){r.it.sort((a,b)=>a.x-b.x);let s='',px=null;for(const it of r.it){if(px!==null)s+=it.x-px>6?'  ':(it.x-px>1?' ':'');s+=it.s;px=it.x+it.w}lines.push({t:s.trim(),y:r.y,p})}}
  let stmt=null;try{stmt=window.PFStmt?PFStmt.parse(pages):null}catch(e){console.error(e)}
  const text=lines.map(l=>l.t).join('\n'),ym=text.match(/\b(20\d{2})\b/g),defY=ym?+ym.sort((a,b)=>ym.filter(v=>v===b).length-ym.filter(v=>v===a).length)[0]:new Date().getFullYear();
  const dre=/^\s*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[ \-][A-Za-z]{3,9}[ \-,]*\d{0,4}|[A-Za-z]{3,9}\.? \d{1,2},? ?\d{0,4}|\d{1,2}[\/.]\d{1,2})(?=\s|$)/;
  const are=/(\(?-?[₹$]?\s?\d[\d,]*\.\d{2}\)?-?\s?(?:CR|DR|Cr|Dr|cr|dr)?)/g,hasAmt=/\d[\d,]*\.\d{2}/;
  const recs=[],others=[];
  for(const l of lines){const dm=l.t.match(dre);let rest='',am=[];if(dm){rest=l.t.slice(dm[0].length).replace(/^\s*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}[\/.]\d{1,2})\s+/,'');am=[...rest.matchAll(are)]}
    if(dm&&am.length)recs.push({l,dm,rest,am,pre:[],post:[]});else others.push(l)}
  /* narrations often wrap onto lines above or below the row that holds the date and amounts */
  for(const o of others){if(hasAmt.test(o.t)||dre.test(o.t))continue;let best=null,bd=13;
    for(const r of recs)if(r.l.p===o.p){const d=Math.abs(r.l.y-o.y);if(d<bd){bd=d;best=r}}
    if(best)(o.y>best.l.y?best.pre:best.post).push(o)}
  const out=[];let prevBal=null;
  for(const r of recs){const first=r.am[0];const inline=r.rest.slice(0,first.index);
    const desc=[...r.pre.sort((a,b)=>b.y-a.y).map(x=>x.t),inline,...r.post.sort((a,b)=>b.y-a.y).map(x=>x.t)].join(' ').replace(/\s+/g,' ').trim();if(desc.length<2)continue;
    const raw=first[0].trim(),v=Math.abs(num(raw));if(!v)continue;let sign;
    if(/CR\b/i.test(raw))sign=1;else if(/DR\b/i.test(raw)||/^\(|-/.test(raw))sign=-1;
    if(r.am.length>=2){const bal=Math.abs(num(r.am[r.am.length-1][0]));if(sign==null&&prevBal!=null)sign=bal<prevBal?-1:bal>prevBal?1:null;prevBal=bal}
    if(sign==null)sign=/deposit|salary|credit|refund|interest|received|reversal|cashback|payment (thank|received)/i.test(desc)?1:-1;
    out.push([r.dm[1].trim(),desc,String(sign*v),r.am.length>=2?r.am[r.am.length-1][0]:''])}
  return{header:['Date','Description','Amount','Balance'],rows:out,defY,stmt,text}}
async function fileHash(f){try{const h=await crypto.subtle.digest('SHA-256',await f.arrayBuffer());return[...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,'0')).join('')}catch(e){return f.name+'|'+f.size}}
/* ---------- one file, read into { name, kind, … }: kind is tx (rows), stmt (bank PDF with accounts) or hold (investments) ---------- */
const cellBal=v=>{const n=num(v);return isNaN(n)?undefined:/\bcr\b/i.test(String(v))?Math.abs(n):n};
async function ingest(file){const ext=(file.name.split('.').pop()||'').toLowerCase();let table,defY=new Date().getFullYear(),meta={},pre='';
  try{if(ext==='pdf'){const r=await pdfRows(file,await file.arrayBuffer());if(r.stmt&&r.stmt.nps){const st=r.stmt;return{name:file.name,kind:'hold',who:st.who,holds:st.holdings.map(h=>({name:`NPS Tier ${st.tier} ••${String(h.number).slice(-4)}`,type:'NPS',invested:h.invested,value:h.value,asof:h.asof||undefined})),hash:await fileHash(file),size:file.size}}
    if(r.stmt)return{name:file.name,kind:'stmt',stmt:r.stmt,hash:await fileHash(file),size:file.size};if(!r.rows.length)throw new Error('No payments found in this PDF. It may be a scanned image. Try the Excel or CSV export from your bank.');table={header:r.header,rows:r.rows};defY=r.defY;pre=r.text;meta=E.readMeta(r.text)}
    else if(ext==='xlsx'||ext==='xls'){await loadScript('xlsx.full.min.js');const wb=XLSX.read(await file.arrayBuffer(),{type:'array'});let best=[];for(const n of wb.SheetNames){const r=XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,raw:false,defval:''});if(r.length>best.length)best=r}table=prepTable(best);pre=table.pre;meta=E.readMeta(pre)}
    else if(ext==='ofx'||ext==='qfx'){const tx=await file.text(),G=t=>(tx.match(new RegExp('<'+t+'>([^<\\r\\n]*)','i'))||[])[1]||'';const rows=[...tx.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)].map(m=>{const g=t=>(m[1].match(new RegExp('<'+t+'>([^<\\r\\n]*)','i'))||[])[1]||'';const d=g('DTPOSTED');return[`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}`,g('NAME')+' '+g('MEMO'),g('TRNAMT')]});table={header:['Date','Description','Amount'],rows};
      const lb=(tx.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]*)[\s\S]*?<DTASOF>(\d{8})/i)||[]);meta={type:/<CCSTMT/i.test(tx)?'card':'bank',no:G('ACCTID').replace(/\D/g,'').slice(-4)||undefined,cur:G('CURDEF').trim().toUpperCase()||undefined,bal:lb[1]?parseFloat(lb[1]):undefined,balOn:lb[2]?`${lb[2].slice(0,4)}-${lb[2].slice(4,6)}-${lb[2].slice(6)}`:undefined,sure:true}}
    else{const tx=await file.text();const l=tx.split(/\r?\n/).slice(0,30).join('\n');const dl=[['\t',(l.match(/\t/g)||[]).length],[';',(l.match(/;/g)||[]).length],[',',(l.match(/,/g)||[]).length]].sort((a,b)=>b[1]-a[1])[0][0];table=prepTable(parseCSV(tx,dl));pre=table.pre;meta=E.readMeta(pre)}
    if(!table.rows.length)throw new Error('No rows found in this file.');
  }catch(e){toast(e.message||'Could not read the file');console.error(e);return{name:file.name,err:e.message||'Could not read the file'}}
  const kind=detectKind(table),imp={name:file.name,table,kind,defY,meta,bank:bankIn(pre+' '+file.name),hash:await fileHash(file),size:file.size};
  if(kind==='tx'){imp.map=detectMap(table);imp.order=guessOrder(table.rows.map(r=>r[imp.map.date]));imp.flip=false;
    imp.acctType=meta.sure?meta.type:/card|credit/i.test(file.name)?'card':'bank';
    const pr=buildTx(imp),run=E.checkRunning(pr.txs),pos=pr.txs.filter(t=>t.amt>0).length;
    if(run&&run.flip)imp.flip=true;else if(!(run&&run.usable)&&imp.map.debit<0&&imp.map.credit<0&&pr.txs.length>=8&&pos/pr.txs.length>.95&&imp.acctType==='card')imp.flip=true;
    matchAcct(imp)}
  else imp.holds=buildHold(imp);return imp}
/** The bank that issued a CSV or Excel file, from the lines above the table or the file name. */
const BKN=/\b(icici|hdfc|sbi|state bank of india|axis|kotak|idfc first|yes bank|bank of baroda|punjab national|canara|union bank|indusind|federal bank|bank of india|idbi|standard chartered|hsbc|rbl|au small finance|citi|amex|american express|emirates nbd|adcb|dbs|ocbc|wise|revolut|chase|barclays)\b/i;
const bankIn=s=>{const m=String(s).replace(/[_\-.]/g,' ').match(BKN);return m?canonBank(m[1]):''};
/* Which account the file belongs to: the number printed in it, a file imported before, balances that carry on, or payments already there. */
function matchAcct(i){const {txs}=buildTx(i),run=E.checkRunning(txs),m=i.meta,pr=S.uploads.find(u=>u.hash===i.hash&&u.acct);i.how='';i.acct='';
  const by=m.no&&S.accts.filter(a=>a.no===m.no&&a.type===(m.type||a.type)&&(!a.bank||!i.bank||a.bank===i.bank));
  if(by&&by.length===1){i.acct=by[0].id;i.how=`the file is for account ••${m.no}`}
  else if(pr&&S.accts.some(a=>a.id===pr.acct)){i.acct=pr.acct;i.how='you imported this file into it before'}
  else if(!m.no){const g=E.guessAccount(txs,run,S.accts,TXA());if(g){i.acct=g.id;i.how=g.why}}
  if(!i.acct&&(m.no||!S.accts.length))i.acct='new';
  i.nm=i.nm||`${i.bank||''} ${i.acctType==='card'?'Card':'Savings'}${m.no?' ••'+m.no:''}`.trim();i.cur=m.cur&&E.CURS.includes(m.cur)?m.cur:S.cur}
const pasteN=()=>'Pasted rows '+today()+'.csv';
async function takeFiles(files){if(!booted||frozen)return;let bad=[],n=files.length,k=0;for(const f of files){toast(n>1?`Reading ${++k} of ${n}: ${f.name}`:'Reading '+f.name+'…',{busy:1});let i;try{i=await ingest(f)}catch(e){console.error(e);i={name:f.name,err:'Could not read the file'}}if(i&&!i.err)S.queue.push(i);else if(i)bad.push(i)}
  if(bad.length&&(bad.length>1||S.queue.length))toast(`Could not read ${bad.map(b=>b.name).join(', ')}`);if(!S.queue.length&&!S.imp)return;if(!bad.length)hideToast();S.qn=(S.imp?S.qn||1:0)+S.queue.length;S.qi=S.imp?S.qi:0;if($('#modal').hidden)nextImport()}
function adoptBank(i){if(i.kind!=='stmt')return;const st=i.stmt;st.bank=canonBank(st.bank);
  const seen=new Set();for(const s of st.sections){const l4=String(s.number||'').slice(-4);if(!l4)continue;for(const a of S.accts)if(a.no===l4&&a.bank)seen.add(canonBank(a.bank))}
  const has=st.sections.some(s=>findAcct(s.number,st.bank)&&findAcct(s.number,st.bank).bank);
  if(seen.size===1&&!has){const b=[...seen][0];if(b!==st.bank){i.bankHint=`The statement read as ${st.bank||'no bank'}, but you already have this account number under ${b}, so ${b} is used. Change it below if that is wrong.`;st.bank=b;st.bankSure=true}}
  else if(!st.bankSure&&!has)i.bankHint='This statement does not clearly name its bank. Please check it below before importing.'}
function nextImport(){const i=S.queue.shift();if(!i){S.imp=null;closeModal();return}S.imp=i;S.qi=(S.qi||0)+1;adoptBank(i);showImport()}
const showImport=()=>{const i=S.imp;i.kind==='hold'?holdDialog():i.kind==='stmt'?stmtDialog():txDialog()};
const colSel=(id,t,cur)=>`<select id="${id}" data-change="impmap"><option value="-1">none</option>${t.header.map((h,i)=>`<option value="${i}" ${i===cur?'selected':''}>${esc(h||'Column '+(i+1))}</option>`).join('')}</select>`;
const impHead=(i,sub)=>`${S.qn>1?`<div class="qn">File ${S.qi} of ${S.qn}</div>`:''}<h2>Check before importing</h2><p class="sub"><b>${esc(i.name)}</b><br>${sub}</p>`;
const factL=l=>`<ul class="facts">${l.filter(Boolean).map(([k,t])=>`<li class="${k}">${svg(k==='ok'?ICON.check:k==='warn'?ICON.warn:ICON.info,15)}<span>${t}</span></li>`).join('')}</ul>`;
const priorOf=i=>S.uploads.find(u=>u.hash===i.hash),priorTxt=p=>`<b>You already imported this exact file on ${new Date(p.at).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})}.</b> Doing it again adds no payments twice.`;
/** How this file joins up with what is already there: the balance before it, or the days in between. */
function joinTxt(a,run,from){if(!a||!run||!run.usable)return null;const st=(a.st||[]).filter(s=>s.t<from).sort((x,y)=>x.t<y.t?1:-1)[0];if(!st||st.c==null)return null;const d=Math.round((run.opening-st.c)*100)/100;return Math.abs(d)<.5?['ok','It starts exactly where the last statement ended, so nothing is missing in between.']:['warn',`The last statement ended on ${money2(st.c,a.cur)} (${fd(st.t)}) but this one starts on ${money2(run.opening,a.cur)}. A statement in between is missing.`]}
const ST={new:['New','ok'],same:['Already there',''],similar:['Looks the same','warn']};
function txPlan(i){const {txs,bad}=buildTx(i),a=S.accts.find(x=>x.id===i.acct);i.txs=txs;i.run=E.checkRunning(txs);i.plan=E.planImport(a?TXA().get(a.id)||[]:[],txs);i.over=i.over||{};return{a,bad}}
const willAdd=(i,r,n)=>i.over[n]!=null?i.over[n]:r.st==='new';
function txDialog(){const i=S.imp,{a,bad}=txPlan(i),txs=i.txs,P=i.plan,add=P.filter((r,n)=>willAdd(i,r,n)),cn=k=>P.filter(r=>r.st===k).length,ds=txs.map(t=>t.d).sort(),run=i.run,isNew=i.acct==='new',cu=a?acur(a):i.cur,m=i.meta,prior=priorOf(i);
  const inn=add.reduce((x,r)=>x+(r.t.amt>0?r.t.amt:0),0),out=add.reduce((x,r)=>x-(r.t.amt<0?r.t.amt:0),0),view=i.tab||(add.length?'new':'all'),shown=P.map((r,n)=>[r,n]).filter(([r])=>view==='all'||(view==='new')===(r.st==='new')),uns=add.filter(r=>[RECV,'Other'].includes(categorize(r.t.desc,r.t.amt))).length;
  modal(`${impHead(i,'Read on this device. Nothing is uploaded anywhere.')}
  <div class="frm"><div class="fld full"><label for="iacct">Which account is this?</label><select id="iacct" data-change="iacct"><option value="" ${i.acct?'':'selected'} disabled>Choose an account…</option>${S.accts.filter(x=>!x.closed||x.id===i.acct).map(x=>`<option value="${x.id}" ${i.acct===x.id?'selected':''}>${esc(x.name)} · ${esc(memOf(x.member).name)}</option>`).join('')}<option value="new" ${isNew?'selected':''}>New account${isNew?': '+esc(i.nm):'…'}</option></select>${a&&i.how?`<small class="faint">Picked because ${esc(i.how)}.</small>`:!i.acct?'<small class="out">The file does not say which account it is from.</small>':''}</div>
   ${isNew?`<div class="fld"><label for="inm">Account name</label><input id="inm" value="${esc(i.nm||'')}" placeholder="e.g. HDFC Regalia card"></div><div class="fld"><label for="ity">Type</label>${sel('ity',[['bank','Bank account'],['card','Credit card']],i.acctType)}</div><div class="fld"><label for="imem">Belongs to</label>${sel('imem',stmtOwnerOpts(),i.mem||(S.member!=='all'?S.member:S.members.length===1?S.members[0].id:''))}</div><div class="fld"><label for="icur">Currency</label>${sel('icur',curOpts(),i.cur)}</div>`:''}</div>
  ${factL([prior&&['info',priorTxt(prior)],txs.length?['ok',`<b>${plur(txs.length,'payment')}</b> from ${fspan(ds[0],ds[ds.length-1])}${bad?`, ${plur(bad,'other row')} skipped`:''}`]:['warn','No payments found. Check the columns below.'],
    run&&run.usable&&!run.verified&&!run.bad.length?['info',`Only one row, so there is nothing to check it against. Balance after it: <b>${money2(run.closing,cu)}</b>.`]:!run?['info','The file has no balance column, so it cannot be proven complete.']:run.verified?['ok',`Every row matches the running balance: ${money2(run.opening,cu)} at the start, <b>${money2(run.closing,cu)}</b> at the end.`]:run.usable?['warn',`${plur(run.bad.length,'row')} do not match the running balance (first on ${fd(run.bad[0].d)}). Rows may be missing in the file.`]:['warn','The balance column does not add up with these amounts. Check the columns and signs below.'],
    joinTxt(a,run,ds[0]),m.due!=null&&['ok',`Card bill: <b>${money2(m.due,cu)}</b> due${m.dueDate?' on '+esc(m.dueDate):''}${m.limit?`, limit ${money(m.limit,0,cu)}`:''}`],cn('similar')&&['info',`${plur(cn('similar'),'payment')} with the same day and amount ${cn('similar')===1?'is':'are'} already there under another description, so ${cn('similar')===1?'it is':'they are'} left out. Tick to add anyway.`],uns&&['info',`${plur(uns,'new payment')} will need a category from you. You can sort them right after.`]])}
  <div class="segc" role="group" aria-label="Show">${[['new',`New ${cn('new')}`],['old',`Already there ${cn('same')+cn('similar')}`],['all',`All ${P.length}`]].map(([k,l])=>`<button type="button" class="${view===k?'on':''}" data-act="imptab" data-v="${k}">${l}</button>`).join('')}</div>
  <div class="scroll prev"><table class="tbl"><tbody>${shown.slice(0,200).map(([r,n])=>`<tr class="${willAdd(i,r,n)?'':'off'}"><td><input type="checkbox" data-change="impinc" data-n="${n}" ${willAdd(i,r,n)?'checked':''} aria-label="Import ${esc(r.t.desc)}"></td><td class="nw2">${fd(r.t.d)}</td><td class="ell" title="${esc(r.t.desc)}">${esc(r.t.desc)}</td><td><span class="tg" style="--c:${CC[categorize(r.t.desc,r.t.amt)]}">${esc(categorize(r.t.desc,r.t.amt))}</span></td><td><span class="tg ${ST[r.st][1]}">${ST[r.st][0]}</span></td><td class="r num ${r.t.amt>0?'in':''}">${money2(r.t.amt,cu)}</td></tr>`).join('')||'<tr><td class="muted">Nothing here.</td></tr>'}</tbody></table></div>${shown.length>200?`<p class="faint">Showing the first 200 of ${shown.length}.</p>`:''}
  <details class="cols" ${!txs.length||(run&&!run.usable)||i.colsOpen?'open':''}><summary>Columns, dates and signs</summary><div class="frm"><div class="fld"><label for="mdate">Date column</label>${colSel('mdate',i.table,i.map.date)}</div><div class="fld"><label for="mdesc">Description column</label>${colSel('mdesc',i.table,i.map.desc)}</div><div class="fld"><label for="mamt">Amount column</label>${colSel('mamt',i.table,i.map.amt)}</div><div class="fld"><label for="mbal">Balance column</label>${colSel('mbal',i.table,i.map.bal)}</div><div class="fld"><label for="mdeb">Money out column</label>${colSel('mdeb',i.table,i.map.debit)}</div><div class="fld"><label for="mcre">Money in column</label>${colSel('mcre',i.table,i.map.credit)}</div><div class="fld"><label for="iorder">Dates are written</label>${sel('iorder',[['dmy','Day / Month / Year'],['mdy','Month / Day / Year']],i.order,'data-change="impmap"')}</div>
   <div class="fld full"><label class="chk"><input type="checkbox" id="iflip" data-change="impmap" ${i.flip?'checked':''}> Reverse signs. Tick when purchases show as money in, usual for card files.</label></div></div></details>
  <div class="acts sticky"><span class="faint">${add.length?`+${money(inn,0,cu)} in · −${money(out,0,cu)} out`:''}</span><span class="grow"></span><button class="btn" data-act="impcancel">Skip</button><button class="btn primary" data-act="impgo" ${txs.length?'':'disabled'}>${add.length?`Import ${plur(add.length,'payment')}`:'Import (adds nothing new)'}</button></div>`,'wide')}
const ownerByName=w=>{const ws=String(w||'').toLowerCase().split(/\s+/);const m=S.members.find(x=>ws.includes(x.name.toLowerCase()));return m&&m.id};
function holdDialog(){const i=S.imp;modal(`${impHead(i,'A holdings file. Entries with the same name and owner are updated, new ones are added.')}
  <div class="frm"><div class="fld"><label for="imem">Owner</label>${sel('imem',memberOpts(),S.member!=='all'&&S.member||ownerByName(i.who)||S.members[0].id)}</div></div>${i.who?`<p class="faint">The statement is in the name of ${esc(i.who)}. Check the owner above.</p>`:''}
  ${factL([i.holds.length?['ok',`<b>${plur(i.holds.length,'holding')}</b> worth ${money(i.holds.reduce((a,h)=>a+h.value,0))}`]:['warn','The columns were not recognised.']])}
  <div class="scroll prev"><table class="tbl"><thead><tr><th>Name</th><th>Type</th><th class="r">You put in</th><th class="r">Worth now</th></tr></thead><tbody>${i.holds.slice(0,100).map(h=>`<tr><td class="ell">${esc(h.name)}</td><td><span class="tg">${h.type}</span></td><td class="r num">${money(h.invested)}</td><td class="r num">${money(h.value)}</td></tr>`).join('')}</tbody></table></div>
  <div class="acts sticky"><span class="grow"></span><button class="btn" data-act="impcancel">Skip</button><button class="btn primary" data-act="holdgo" ${i.holds.length?'':'disabled'}>Update investments</button></div>`,'wide')}
/* ---- transfers between your own accounts ---- */
function unlinkXf(t){if(!t.xf)return;const p=S.tx.find(x=>x!==t&&x.xf===t.xf);for(const x of p?[t,p]:[t]){x.cat=x.xo||categorize(x.desc,x.amt);delete x.xf;delete x.xo}}
function fixXf(){const ids=new Map();for(const t of S.tx)if(t.xf)(ids.get(t.xf)||ids.set(t.xf,[]).get(t.xf)).push(t);for(const l of ids.values())if(l.length!==2)for(const t of l)unlinkXf(t)}
/* Same amount out of one account and into another within 3 days. Across currencies: the same value within 3%, only when there is one candidate. */
function matchTransfers(){S._rv=(S._rv||0)+1;const src=HTX(),raw=t=>t.nat!=null?Object.getPrototypeOf(t):t,min=S.cur==='INR'?500:5,cur=new Map(S.accts.map(a=>[a.id,acur(a)])),pool=src.filter(t=>!t.xf&&!t.xn&&Math.abs(t.amt)>=min&&t.cat!=='Investments'),out=pool.filter(t=>t.amt<0).sort((a,b)=>a.d<b.d?-1:1),used=new Set();let n=0;
  const ins=new Map(),k=t=>cur.get(t.acct)+Math.abs(t.nat??t.amt).toFixed(2);for(const t of pool)if(t.amt>0)(ins.get(k(t))||ins.set(k(t),[]).get(k(t))).push(t);
  const link=(o,i)=>{const id=uid();used.add(i.id);used.add(o.id);for(const t of [raw(o),raw(i)]){t.xo=t.cat;t.cat='Transfers';t.xf=id}n++};
  for(const o of out){const l=ins.get(k(o));if(!l)continue;const c=l.filter(i=>!used.has(i.id)&&i.acct!==o.acct&&Math.abs(daysBetween(o.d,i.d))<=3).map(i=>[Math.abs(daysBetween(o.d,i.d)),i]).sort((a,b)=>a[0]-b[0]);if(!c.length||(c.length>1&&c[0][0]===c[1][0]))continue;link(o,c[0][1])}
  if(new Set(cur.values()).size>1){const fin=pool.filter(t=>t.amt>0);for(const o of out){if(used.has(o.id))continue;const c=fin.filter(i=>!used.has(i.id)&&cur.get(i.acct)!==cur.get(o.acct)&&Math.abs(daysBetween(o.d,i.d))<=3&&Math.abs(i.amt+o.amt)<=-o.amt*.03);if(c.length===1)link(o,c[0])}}
  S._rv++;return n}
function xfCount(){return S.tx.filter(t=>t.xf).length/2}
/** Saves what a statement proves: the days it covers, its first and last balance, and whether every row added up. */
function addProof(a,p){a.st=(a.st||[]).filter(s=>!(s.f===p.f&&s.t===p.t));a.st.push(p);a.st.sort((x,y)=>x.t<y.t?-1:1)}
const setBal=(a,v,d,src)=>{if(v!=null&&d&&(!a.balAsOf||d>=a.balAsOf)){a.bal=v;a.balAsOf=d;a.balSrc=src}};
function addRows(i,a,plan,inc,src,catOf){let added=0,dup=0;plan.forEach((r,n)=>{if(!inc(r,n)){dup++;if(r.with&&r.with.b==null&&r.t.b!=null)r.with.b=r.t.b;return}
  S.tx.push({id:uid(),d:r.t.d,desc:r.t.desc,amt:r.t.amt,acct:a.id,m:a.member,cat:catOf(r.t),src,...(r.t.b!=null?{b:r.t.b}:{}),...(r.st!=='new'?{nd:1}:{})});added++});return{added,dup}}
const importNote=(o)=>[`Added ${o.added} transactions`,o.dup?`skipped ${o.dup} duplicates`:'',o.holds?`updated ${o.holds} investments`:'',o.removed?`removed ${plur(o.removed,'closed deposit')}`:'',o.kept?'kept newer investment data':'',o.xm?`matched ${plur(o.xm,'transfer')} between your accounts`:''].filter(Boolean);
function finishImport(o){regular();save();const nt=importNote(o);S._last={t:`${o.where}${o.from?': '+fspan(o.from,o.to):''}`,bits:[...nt,o.proof||''].filter(Boolean),src:o.src,added:o.added};toast(nt.join(', '));if(['settings','upd','vault'].includes(S.view))S.view='up';S.dtab='check';nextImportOrRender()}
function doImport(){readImp();const i=S.imp,m=i.meta;if(!i.acct)return toast('Choose which account this file is from');let a=S.accts.find(x=>x.id===i.acct);
  if(!a){if(!i.mem)return toast('Choose who this account belongs to');if(i.cur!==S.cur&&rate(i.cur)==null)toast(`Set a rate for ${i.cur} in Settings, Currencies`)}
  txPlan(i);mark(`import of ${i.name}`);const src=uid();if(!a){a={id:uid(),name:(i.nm||'').trim()||(i.acctType==='card'?'Credit card':'Bank account'),type:i.acctType,member:i.mem,cur:i.cur===S.cur?undefined:i.cur,src};S.accts.push(a)}
  if(!a.no&&m.no)a.no=m.no;if(!a.bank&&i.bank)a.bank=i.bank;
  const ds=i.txs.map(t=>t.d).sort(),from=ds[0],to=ds[ds.length-1],run=i.run,{added,dup}=addRows(i,a,i.plan,(r,n)=>willAdd(i,r,n),src,t=>categorize(t.desc,t.amt));
  if(run&&run.usable){addProof(a,{f:from,t:to,o:run.opening,c:run.closing,v:run.verified?1:0,src});setBal(a,run.closing,to,src)}
  if(m.bal!=null)setBal(a,m.bal,m.balOn||to,src);
  if(m.type==='card'&&a.type==='card'){if(m.limit)a.limit=m.limit;const dd=m.dueDate&&parseDate(m.dueDate,'dmy'),sd=(m.date&&parseDate(m.date,'dmy'))||to;if(dd){a.due=+dd.slice(8);if(!a.dueOn||dd>=a.dueOn){a.dueOn=dd;a.dueAmt=m.due}}if(m.due!=null&&!(run&&run.usable))setBal(a,-m.due,sd,src)}
  S.uploads.unshift({id:src,name:i.name,kind:'tx',at:Date.now(),hash:i.hash,acct:a.id,added,dup,total:i.txs.length,from,to,ok:run?run.verified?1:0:undefined});
  const xm=matchTransfers();finishImport({where:a.name,from,to,added,dup,xm,src,proof:run&&run.verified?'every row matches the running balance':''})}

/* ---------- bank statements read by column position (see js/statement.js) ---------- */
const sLabel=(st,s)=>`${st.bank||'Bank'} ${s.type} ••${String(s.number||'').slice(-4)||'----'}`.replace(' ••----','');
const findAcct=(no,bank)=>no&&S.accts.find(a=>a.no===String(no).slice(-4)&&(!a.bank||!bank||a.bank.toLowerCase()===bank.toLowerCase()));
function stmtCat(sec,t){if(sec.type==='PPF')return t.amt>0&&/int/i.test(t.desc)?'Income':'Transfers';return categorize(t.desc,t.amt)}
const secRows=s=>s.rows.map(r=>({d:r.d,desc:r.desc,amt:r.amt,...(r.bal!=null?{b:r.bal}:{})}));
function stmtHolds(st){return st.holdings.map(h=>{const l4=String(h.number).slice(-4),b=st.bank||'Bank';
  if(h.kind==='FD')return{name:`${b} FD ••${l4}`,type:'FD / RD',invested:Math.round(h.invested),value:Math.round(h.value),maturity:h.maturity||undefined,rate:h.rate};
  const sec=st.sections.find(x=>x.number===h.number),last=sec&&sec.rows.length?sec.rows[sec.rows.length-1].d:null,fy=last?fyStart(+last.slice(0,4),+last.slice(5,7)):null;
  const dep=sec&&fy!=null?sec.rows.filter(r=>r.amt>0&&!/int/i.test(r.desc)&&fyStart(+r.d.slice(0,4),+r.d.slice(5,7))===fy).reduce((a,r)=>a+r.amt,0):undefined;
  return{name:`${b} PPF ••${l4}`,type:'PPF',invested:h.invested,value:h.value,fy:dep}})}
/* Who a statement belongs to: the person selected on screen, else the owner of an account we already know, else ask. */
function stmtOwner(st){if(S.member!=='all')return S.member;for(const s of st.sections){const a=findAcct(s.number,st.bank);if(a&&a.member)return a.member}return S.members.length===1?S.members[0].id:''}
const stmtOwnerOpts=()=>S.members.length>1?[['','Choose a person…'],...memberOpts()]:memberOpts();
function stmtDialog(){const i=S.imp,st=i.stmt,prior=priorOf(i);i.pick=i.pick||st.sections.map(()=>true);if(i.hold==null)i.hold=true;const holds=stmtHolds(st);
  const card=(s,n)=>{const a=findAcct(s.number,st.bank),rows=secRows(s),inn=rows.reduce((x,r)=>x+(r.amt>0?r.amt:0),0),out=rows.reduce((x,r)=>x-(r.amt<0?r.amt:0),0),c=s.check,good=c.mismatched===0&&c.closingMatch!==false&&c.totalsMatch!==false,dup=a?E.planImport(TXA().get(a.id)||[],rows).filter(r=>r.st!=='new').length:0,j=joinTxt(a,{usable:s.opening!=null,opening:s.opening},rows[0].d);
    return`<label class="pickc"><input type="checkbox" data-change="stpick" data-n="${n}" ${i.pick[n]?'checked':''}><div><b>${esc(sLabel(st,s))}</b> ${a?`<span class="tg">goes into ${esc(a.name)}</span>`:'<span class="tg ok">new account</span>'}
     ${factL([['info',`<b>${plur(rows.length,'payment')}</b>, ${fspan(rows[0].d,rows[rows.length-1].d)} · <span class="in">${money(inn)} in</span> · <span class="out">${money(out)} out</span>`],dup&&['info',`${dup===rows.length?'All':dup} already imported, so ${dup===rows.length?'nothing is added twice':`only ${rows.length-dup} are new`}`],good?['ok',`Every row matches the running balance${c.totalsMatch?' and the statement totals':''}${s.closing!=null?`. Closing balance <b>${money2(s.closing)}</b>`:''}`]:['warn',`${plur(c.mismatched,'row')} do not match the running balance. Check the transactions after importing.`],j,s.type==='PPF'&&['info','Investment account: deposits count as transfers and interest as income, so nothing is counted twice.']])}</div></label>`};
  modal(`${impHead(i,`${esc(st.bank||'Bank')} statement with ${plur(st.sections.length,'account')}. Read on this device. Nothing is uploaded.`)}
  <div class="frm"><div class="fld"><label for="imem">Belongs to</label>${sel('imem',stmtOwnerOpts(),i.mem||stmtOwner(st))}</div><div class="fld"><label for="ibank">Bank</label><input id="ibank" value="${esc(st.bank||'')}" data-change="stbank" placeholder="e.g. ICICI" autocomplete="off">${i.bankHint?`<small class="${st.bankSure?'faint':'out'}">${esc(i.bankHint)}</small>`:''}</div></div>
  ${prior?factL([['info',priorTxt(prior)]]):''}${st.sections.map(card).join('')}
  ${holds.length?`<label class="pickc"><input type="checkbox" data-change="sthold" ${i.hold?'checked':''}><div><b>Update investments</b><p class="muted">${plur(holds.filter(h=>h.type==='FD / RD').length,'fixed deposit')} and ${holds.filter(h=>h.type==='PPF').length} PPF, worth ${money(holds.reduce((a,h)=>a+h.value,0))}. Deposits this statement no longer lists are treated as closed.</p></div></label>`:''}
  <div class="acts sticky"><span class="grow"></span><button class="btn" data-act="impcancel">Skip</button><button class="btn primary" data-act="stmtgo">Import</button></div>`,'wide')}
/* ---- statement holdings: a newer statement replaces older FD/PPF lists ---- */
const isStmHold=h=>h.stm||/ (FD|PPF) ••\d{4}$/.test(h.name);
function reconcileHolds(st,mem,asof,src){const bank=st.bank||'Bank',nh=stmtHolds(st),res={n:0,removed:0,kept:0};
  const mine=S.hold.filter(h=>h.m===mem&&isStmHold(h)&&h.name.toLowerCase().startsWith(bank.toLowerCase()+' '));
  if(mine.some(h=>h.asof&&h.asof>asof)){res.kept=1;return res}
  const keep=new Set(nh.map(h=>h.name.toLowerCase()));
  if(st.fdListed||nh.some(h=>h.type==='FD / RD')){const gone=mine.filter(h=>h.type==='FD / RD'&&!keep.has(h.name.toLowerCase()));if(gone.length){const ids=new Set(gone.map(h=>h.id));S.hold=S.hold.filter(h=>!ids.has(h.id));res.removed=gone.length}}
  for(const h of nh){const e=S.hold.find(x=>x.name.toLowerCase()===h.name.toLowerCase()&&x.m===mem);const rec={...h,stm:true,bank,asof};if(e)Object.assign(e,rec);else S.hold.push({id:uid(),m:mem,...rec,src});res.n++}
  return res}
function doStmt(){const i=S.imp,st=i.stmt,mem=$('#imem').value;if(!mem)return toast('Choose who this statement belongs to');
  for(const [n,s] of st.sections.entries()){if(!i.pick[n])continue;const ex=findAcct(s.number,st.bank);if(ex&&ex.member&&ex.member!==mem)return toast(`Account ••${String(s.number).slice(-4)} is already recorded under ${memOf(ex.member).name}. Choose ${memOf(ex.member).name}, or change its owner on the Accounts page first.`)}
  mark(`import of ${i.name}`);const src=uid(),ids=[];let added=0,dup=0,total=0,from='9999',to='0000',ok=1;
  st.sections.forEach((s,n)=>{if(!i.pick[n])return;let a=findAcct(s.number,st.bank);const rows=secRows(s);
    if(!a){a={id:uid(),name:sLabel(st,s),type:'bank',member:mem,no:String(s.number||'').slice(-4)||undefined,bank:st.bank||undefined,src};S.accts.push(a)}ids.push(a.id);if(s.type==='PPF')a.sub='PPF';
    const ds=rows.map(r=>r.d).sort(),f=ds[0],t=ds[ds.length-1],v=s.check.mismatched===0&&s.check.closingMatch!==false;if(!v)ok=0;const r=addRows(i,a,E.planImport(S.tx.filter(x=>x.acct===a.id),rows),x=>x.st==='new',src,x=>stmtCat(s,x));added+=r.added;dup+=r.dup;total+=rows.length;
    if(f){if(f<from)from=f;if(t>to)to=t;if(s.opening!=null&&s.closing!=null)addProof(a,{f,t,o:s.opening,c:s.closing,v:v?1:0,src});setBal(a,s.closing,t,src)}});
  const hr=i.hold?reconcileHolds(st,mem,to!=='0000'?to:today(),src):{n:0,removed:0,kept:0};
  S.uploads.unshift({id:src,name:i.name,kind:'tx',at:Date.now(),hash:i.hash,acct:ids[0],accts:ids,added,dup,total,from:total?from:undefined,to:total?to:undefined,holds:hr.n||undefined,ok});
  const xm=matchTransfers();finishImport({where:ids.length===1?acctOf(ids[0]).name:`${st.bank||'Bank'} statement, ${plur(ids.length,'account')}`,from:total?from:'',to,added,dup,holds:hr.n,removed:hr.removed,kept:hr.kept,xm,src,proof:ok&&total?'every row matches the running balance':''})}
function doHold(){const i=S.imp,mem=$('#imem').value;mark(`import of ${i.name}`);let a=0,u=0;const src=uid();for(const h of i.holds){const e=S.hold.find(x=>x.name.toLowerCase()===h.name.toLowerCase()&&x.m===mem);if(e){e.invested=h.invested;e.value=h.value;u++}else{S.hold.push({id:uid(),m:mem,...h,src});a++}}
  S.uploads.unshift({id:src,name:i.name,kind:'hold',at:Date.now(),hash:i.hash,added:a,updated:u,total:i.holds.length});save();toast(`${a} added, ${u} updated`,{undo:1});S.view='inv';nextImportOrRender()}
function nextImportOrRender(){S.imp=null;if(S.queue.length){render();nextImport()}else{S.qn=S.qi=0;closeModal();render()}}
/** Takes an import back out: its payments, the proof and balance that came from it, and accounts or deposits only it created. */
function removeImport(id){const u=S.uploads.find(x=>x.id===id),n=S.tx.filter(t=>t.src===id).length;mark(`removal of ${u?u.name:'an import'}`);S.tx=S.tx.filter(t=>t.src!==id);S.hold=S.hold.filter(h=>h.src!==id);
  for(const a of S.accts){const had=(a.st||[]).some(s=>s.src===id);if(had)a.st=a.st.filter(s=>s.src!==id);if(a.balSrc===id){const s=(a.st||[])[(a.st||[]).length-1];if(s){a.bal=s.c;a.balAsOf=s.t;a.balSrc=s.src}else{delete a.bal;delete a.balAsOf;delete a.balSrc}}}
  const used=new Set(S.tx.map(t=>t.acct));S.accts=S.accts.filter(a=>!(a.src===id&&!used.has(a.id)&&a.bal==null));fixXf();S.uploads=S.uploads.filter(x=>x.id!==id);if(S._last&&S._last.src===id)S._last=null;save();render();toast(`Removed ${n} transactions`,{undo:1})}

/* ---------- data and imports ---------- */
function dataView(){const L=HEALTH(),n=unsortedN(),tab=S.dtab,b=bounds();
  return`<div class="segc tabs2" role="group" aria-label="Data">${[['check','Add and check'],['sort',`Sort payments${n?` <em class="cnt">${n}</em>`:''}`],['files',`Import history${S.uploads.length?` <em class="cnt q">${S.uploads.length}</em>`:''}`]].map(([k,l])=>`<button class="${tab===k?'on':''}" aria-pressed="${tab===k}" data-act="dtab" data-v="${k}">${l}</button>`).join('')}</div>`+(tab==='sort'?sortView():tab==='files'?filesView():checkView(L,b))}
function checkView(L,b){const must=L.filter(x=>x.sev>=2),ks=covKeys(24),ac=S.accts.filter(a=>!a.closed&&a.sub!=='PPF'&&TXA().has(a.id)),proof=S.accts.reduce((x,a)=>x+(a.st||[]).filter(s=>s.v).length,0),dups=S.uploads.reduce((a,x)=>a+(x.dup||0),0);
  return`<div class="grid"><section class="card s7 drop2"><i class="dic">${svg(ICON.up,26)}</i><h2>Drop statements here</h2><p>PDF, Excel, CSV or OFX, several at once. Passwords on PDFs are fine. The account, bank, balance, card due date and duplicates are worked out for you, and you check everything before it is saved.</p><div class="dbt"><button class="btn primary" data-act="import">${svg(ICON.file,16)}Choose files</button><button class="btn" data-act="paste">${svg(ICON.paste,16)}Paste rows</button><button class="btn" data-act="add">${svg(ICON.plus,16)}Type one in</button></div><small>You can also drop files on any page, or paste them with Ctrl+V.</small></section>
   <section class="card s5 score"><div class="hrow"><span class="word ${!b?'warn':must.length?'warn':'ok'}">${!b?'Empty':must.length?plur(must.length,'thing')+' to check':'Complete'}</span></div><h2 class="h">${!b?'Nothing imported yet':must.length?'Your totals are close, but not proven':'As far as your files show, nothing is missing'}</h2>
    ${b?factL([['info',`Data from ${fd(b.mn)} to <b>${fd(b.mx)}</b>`],[proof?'ok':'info',proof?`${plur(proof,'statement')} proven: every row matches the bank's own balance`:'No statement proven yet. Files with a balance column can be checked row by row.'],dups&&['ok',`${dups.toLocaleString('en-IN')} duplicate rows were recognised and left out`],xfCount()&&['ok',`${plur(xfCount(),'transfer')} between your own accounts, not counted as spending`]]):''}</section>
   ${L.length?`<section class="card s12 attn"><div class="ch"><div><h2 class="h">What to check</h2><div class="cs">Most important first, with what each one does to your numbers</div></div></div>${L.map(checkRow).join('')}</section>`:''}
   ${ac.length?`<section class="card s12"><div class="ch"><div><h2 class="h">What you have, month by month</h2><div class="cs">Hover a square for details</div></div><span class="legend">${['ok','data','quiet','gap','late'].map(k=>`<span><i class="cv ${k}"></i>${COV[k][0]}</span>`).join('')}</span></div><div class="scroll"><div class="covg">${ac.map(a=>`<button class="lm" data-act="acctx" data-id="${a.id}"><span class="ln">${esc(a.name)}</span><span class="lsub">${ownTag(a.member)}</span></button>${covStrip(a,ks)}`).join('')}<span></span><span class="covx">${ks.map((k,i)=>`<small>${i%3===0?mon(k).replace(' 20'," '"):''}</small>`).join('')}</span></div></div></section>`:''}</div>`}
/** Payments nobody has explained, one line per payee. One answer sorts all of them, now and in later imports. */
function sortGroups(){const g=new Map();for(const t of HTX())if((t.cat===RECV||t.cat==='Other')&&inMember(t)&&!S.rules[ruleKey(t.desc,t.amt)]){const k=ruleKey(t.desc,t.amt),e=g.get(k)||g.set(k,{k,in:t.amt>0,n:0,v:0,last:'',ex:t,ac:new Set()}).get(k);e.n++;e.v+=Math.abs(t.amt);e.ac.add(t.acct);if(t.d>e.last){e.last=t.d;e.ex=t}}return[...g.values()].sort((a,b)=>b.v-a.v)}
function sortView(){const G=sortGroups(),pg=G.slice(0,40);if(!G.length)return`<section class="card empty"><i class="dic ok">${svg(ICON.check,26)}</i><b>Everything is sorted</b><p class="muted">New payees nobody recognises will show up here after an import.</p></section>`;
  const Q=[['Income','Income'],[RECV,'Not income'],['Transfers','My own transfer']];
  return`<section class="card s12"><div class="ch"><div><h2 class="h">${plur(G.length,'payee')} to sort</h2><div class="cs">Largest first. One answer covers every payment to or from the same payee, now and in later imports.</div></div></div><div class="srt">${pg.map(e=>`<div class="srtr"><div class="lm"><b class="ln">${esc(pretty(e.k.replace('+','')))}</b><span class="lsub">${esc(e.ex.desc.slice(0,80))}</span><span class="lsub">${plur(e.n,'payment')} · last ${fd(e.last)} · ${esc(acctOf(e.ex.acct).name)}${e.ac.size>1?` and ${e.ac.size-1} more`:''} · <button class="linkb" data-act="payee" data-v="${esc(e.k.replace('+',''))}">see them</button></span></div><span class="num ${e.in?'in':''}">${e.in?'+':'−'}${money(e.v)}</span><div class="srtb">${e.in?Q.map(([c,l])=>`<button class="btn sm" data-act="srt" data-k="${esc(e.k)}" data-v="${esc(c)}">${l}</button>`).join(''):''}<select data-change="srt" data-k="${esc(e.k)}" aria-label="Category for ${esc(pretty(e.k))}"><option value="">${e.in?'Refund or other…':'Choose a category…'}</option>${CATS.filter(([n])=>n!==RECV&&n!=='Other').map(([n])=>`<option>${esc(n)}</option>`).join('')}${e.in?'':'<option value="Other">Leave as Other</option>'}</select></div></div>`).join('')}</div>${G.length>40?`<p class="faint">${G.length-40} smaller ones follow after these.</p>`:''}</section>`}
/** Applies a category to every payment with the same payee and direction. */
function applyRule(k,cat){S.rules[k]=cat;let n=0;for(const t of S.tx)if(ruleKey(t.desc,t.amt)===k&&!t.xf&&t.cat!==cat){t.cat=cat;n++}return n}
function filesView(){const u=S.uploads;if(!u.length)return empty('Nothing imported yet','Every file you import is listed here with what it added, and can be taken back out.');
  return`<section class="card s12"><div class="ch"><div><h2 class="h">Import history</h2><div class="cs">Removing a file takes out only what it added: its payments, balance and any deposits it created.</div></div><button class="btn sm primary" data-act="import">Import files</button></div><div class="scroll"><table class="tbl"><thead><tr><th>File</th><th>Account</th><th>Period</th><th class="r">Added</th><th class="r">Left out</th><th></th></tr></thead><tbody>${u.map(x=>`<tr><td><b>${esc(x.name)}</b>${x.ok?' <span class="tg ok">Adds up</span>':''}${x.holds?` <span class="tg">+${x.holds} investments</span>`:''}<small>Imported ${new Date(x.at).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</small></td><td>${x.kind==='tx'?(x.accts&&x.accts.length>1?x.accts.length+' accounts':esc(acctOf(x.acct).name))+' '+ownTag(acctOf(x.acct).member):'<span class="tg">Holdings</span>'}</td><td class="muted nw2">${x.from?fspan(x.from,x.to):'—'}</td><td class="r num">${x.added}${x.kind==='hold'?` · ${x.updated} updated`:''}</td><td class="r num faint">${x.dup||0}</td><td class="r nw2">${x.kind==='tx'?`<button class="btn sm" data-act="srcview" data-id="${x.id}">See</button> `:''}<button class="btn sm danger" data-act="updel" data-id="${x.id}">Remove</button></td></tr>`).join('')}</tbody></table></div></section>`}
function pasteDlg(){modal(`<h2>Paste rows</h2><p class="sub">Copy the table from your bank's website, Excel or Google Sheets, including the header row, and paste it here.</p><div class="fld"><label for="ptxt">Rows</label><textarea id="ptxt" rows="10" spellcheck="false" placeholder="Date	Description	Withdrawal	Deposit	Balance"></textarea></div><div class="acts"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="pastego">Read them</button></div>`,'wide')}
/** Payments that two files brought in twice, side by side. */
function dupDlg(){const P=E.duplicates(S.tx);if(!P.length){closeModal();return toast('No possible duplicates left')}const fn=id=>{const u=S.uploads.find(x=>x.id===id);return u?u.name:'by hand'};
  modal(`<h2>Counted twice?</h2><p class="sub">Same account, day and amount in two different files. Remove the second copy, or keep both if they really are two payments.</p><div class="scroll prev">${P.slice(0,60).map(([a,b])=>`<div class="dup"><div><b class="num">${money2(a.amt,acctOf(a.acct).cur)}</b><small>${fd(a.d)} · ${esc(acctOf(a.acct).name)}</small></div><div><span>${esc(a.desc)}</span><small>${esc(fn(a.src))}</small><span>${esc(b.desc)}</span><small>${esc(fn(b.src))}</small></div><div class="srtb"><button class="btn sm danger" data-act="dupdel" data-id="${b.id}">Remove copy</button><button class="btn sm" data-act="dupkeep" data-id="${b.id}">Keep both</button></div></div>`).join('')}</div><div class="acts"><button class="btn danger" data-act="dupall">Remove all ${P.length} copies</button><span class="grow"></span><button class="btn primary" data-act="close">Done</button></div>`,'wide')}
/* ---- backup reminder ---- */
function bkDays(){return bk.last?Math.floor((Date.now()-bk.last)/864e5):null}
function bkDue(){if(!S.tx.length||!bk.every)return false;if(Date.now()<bk.snooze)return false;
  if(!bk.last){if(!bk.since){bk.since=Date.now();saveMeta();return false}return Date.now()-bk.since>7*864e5}
  return Date.now()-bk.last>bk.every*864e5}
function bkBanner(){if(saveFail)return`<div class="banner bad"><div><b>Could not save to this browser.</b> Storage may be full or blocked. Download a backup now so nothing is lost.</div><button class="btn primary sm" data-act="bkdl">Download backup</button></div>`;if(!bkDue())return'';const d=bkDays();
  return`<div class="banner" id="bkbn"><div><b>Back up your data.</b> ${d==null?'You have not made a backup yet.':`Your last backup was ${d} day${d===1?'':'s'} ago.`} Everything lives only in this browser, so a cleared cache or a lost device would take it with it.</div><div class="dna"><button class="btn primary sm" data-act="bkdl">Download backup</button><button class="btn sm" data-act="bksnooze">Remind me in a week</button></div></div>`}
function bkDone(){bk.last=Date.now();bk.snooze=0;saveMeta()}
/* A statement can be read with the wrong bank; rename it on accounts and on deposits/PPF read from statements. */
function renameBank(from,to,mem){to=canonBank(to);let n=0;const f=String(from||'').toLowerCase();if(!f||!to)return 0;const fix=(o,k)=>{if((o.bank||'').toLowerCase()!==f)return;o.bank=to;if(o[k].toLowerCase().startsWith(f))o[k]=to+o[k].slice(f.length);n++};
  for(const x of S.accts)if(!mem||x.member===mem)fix(x,'name');for(const h of S.hold)if(!mem||h.m===mem)fix(h,'name');return n}
function holdForm(h){h=h||{type:'Stocks',m:S.member!=='all'?S.member:S.members[0].id,name:'',invested:'',value:''};
  modal(`<h2>${h.id?'Edit':'Add'} investment</h2><p class="sub">Stocks, mutual funds, PPF, NPS, Sukanya, LIC, EPF, deposits, gold and anything else.</p><div class="frm">
  <div class="fld full"><label for="hname">Name</label><input id="hname" value="${esc(h.name)}" placeholder="e.g. PPF · SBI"></div>
  <div class="fld"><label for="htype">Type</label>${sel('htype',HT.map(x=>x[0]),h.type,'data-change="htype"')}</div><div class="fld"><label for="hm">Owner</label>${sel('hm',memberOpts(),h.m)}</div>
  <div class="fld"><label for="hinv">You put in</label><input id="hinv" type="number" min="0" step="any" inputmode="decimal" value="${h.invested}"></div><div class="fld"><label for="hval">Worth now</label><input id="hval" type="number" min="0" step="any" inputmode="decimal" value="${h.value}"></div>
  <div class="fld"><label for="hcur">Currency</label>${sel('hcur',curOpts(),h.cur||S.cur)}</div><div class="fld"><label for="hmat">Maturity date</label><input id="hmat" type="date" value="${h.maturity||''}"></div>
  <div class="fld"><label for="hfy">Deposited this financial year</label><input id="hfy" type="number" min="0" step="any" value="${h.fy??''}" placeholder="PPF, NPS, Sukanya"></div></div>
  <div class="acts">${h.id?`<button class="btn danger" data-act="holddel" data-id="${h.id}">Delete</button>`:''}<span class="grow"></span><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="holdsave" data-id="${h.id||''}">Save</button></div>`)}
function guideDlg(){modal(`<h2>Install &amp; hosting guide</h2><p class="sub">Portfolio is one page. It needs no database and no server code, so any web host works.</p>
<div class="sec"><h2>cPanel (shared hosting)</h2></div>
<ol class="steps"><li>On a computer, download the repository ZIP from GitHub, or run <code>scripts/make-zip.sh</code> to build <code>portfolio.zip</code>.</li>
<li>In cPanel open <b>File Manager</b>, go to <code>public_html</code>, and create a folder such as <code>finance</code>.</li>
<li>Open the folder, click <b>Upload</b>, add the ZIP, then right-click it and choose <b>Extract</b>.</li>
<li>Make sure <code>index.html</code>, <code>assets/</code> and <code>vendor/</code> sit directly in that folder. Turn on <b>Show Hidden Files</b> in File Manager settings to see <code>.htaccess</code>.</li>
<li>In cPanel open <b>SSL/TLS Status</b> and run AutoSSL for the domain. The passcode lock needs HTTPS.</li>
<li>Visit <code>yourdomain.com/finance/</code>.</li>
<li>Optional: use <b>Directory Privacy</b> to add a username and password to the folder.</li></ol>
<div class="sec"><h2>Updating</h2></div><p class="muted" style="margin:0">Download the new ZIP from the GitHub Releases page and extract it over the old files, or set up automatic FTPS deploys or the one-click <code>update.php</code> (see the README, Releases and updates). Your data is never touched. Settings, Check for updates tells you when the site has a new version.</p>
<div class="sec"><h2>Cloudflare Access (optional)</h2></div>
<p class="muted" style="margin:0">Put the site behind Zero Trust: <b>Zero Trust, Access, Applications, Add, Self-hosted</b>, enter the domain and path, then add a policy that allows only your email addresses. You can skip this and use a passcode instead. They work well together.</p>
<div class="sec"><h2>Other options</h2></div>
<p class="muted" style="margin:0">GitHub Pages, Netlify, Vercel, Cloudflare Pages, Docker with nginx, Caddy, or simply open <code>index.html</code> from your computer. Ready-made files are in the <code>deploy/</code> folder. A public GitHub Pages site is public to everyone, so use a passcode and import your own data only on a site you control.</p>
<div class="note" style="margin-top:12px"><b>Your data never leaves the browser.</b> It lives on the device you import it on. Use Settings, Backup and restore, or Sync, to move it to another device.</div>
<div class="acts"><button class="btn primary" data-act="close">Done</button></div>`)}
/* updates page: talks to update.php on your own server (same origin), which fetches releases from GitHub */
const sget=k=>{try{return sessionStorage.getItem(k)||''}catch(e){return ''}},sput=(k,v)=>{try{sessionStorage.setItem(k,v)}catch(e){}};
function updView(){if(DESK)return`${setMob()}<div class="setp">${setHead('upd')}<div class="scard"><div class="srow"><div class="st"><b>Desktop app v${VERSION}</b><span>This app does not call home. To update, download the newest installer from the Releases page and run it over this one. Your data stays.</span></div><div class="sc"><button class="btn sm primary" data-act="opendl">Open Releases page</button></div></div></div></div>`;
  const u=S._u||{},tab=S._ut||'update',web=location.protocol.startsWith('http');
  const tabs=`<div class="segc" role="group" aria-label="Updates">${[['update','Update'],['log','Changelog']].map(([k,l])=>`<button class="${tab===k?'on':''}" aria-pressed="${tab===k}" data-act="updtab" data-v="${k}">${l}</button>`).join('')}</div>`;
  const status=u.busy?'Working…':u.err?`<span class="out">${esc(u.err)}</span>`:u.tidied?'<b class="in">Server folder tidied.</b> The PHP files now live in <code>server/</code>.':u.done?`<b class="in">Updated to v${esc(u.done)}.</b> Reload to start using it.`:u.latest?(u.newer?`Version <b>v${esc(u.latest)}</b> is available.`:`You have the newest version (v${esc(u.installed)}).`):'Press Check now to ask GitHub for the latest release.';
  const setup=u.nophp||!web?`<div class="scard upd-setup"><div class="srow"><div class="st"><b>One-time setup on your site</b><span>${web?'This site has no updater yet: <code>update.php</code> is missing.':'Updates only work on a site served over http(s).'} <code>update.php</code> comes in the release ZIP and as a separate download on the release page: upload it into your site folder (next to <code>index.html</code>, or into a <code>server</code> folder) and press Check now again. Checking needs nothing else. Installing is confirmed with your Portfolio passcode.</span></div></div></div>`:'';
  const pill=u.done?'<span class="tg ok">Updated</span>':u.latest?(u.newer?'<span class="tg warn">Update available</span>':'<span class="tg ok">Up to date</span>'):'';
  const body=tab==='log'?`<div class="scard"><div class="srow"><div class="st"><b>Release notes</b><span style="white-space:pre-wrap;display:block;margin-top:6px">${u.notes?esc(u.notes):'Press Check now on the Update tab to load the latest release notes from GitHub.'}</span></div></div></div>`:
  `<div class="scard"><div class="srow"><div class="st"><b>Update from GitHub</b><span>${status}</span></div><div class="sc"><span class="faint" style="font-size:13px">Installed v${VERSION}</span><button class="btn sm primary" data-act="updcheck" ${u.busy?'disabled':''}>Check now</button>${u.done?'<button class="btn sm primary" data-act="reload">Reload</button>':''}</div></div>
  ${u.newer&&!u.done?`<div class="srow"><div class="st"><b>Install v${esc(u.latest)}</b><span>${u.auth==='none'?'Installing is switched off: this server has no sync copy yet. Let Sync to your server run once, then come back.':'Installing asks for your Portfolio passcode, the same one that unlocks this app. Nothing else to set up.'}</span></div><div class="sc"><button class="btn sm primary" data-act="updinstall" ${u.busy||u.auth==='none'?'disabled':''}>Install</button></div></div>`:''}</div>${u.layout==='legacy'&&!u.tidied&&!u.busy?`<div class="scard"><div class="srow"><div class="st"><b>Tidy up the server folder</b><span>Moves <code>sync.php</code>, the sync data and update backups into one <code>server/</code> folder and removes the old copies, so your site folder only holds the app. Your data and sync keep working.</span></div><div class="sc"><button class="btn sm primary" data-act="updtidy" ${u.auth==='none'?'disabled':''}>Tidy up</button></div></div></div>`:''}${setup}
  <div class="note">Installing downloads the release from GitHub onto your server, checks its SHA-256, keeps a backup of the replaced files and never touches your data, which lives in this browser.</div>`;
  return`${setMob()}<div class="setp">${setHead('upd',pill)}<div class="utabs">${tabs}</div>${body}</div>`}
async function updCall(act){let tok='';
  if(act==='install'||act==='tidy'){const u=S._u||{};
    if(u.auth==='none'){S._u={...u,err:'Installing needs Sync to your server to be on first.'};return render()}
    const pw=await askSecret(act==='tidy'?'Tidy server folder':'Install update','Enter your Portfolio passcode to confirm.');closeModal();if(pw==null)return;
    try{tok=u.auth==='config'?pw:await syncToken(pw,u.asalt)}catch(e){S._u={...u,err:'Could not check the passcode.'};return render()}}
  S._u={...S._u,busy:true,err:''};render();
  try{const fd=new FormData();fd.append('api','1');if(tok)fd.append('token',tok);fd.append('do',act==='install'||act==='tidy'?act:'check');
    const r=await srvFetch('update.php',{method:'POST',body:fd,cache:'no-store'});let j=null;try{j=await r.json()}catch(e){}
    if(r.status===404||(!j&&r.status!==200)){S._u={nophp:r.status===404,err:r.status===404?'':'The updater is not set up correctly on your server ('+r.status+').'};return render()}
    if(!j||j.error)S._u={...(act==='install'?S._u:{}),busy:false,err:(j&&j.error)||'Unexpected reply from the updater.'};
    else if(act==='install'||act==='tidy'){SRV='server/';S._u={...S._u,busy:false,done:act==='tidy'?'':j.version,tidied:act==='tidy',err:''}}
    else S._u={installed:j.installed,latest:j.latest,newer:j.newer,notes:j.notes,auth:j.auth,asalt:j.asalt,layout:j.layout};
  }catch(e){S._u={err:'Could not reach the updater.'}}
  render()}
/* ---------- settings: one section per page, menu on the left, search across all of them ---------- */
const themeName=()=>({light:'Light',dark:'Dark',tlight:'Total light',tdark:'Total dark'}[themeMode]||'Light');
const SETS=[
['general','General','gear','#5B7CFA','Your app','Which page opens first, the usual period and installing the app',()=>''],
['appearance','Appearance','palette','#9B6BFF','Your app','Light, dark and the colour of the menu',themeName],
['family','Family','people','#19A7CE','Money','The people whose money is tracked here',()=>String(S.members.length)],
['currency','Currencies','coin','#C98A00','Money','The currency of your totals, and the rates for the others',()=>noRate().length?['warn','Rate missing']:S.cur],
['rules','Categories and rules','tag','#E05A9B','Money','What the app has learned about who you pay',()=>String(Object.keys(S.rules).length)],
['security','Security','shield','#12936A','Keep safe','Passcode, recovery key and auto-lock',()=>lockMeta&&lockMeta.rec?['ok','On']:['warn','No recovery key']],
['sync','Sync and devices','sync','#0E93B4','Keep safe','An encrypted copy on your own server, for your other devices',()=>!sy.on?'Off':sy.err?['warn','Check']:['ok','On']],
['backup','Backup and restore','box','#E8792B','Keep safe','Download a copy of everything, or bring one back',()=>bk.last?[bkDue()?'warn':'ok',bkDays()===0?'Today':bkDays()+' d ago']:['warn','Never']],
['tools','Data tools','wrench','#6B7A90','Upkeep','Fix a wrong bank name, find transfers',()=>''],
['upd','Updates','upd','#0F9C8C','Upkeep','Check for a new version and install it',()=>updAvail?['warn','New']:'v'+VERSION],
['about','About and help','info','#5B7CFA','Upkeep','Version, hosting guide and how your data is kept',()=>''],
['danger','Delete data','trash','#D64545','Upkeep','Remove one person or everything',()=>'']];
const setSt=f=>{const v=f();return!v?'':Array.isArray(v)?`<em class="st2 ${v[0]}">${esc(v[1])}</em>`:`<em class="st2">${esc(v)}</em>`};
function setNav(){let g='';return SETS.map(([k,l,ic,c,gr,,st])=>{const h=gr!==g?`<div class="navh">${gr}</div>`:'';g=gr;return h+`<button data-act="${k==='upd'?'view':'sgo'}" data-v="${k}"><i class="tl" style="--c:${c}">${svg(ICON[ic],15)}</i><span>${l}</span>${setSt(st)}</button>`}).join('')}
const setHead=(k,extra='')=>{const s=SETS.find(x=>x[0]===k);return`<div class="shead"><i class="tl big" style="--c:${s[3]}">${svg(ICON[s[2]],22)}</i><div><h1>${s[1]}</h1><p>${s[5]}</p></div>${extra||setSt(s[6])}</div>`};
const setMob=()=>`<div class="setmob"><button class="btn icon" data-act="sback" aria-label="Back to app">${svg(ICON.left,18)}</button><select data-change="setsec" aria-label="Settings section">${SETS.map(([k,l])=>`<option value="${k}" ${(S.view==='upd'?'upd':S.sec)===k?'selected':''}>${l}</option>`).join('')}</select></div>`;
const row=(ic,c,t,d,ctl,o={})=>`<div class="srow${o.wide?' wide':''}"${o.k?` data-k="${o.k}"`:''}><i class="tl" style="--c:${c}">${svg(ICON[ic],16)}</i><div class="st"><b>${t}</b>${d?`<span>${d}</span>`:''}</div>${ctl?`<div class="sc">${ctl}</div>`:''}</div>`;
const sbtn=(l,act,cls='',x='')=>`<button class="btn sm ${cls}" data-act="${act}"${x}>${l}</button>`,box=(t,h)=>`${t?`<h2 class="sgh">${t}</h2>`:''}<div class="scard">${h}</div>`;
const SECF={
general:()=>box('',row('overview','#5B7CFA','Opens on','The page you see after unlocking',sel('pstart',[['overview','Overview'],['tx','Transactions'],['bal','Accounts'],['ana','Analytics']],S.pf.start||'overview','data-change="pref" data-k="start"'))+row('cal','#E8792B','Usual period','Which period Overview and Analytics start with',sel('prange',RANGES.filter(r=>r[0]!=='10y'),S.pf.range||'3m','data-change="pref" data-k="range"'))+row('tx','#12936A','Payments per page','In Transactions',sel('pper',[25,50,100,200],S.pf.per||50,'data-change="pref" data-k="per"')))
  +(DESK?'':box('On this device',row('box','#9B6BFF','Install as an app','Opens in its own window with an icon on your desktop or home screen, and works offline. On Android you can then share a statement from another app straight to Portfolio.',standalone()?'<span class="tg ok">Installed</span>':sbtn('Install app','appinstall','primary'),{k:'home screen'}))),
appearance:()=>box('',`<div class="srow wide"><i class="tl" style="--c:#9B6BFF">${svg(ICON.palette,16)}</i><div class="st"><b>Look</b><span>Light and Dark put the menu in the opposite tone. The Total ones use one tone everywhere. The sun and moon button at the top switches within the pair you pick.</span></div><div class="themes" role="group" aria-label="Appearance">${[['light','Light','dark menu'],['dark','Dark','light menu'],['tlight','Total light','one tone'],['tdark','Total dark','one tone']].map(([k,l,d])=>`<button class="tt" data-act="theme" data-v="${k}" aria-pressed="${themeMode===k}"><span class="tp tp-${k}"><i></i><b></b></span><strong>${l}</strong><small>${d}</small></button>`).join('')}</div></div>`),
family:()=>box('',S.members.map(m=>{const c=memCounts(m.id);return`<div class="srow"><label class="mcol" style="--c:${m.color}"><input type="color" value="${m.color}" data-change="mcolor" data-id="${m.id}" aria-label="Colour for ${esc(m.name)}"></label><div class="st"><input class="plain" value="${esc(m.name)}" data-change="mname" data-id="${m.id}" aria-label="Member name"><span>${plur(c.ac,'account')} · ${plur(c.tx,'payment')}${c.hold?` · ${plur(c.hold,'investment')}`:''}</span></div><div class="sc">${S.members.length>1?sbtn('Remove','mdel','danger',` data-id="${m.id}"`):''}</div></div>`}).join('')+`<div class="srow"><i class="tl" style="--c:#19A7CE">${svg(ICON.plus,16)}</i><div class="st"><input id="newm" placeholder="Name of a family member" aria-label="Name of a family member"></div><div class="sc">${sbtn('Add','madd','primary')}</div></div>`)+'<p class="snote">Who a payment belongs to follows the owner of its account. Change an owner on the Accounts page.</p>',
currency:()=>{const L=usedCurs().filter(c=>c!==S.cur);return box('',row('coin','#C98A00','Show totals in','Every account keeps its own currency. This one is used for net worth, income, spending and charts.',sel('scur',curOpts(),S.cur,'data-change="cur"')))+box('Exchange rates',L.map(c=>{const l=S.rates[c]||[],r=rate(c),x=l[l.length-1],n=S.accts.filter(a=>acur(a)===c).length;return row('coin',r==null?'#D64545':'#6B7A90',`1 ${c}`,r==null?'No rate yet. Amounts in this currency count as zero in totals.':`Since ${fd(x.d)}${l.length>1?` · ${plur(l.length,'rate')} on record, each payment uses the one of its day`:''}${n?` · ${plur(n,'account')}`:''}`,`<input class="rt" type="number" step="any" min="0" inputmode="decimal" id="rt-${c}" value="${r||''}" aria-label="1 ${c} in ${S.cur}"><span class="faint">${S.cur}</span>${sbtn('Save','ratesave','',` data-v="${c}"`)}${n?'':sbtn('Remove','ratedel','',` data-v="${c}"`)}`)}).join('')+row('plus','#12936A','Add a currency','Accounts and cards can use it straight away',`${sel('ncur',E.CURS.filter(c=>!usedCurs().includes(c)),'USD','aria-label="Currency"')}<input class="rt" id="ncr" type="number" step="any" min="0" inputmode="decimal" placeholder="1 = ? ${S.cur}" aria-label="Rate in ${S.cur}">${sbtn('Add','rateadd','primary')}`))+`<p class="snote">Rates are typed by you, because this app never contacts another service. A new rate applies from today on; earlier payments keep the rate of their day. Paying abroad with a card also saves the rate from what you were charged.</p>`},
rules:()=>{const q=(S._rq||'').toLowerCase(),R=Object.entries(S.rules).filter(([k])=>!q||k.toLowerCase().includes(q)).sort((a,b)=>a[0]<b[0]?-1:1),cn={};for(const t of S.tx){const k=ruleKey(t.desc,t.amt);cn[k]=(cn[k]||0)+1}const n=unsortedN();
  return(n?box('',row('tag','#E05A9B',`${plur(n,'payment')} still to sort`,'One answer per payee',sbtn('Sort them','dtab','primary',' data-v="sort"'))):'')+box('What you taught it',(Object.keys(S.rules).length>8?`<div class="srow"><div class="st"><input id="rq" type="search" placeholder="Find a payee" value="${esc(S._rq||'')}" aria-label="Find a payee"></div></div>`:'')+(R.slice(0,200).map(([k,c])=>`<div class="srow"><span class="dot" style="--c:${CC[c]||'#999'}"></span><div class="st"><b>${esc(pretty(k.replace('+','')))}</b><span>${k.endsWith('+')?'money in':'money out'} · ${plur(cn[k]||0,'payment')}</span></div><div class="sc"><select data-change="rulec" data-k="${esc(k)}" aria-label="Category for ${esc(k)}">${catOpts(c)}</select><button class="btn icon sm" data-act="ruledel" data-v="${esc(k)}" aria-label="Forget ${esc(k)}">${svg(ICON.x,14)}</button></div></div>`).join('')||row('tag','#6B7A90','Nothing yet','When you change the category of a payment, the app remembers it for that payee and lists it here.','')))+'<p class="snote">Forgetting one puts its payments back to the automatic category.</p>'},
security:()=>box('',row('vault','#12936A','Passcode','Everything is encrypted on this device with AES-256-GCM. The passcode is never stored, so nobody can look it up for you.',sbtn('Change','chglock')+sbtn('Lock now','locknow'))+row('shield','#0E93B4','Recovery key',lockMeta&&lockMeta.rec?'A recovery key exists. It unlocks the data in this browser if you forget the passcode. Making a new one replaces it.':'No recovery key yet. Without one, a forgotten passcode means the data in this browser is lost.',sbtn(lockMeta&&lockMeta.rec?'Make a new key':'Make a recovery key','recmake',lockMeta&&lockMeta.rec?'':'primary'))+row('cal','#6B7A90','Auto-lock','Lock after being idle',sel('alk',[['1','1 min'],['5','5 min'],['15','15 min'],['30','30 min'],['0','Never']],String(autoLockMin),'data-change="autolock"'))),
sync:()=>(DESK?box('',row('bal','#6B7A90','Server address','The web address of your own site, starting with https. Sync talks only to this address.',`<input id="srvurl" placeholder="Your site address" value="${esc(DESK.server())}" aria-label="Server address">${sbtn('Save','srvsave','primary')}`,{wide:1})):'')+box('',row('sync','#0E93B4','Encrypted copy on your own hosting','Encrypted here before it is sent, so the server only holds unreadable data. Your other devices open it with the same passcode.',`<span id="syncst">${syncStatus()}</span>${sy.on?sbtn('Sync now','syncnow','primary')+sbtn('Turn off','syncoff'):sbtn('Connect','syncconnect','primary')}`)+(sy.on?row('cal','#6B7A90','Last synced',sy.last?new Date(sy.last).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})+' · revision '+sy.rev:'Not yet',''):''))+(sy.err&&sy.err!=='conflict'?`<p class="snote out">${esc(sy.err)}</p>`:'')+'<p class="snote">On another device: open your site, type the same passcode and choose “Restore from it”. It needs sync.php on your hosting, which comes in the release ZIP.</p>',
backup:()=>{const d=bkDays(),late=!bk.last||bkDue();return`<div class="scard bkh ${late?'warn':'ok'}"><i class="ring2">${svg(late?ICON.warn:ICON.check,24)}</i><div class="st"><b>${bk.last?late?'Time for a new backup':'You are backed up':'No backup yet'}</b><span>${bk.last?`Last one ${d===0?'today':plur(d,'day')+' ago'}. `:''}${plur(S.tx.length,'payment')} and ${plur(S.accts.length,'account')} are on this device. The file is encrypted with your passcode.</span></div><div class="sc"><button class="btn primary" data-act="bkdl">Back up now</button></div></div>`+box('',row('up','#5B7CFA','Restore','Replaces what is here with a backup file. You can undo it until you close the app.',sbtn('Restore…','bkshow'),{k:'import backup json'})+''+row('paste','#6B7A90','Copy the backup as text','For a password manager or a note',sbtn('Copy','bkcopy'))+row('cal','#E8792B','Remind me','How often to nudge you for a new one',`<select data-change="bkevery" aria-label="Reminder interval">${[[7,'Every week'],[30,'Every month'],[90,'Every 3 months'],[0,'Never']].map(([v,l])=>`<option value="${v}" ${bk.every===v?'selected':''}>${l}</option>`).join('')}</select>`)+row('data','#12936A','Browser storage',persisted===true?'Protected. The browser will not clear this data by itself.':persisted===false?'Not protected. A browser can clear site data when it needs space, so keep regular backups.':'This browser does not say whether it protects the data.',`<span class="tg ${persisted?'ok':'warn'}">${persisted?'Protected':'Back up often'}</span>`))+'<div id="bkarea"></div>'},
tools:()=>box('',row('bal','#5B7CFA','Fix a bank name','If a statement was read with the wrong bank, rename it on every account, deposit and PPF. Doubles are then merged.',`<input id="bkfrom" placeholder="Wrong, e.g. SBI" aria-label="Wrong bank name"><input id="bkto" placeholder="Right, e.g. ICICI" aria-label="Right bank name">${sbtn('Rename','bkfix')}`,{wide:1})+row('rec','#0E93B4','Transfers between your accounts',`The same amount out of one account and into another within 3 days is not spending. ${xfCount()?`${plur(xfCount(),'pair')} matched so far.`:'None matched yet.'}`,sbtn('Find transfers','xfind')+(xfCount()?sbtn('Remove links','xfundo'):''))+row('data','#12936A','Check for gaps and doubles','Missing months, statements that do not join up and payments counted twice',sbtn('Open data check','dtab','',' data-v="check"'))),
about:()=>box('',row('info','#5B7CFA','Version',`Portfolio v${VERSION}`,sbtn('Open Updates','updpage','primary')+sbtn('Check this page','chkupd'))+row('file','#6B7A90','Hosting guide','cPanel, GitHub Pages and other hosts, and the desktop download',sbtn('Open guide','guide')))+box('How your data is kept',row('shield','#12936A','Only here','Statements are read inside this browser and stored encrypted. Nothing is sent anywhere, except the encrypted copy to your own server if you turn sync on.','')),
danger:()=>box('',row('people','#E8792B','Delete one person\'s data','Removes the payments, accounts, investments, vault items and import history of one person. Everyone else stays.',sbtn('Choose a person…','memwipe','danger'))+row('trash','#D64545','Delete everything','Empties this browser. Download a backup first.',sbtn('Delete everything','clear','danger',' id="clr"')))};
function settingsView(){const q=(S.sq||'').trim();if(!q)return`${setMob()}<div class="setp">${setHead(S.sec)}${SECF[S.sec]()}</div>`;
  return`${setMob()}<div class="setp find"><div class="shead"><div><h1>Results for “${esc(q)}”</h1></div></div>${SETS.filter(s=>SECF[s[0]]).map(s=>`<section data-sec="${s[0]}"><h2 class="sgh">${s[1]}</h2>${SECF[s[0]]()}</section>`).join('')}<p class="muted none" hidden>No setting matches.</p></div>`}
/** While searching: hide every row that does not match. */
function filterSettings(){const p=$('.setp.find');if(!p)return;const w=S.sq.toLowerCase().trim().split(/\s+/);let any=0;p.querySelectorAll('section').forEach(s=>{const nm=(SETS.find(x=>x[0]===s.dataset.sec)||[]).join(' ').toLowerCase();let n=0;s.querySelectorAll('.srow,.bkh').forEach(r=>{const t=(nm+' '+r.textContent+' '+(r.dataset.k||'')+[...r.querySelectorAll('input')].map(i=>i.value).join(' ')).toLowerCase(),ok=w.every(x=>t.includes(x));r.hidden=!ok;if(ok)n++});s.querySelectorAll('.scard').forEach(c=>c.hidden=![...c.querySelectorAll('.srow')].some(r=>!r.hidden)&&!(c.classList.contains('bkh')&&!c.querySelector('.srow')&&n));s.querySelectorAll('.snote').forEach(x=>x.hidden=true);s.hidden=!n;any+=n});$('.setp .none').hidden=!!any}
function settings(sec){closeModal();if(sec)S.sec=sec;S.sq='';S.view='settings';render();scrollTo(0,0)}
/* Changing the home currency: either the label was wrong all along, or totals should be converted. */
function curDialog(to){const from=S.cur,n=S.accts.length+S.hold.length,multi=usedCurs().length>1,r=rate(to);if(!n&&!S.tx.length){S.cur=to;save();return render()}
  modal(`<h2>Show totals in ${to}?</h2><p class="sub">Your accounts are kept in ${multi?'their own currencies':from}. Choose what you mean.</p>
  <div class="pickc"><div><b>Convert my totals to ${to}</b><p class="muted">Accounts stay in ${multi?'their currencies':from}. Net worth, spending and charts are shown in ${to}.</p><div class="fld"><label for="cdr">1 ${to} in ${from}</label><input id="cdr" type="number" step="any" min="0" inputmode="decimal" value="${r||''}" placeholder="Today's rate"></div><button class="btn primary" data-act="curconv" data-v="${to}">Convert</button></div></div>
  ${multi?'':`<div class="pickc"><div><b>The amounts were in ${to} all along</b><p class="muted">Only the currency sign changes, no number does.</p><button class="btn" data-act="curlabel" data-v="${to}">Change the sign only</button></div></div>`}<div class="acts"><button class="btn" data-act="close">Cancel</button></div>`)}
function convertHome(to,r){const from=S.cur,d=today();mark('currency change');for(const a of S.accts)if(!a.cur)a.cur=from;for(const h of S.hold)if(!h.cur)h.cur=from;if(r&&r!==rate(to))E.setRate(S.rates,to,d,r);const f=1/rate(to);S.rates=E.rebaseRates(S.rates,from,to,f,d);for(const k in S.hist)for(const m in S.hist[k])S.hist[k][m]*=f;S.cur=to;for(const x of [...S.accts,...S.hold])if(x.cur===to)delete x.cur;save()}
function memCounts(id){const ac=S.accts.filter(a=>a.member===id).length;return{tx:S.tx.filter(t=>t.m===id).length,ac,hold:S.hold.filter(h=>h.m===id).length,vault:S.vault.filter(v=>v.m===id).length}}
function mwDialog(sel0,rm0){const id=sel0||S.members[0].id,c=memCounts(id),m=S.members.find(x=>x.id===id);
  modal(`<h2>Delete one person's data</h2><p class="sub">Removes only what belongs to the person you choose. Everyone else's data stays. Download a backup first if you are unsure. You can undo it until you close the app.</p>
  <div class="frm"><div class="fld full"><label for="mwm">Person</label>${sel('mwm',S.members.map(x=>[x.id,x.name]),id,'data-change="mwsel"')}</div></div>
  <div class="note"><div><b>${esc(m.name)}</b> has <b>${c.tx.toLocaleString('en-IN')}</b> transactions, <b>${c.ac}</b> accounts and cards, <b>${c.hold}</b> investments and <b>${c.vault}</b> vault items. Their import history is removed too, so the same files can be imported again.</div></div>
  <label class="chk"><input type="checkbox" id="mwr" ${rm0?'checked':''} ${S.members.length<2?'disabled':''}> Also remove ${esc(m.name)} from the family</label>
  <div class="acts"><button class="btn" data-act="close">Cancel</button><button class="btn" data-act="bkdl">Download backup first</button><button class="btn danger" data-act="mwgo">Delete ${esc(m.name)}'s data</button></div>`)}
function wipeMember(id,removePerson){const m=S.members.find(x=>x.id===id);if(!m)return;
  mark(`deleting ${m.name}'s data`);const accIds=new Set(S.accts.filter(a=>a.member===id).map(a=>a.id));
  for(const t of S.tx)if(t.m===id&&t.xf)unlinkXf(t);
  S.tx=S.tx.filter(t=>t.m!==id&&!accIds.has(t.acct));S.accts=S.accts.filter(a=>a.member!==id);S.hold=S.hold.filter(h=>h.m!==id);S.vault=S.vault.filter(v=>v.m!==id);
  S.uploads=S.uploads.filter(u=>!(u.acct&&accIds.has(u.acct))&&!(u.accts&&u.accts.length&&u.accts.every(x=>accIds.has(x))));
  if(removePerson&&S.members.length>1)S.members=S.members.filter(x=>x.id!==id);
  if(S.member===id||!S.members.some(x=>x.id===S.member))S.member='all';
  save();settings('danger');toast(`Deleted ${m.name}'s data`,{undo:1})}
/* ---------- events ---------- */
const A={
 bkfix(){const f=String($('#bkfrom').value||'').trim(),t=String($('#bkto').value||'').trim().toUpperCase();if(!f||!t)return toast('Type the wrong bank name and the right one');mark('renaming a bank');const n=renameBank(f,t,null);if(!n)return toast('No account or deposit uses "'+f+'"');repairData();save();render();toast(`Renamed ${n} item${n>1?'s':''} to ${t}`)},
 bksnooze(){bk.snooze=Date.now()+7*864e5;saveMeta();render()},
 xfind(){const n=matchTransfers();save();render();toast(n?`Matched ${n} transfer${n>1?'s':''}`:'No new transfers found');S.view==='settings'&&settings('tools')},
 xfundo(){for(const t of S.tx.filter(t=>t.xf))unlinkXf(t);for(const t of S.tx)if(t.xn)delete t.xn;save();render();toast('Transfer links removed');S.view==='settings'&&settings('tools')},
 txsplit(e){const t=S.tx.find(x=>x.id===e.dataset.id);if(!t)return;if(t.xf)return toast('Unlink this transfer first');const o=CATS.filter(([n])=>n!==t.cat);modal(`<h2>Split payment</h2><p class="sub">${esc(t.desc)} · ${money(Math.abs(t.amt),2)}. Move part of it to another category; the rest stays here.</p><div class="frm"><div class="fld"><label for="spa">Amount to move</label><input id="spa" type="number" min="0.01" step="0.01" inputmode="decimal"></div><div class="fld"><label for="spc">Category</label><select id="spc">${o.map(([n])=>`<option>${esc(n)}</option>`).join('')}</select></div></div><div class="acts"><button class="btn" data-act="close">Cancel</button><button class="btn primary" data-act="spgo" data-id="${t.id}">Split</button></div>`)},
 spgo(e){const t=S.tx.find(x=>x.id===e.dataset.id),v=Math.round(parseFloat($('#spa').value)*100)/100,tot=Math.abs(t.amt);if(!isFinite(v)||v<=0||v>=tot)return toast('Enter an amount smaller than '+money(tot,2));mark('split');const sg=t.amt<0?-1:1;t.amt=Math.round((tot-v)*100)/100*sg;S.tx.push({...t,id:uid(),amt:v*sg,cat:$('#spc').value,desc:t.desc+' (split)',xf:undefined,xn:undefined,b:undefined,nd:1});save();closeModal();render();toast('Payment split',{undo:1})},
 updcheck(){updCall('check')},updtidy(){updCall('tidy')},opendl(){if(DESK)DESK.openReleases()},srvsave(){const v=($('#srvurl')||{}).value||'';const r=DESK.setServer(v);toast(r.ok?(r.url?'Server address saved':'Server address cleared'):r.error);if(r.ok){sy.autoTried=false;render()}},appinstall(){installApp()},updinstall(){updCall('install')},updtab(e){S._ut=e.dataset.v;render()},guide(){guideDlg()},chkupd(){checkUpdate(true)},reload(){location.reload()},updx(){$('#upd')?.remove()},
 anasub(e){S.ana=e.dataset.v;render()},streammode(e){S.stream=e.dataset.v;render()},calyear(e){S.calYear=e.dataset.v;render()},hmetric(e){S.hm=e.dataset.v;render()},yoytog(e){const f=e.dataset.v;(S._yoy||(S._yoy={}))[f]=!S._yoy[f];render()},
 view(e){S.view=e.dataset.v;render();window.scrollTo(0,0)},
 member(e){S.member=e.dataset.v;render()},
 fpanel(e){S.fp=!S.fp;const p=$('#fpan');if(p)p.classList.toggle('open',S.fp);e.setAttribute('aria-expanded',String(S.fp))},
 fchip(e){const l=e.dataset.k==='c'?S.fcats:S.faccts,v=e.dataset.v,i=l.indexOf(v);i<0?l.push(v):l.splice(i,1);txRefresh()},
 theme(e){setTheme(e.dataset.v,e);setTimeout(()=>{if(S.view==='settings')render()},60)},ftype(e){S.ftype=e.dataset.v;txRefresh()},sort(e){const k=e.dataset.v;S.sort=S.sort.k===k?{k,dir:-S.sort.dir}:{k,dir:-1};renderTxRows()},memwipe(){mwDialog()},mwgo(){const id=$('#mwm').value,rm=$('#mwr').checked;wipeMember(id,rm)},
 pgprev(){S.page--;renderTxRows();$('#txrows').scrollIntoView({block:'start'})},pgnext(){S.page++;renderTxRows();$('#txrows').scrollIntoView({block:'start'})},
 import(){$('#file').click()},addhold(){holdForm()},close(){closeModal()},
 edithold(e){holdForm(S.hold.find(h=>h.id===e.dataset.id))},
 holdsave(e){const n=$('#hname').value.trim();if(!n)return toast('Give it a name');const o={name:n,type:$('#htype').value,m:$('#hm').value,invested:+$('#hinv').value||0,value:+$('#hval').value||+$('#hinv').value||0,fy:$('#hfy').value===''?undefined:+$('#hfy').value,maturity:$('#hmat').value||undefined,cur:$('#hcur').value===S.cur?undefined:$('#hcur').value};
  const id=e.dataset.id;if(id)Object.assign(S.hold.find(h=>h.id===id),o);else S.hold.push({id:uid(),...o});save();closeModal();render();toast('Saved')},
 holddel(e){mark('deleting an investment');S.hold=S.hold.filter(h=>h.id!==e.dataset.id);save();closeModal();render();toast('Deleted',{undo:1})},
 stmtgo(){doStmt()},impcancel(){nextImportOrRender()},impgo(){doImport()},holdgo(){doHold()},
 pwok(){const v=$('#pw').value;window.__pw&&window.__pw(v)},pwcancel(){window.__pw&&window.__pw(null);closeModal()},
 cmd(){openCmd()},
 onbx(){try{localStorage.setItem('pocketbook.onb','1')}catch(e){}render()},
 mdel(e){const id=e.dataset.id;if(S.tx.some(t=>t.m===id)||S.hold.some(h=>h.m===id)||S.accts.some(a=>a.member===id))return toast('Reassign this member’s accounts and investments first');S.members=S.members.filter(m=>m.id!==id);if(S.member===id)S.member='all';save();render()},
 madd(){const n=$('#newm').value.trim();if(!n)return;S.members.push({id:uid(),name:n,color:MCOL[S.members.length%MCOL.length]});save();render();const i=$('#newm');if(i)i.focus()},
 cpy(e){const t=S.tx.find(x=>x.id===e.dataset.id);if(t)copyText([t.d,t.desc,t.amt.toFixed(2),t.cat,acctOf(t.acct).name,memOf(t.m).name].join('\t'),'Transaction copied')},
 copytsv(){const a=txFiltered();copyText('Date\tDescription\tCategory\tAccount\tMember\tAmount\n'+a.map(t=>[t.d,xcell(t.desc),xcell(t.cat),xcell(acctOf(t.acct).name),xcell(memOf(t.m).name),t.amt.toFixed(2)].join('\t')).join('\n'),`${a.length} rows copied. Paste into Excel or Sheets`)},
 bkshow(){$('#bkarea').innerHTML='<div class="fld" ><input type="file" id="bkfile" accept=".json" aria-label="Backup file"><textarea aria-label="Backup text" id="bktxt" rows="5" placeholder="Choose a backup file, or paste it here"></textarea></div><button class="btn sm primary" data-act="bkgo">Restore</button>'},
 async bkdl(){try{const j=JSON.stringify(await backupObj(),null,1);const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([j],{type:'application/json'}));a.download='portfolio-backup-'+iso(new Date())+'.json';a.click();bkDone();toast(lockMeta?'Encrypted backup saved':'Backup file saved');if($('#bkbn'))render()}catch(e){toast('Download was blocked, use Copy backup')}},
 async bkcopy(){const j=JSON.stringify(await backupObj());bkDone();copyText(j,lockMeta?'Encrypted backup copied':'Backup copied')},
 async bkgo(){try{await restoreObj(JSON.parse($('#bktxt').value))}catch(e){toast('That backup could not be read')}},
 unlock(){doUnlock()},recmake(){makeRec()},reccopy(){const k=$('#reckey').textContent;try{navigator.clipboard.writeText(k);toast('Copied')}catch(e){toast('Select the key and copy it by hand')}},recdl(){const k=$('#reckey').textContent,a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['Portfolio recovery key\n\n'+k+'\n\nKeep this away from the device. With this key and the browser that holds your data, the passcode can be recovered.\n'],{type:'text/plain'}));a.download='portfolio-recovery-key.txt';document.body.appendChild(a);a.click();a.remove()},recdone(){closeModal();const f=afterRec;afterRec=null;if(f)setTimeout(f,100)},lockrec(){lockRec=!lockRec;$('#lockpw').value='';$('#lockpw').placeholder=lockRec?'Recovery key':'Passcode';$('#lockpw').type=lockRec?'text':'password';$('#lockrec').textContent=lockRec?'Use my passcode instead':'Forgot passcode? Use recovery key';$('#lockerr').textContent='';$('#lockpw').focus()},locknow(){lockNow()},chglock(){secForm()},synckeep(){syncResolve(false)},syncpull(){syncResolve(true)},syncconnect(){syncConnect()},syncnow(){syncNow(true)},syncoff(){sy.on=false;sy.never=true;sy.tok=null;sy.err='';saveMeta();render();toast('Sync turned off. The copy on your server stays there.')},gatego(){gateGo()},gatefetch(){gateRestore()},secgo(){secGo()},
 lockreset(e){if(!e.dataset.sure){e.dataset.sure=1;e.textContent='Click again to erase everything on this device';return}kvDel('state').then(()=>kvDel('state.bak')).then(()=>kvDel('state.prev')).then(()=>kvDel('state.day')).then(()=>kvDel('meta')).then(()=>{try{localStorage.removeItem(KEY)}catch(x){}location.reload()})},
 vadd(){vForm()},vedit(e){vForm(S.vault.find(v=>v.id===e.dataset.id))},
 vsave(e){const l=$('#vl').value.trim(),v=$('#vv').value.trim();if(!l||!v)return toast('Add a name and a number');
  const o={kind:$('#vk').value,m:$('#vm').value,label:l,value:v,note:$('#vn').value.trim()};const id=e.dataset.id;if(id)Object.assign(S.vault.find(x=>x.id===id),o);else S.vault.push({id:uid(),...o});save();closeModal();render();toast('Saved to the Vault')},
 vdel(e){S.vault=S.vault.filter(v=>v.id!==e.dataset.id);save();closeModal();render()},
 vrev(e){const id=e.dataset.id;REV[id]=REV[id]>Date.now()?0:Date.now()+15000;const el=$('#v-'+id),v=S.vault.find(x=>x.id===id);if(el&&v)el.outerHTML=vItem(v);if(REV[id])setTimeout(()=>{const e2=$('#v-'+id);if(e2&&!(REV[id]>Date.now()))e2.outerHTML=vItem(v)},15200)},
 vcopy(e){const v=S.vault.find(x=>x.id===e.dataset.id);if(!v)return;copyText(v.value,'Copied. Clipboard clears in 30 seconds');setTimeout(()=>{try{navigator.clipboard.writeText(' ')}catch(x){}},30000)},
 async wipe(){S.tx=[];S.hold=[];S.uploads=[];S.vault=[];S.accts=[];S.rules={};S.rates={};S.hist={};S.pf={};S._last=null;undoS=null;S.member='all';S.members=[{id:'me',name:'Me',color:MCOL[0]}];sy.on=false;sy.tok=null;booted=true;await saveMeta();await flush();await kvDel('state.bak');await kvDel('state.prev');await kvDel('state.day');closeModal();render();toast('All data deleted')},
 clear(e){if(e.dataset.sure){A.wipe()}else{e.dataset.sure=1;e.textContent='Click again to delete everything'}}
};
Object.assign(A,{
 undo(){undo()},how(e,ev){S._how=!e.parentElement.open},lastx(){S._last=null;render()},
 pstep(e){S.off=Math.max(0,S.off+ +e.dataset.v);render()},range(e){S.range=e.dataset.v;S.off=0;render()},
 more(){openCmd('',['Go to'])},fab(){A.add()},
 /* jumps that land on exactly the payments behind a number */
 flow(e){const k=e.dataset.v,all=CATS.map(c=>c[0]);const f={inc:['Income'],inv:['Investments'],recv:[RECV],mv:['Transfers'],sp:all.filter(c=>!NONSPEND.has(c))}[k];jump({fcats:f})},
 cat(e){jump({fcats:[e.dataset.v]})},cardcat(e){jump({fcats:[e.dataset.v],faccts:[e.dataset.id]})},catm(e){gotoTx({fcats:[e.dataset.v],ffrom:e.dataset.m+'-01',fto:monthEnd(e.dataset.m)})},
 dates(e){gotoTx({ffrom:e.dataset.from,fto:e.dataset.to})},payee(e){gotoTx({q:`"${e.dataset.v.toLowerCase()}"`})},acctx(e){gotoTx({faccts:[e.dataset.id],q:'',ffrom:(bounds()||{mn:''}).mn})},srcview(e){S.member='all';gotoTx({fsrc:e.dataset.id})},
 txopen(e){const t=S.tx.find(x=>x.id===e.dataset.id);if(!t)return;gotoTx({ffrom:t.d,fto:t.d,xo:t.id});setTimeout(()=>{const r=$('#t-'+t.id);if(r)r.scrollIntoView({block:'center'})},30)},
 anaopen(e){S.view='ana';S.ana=e.dataset.v;render();scrollTo(0,0)},
 xrow(e){const r=e.closest('.txr'),o=!r.classList.contains('open');document.querySelectorAll('.txr.open').forEach(x=>{x.classList.remove('open');x.firstElementChild.setAttribute('aria-expanded','false')});S.xo=o?e.dataset.id:null;if(!o)return;const t=HTX().find(x=>x.id===e.dataset.id),d=r.querySelector('.txd>div');if(!d.innerHTML){const ac=acctOf(t.acct);d.innerHTML=txDetail(t,ac,t.xf&&S.tx.find(x=>x.id!==t.id&&x.xf===t.xf),t.src&&S.uploads.find(u=>u.id===t.src),(l,v)=>`<div><small>${l}</small><p>${v}</p></div>`)}r.classList.add('open');e.setAttribute('aria-expanded','true')},
 fclear(){clearFilters();txRefresh()},
 /* data page */
 dtab(e){S.dtab=e.dataset.v;S.view='up';closeModal();render();scrollTo(0,0)},upview(){S.view='up';S.dtab='files';render();scrollTo(0,0)},paste(){pasteDlg();$('#ptxt').focus()},pastego(){const t=$('#ptxt').value;if(t.trim().split('\n').length<2)return toast('Paste the header row and at least one payment');closeModal();takeFiles([new File([t],pasteN(),{type:'text/csv'})])},
 srt(e){sortOne(e.dataset.k,e.dataset.v)},dups(){dupDlg()},dupdel(e){mark('removing a copy');S.tx=S.tx.filter(t=>t.id!==e.dataset.id);fixXf();save();render();dupDlg()},dupkeep(e){S.tx.find(t=>t.id===e.dataset.id).nd=1;save();render();dupDlg()},
 dupall(){mark('removing copies');const ids=new Set(E.duplicates(S.tx).map(p=>p[1].id));S.tx=S.tx.filter(t=>!ids.has(t.id));fixXf();save();closeModal();render();toast(`Removed ${plur(ids.size,'copy','copies')}`,{undo:1})},
 updel(e){removeImport(e.dataset.id)},imptab(e){readImp();S.imp.tab=e.dataset.v;keep(txDialog)},
 fdpaid(e){const h=S.hold.find(x=>x.id===e.dataset.id);mark('deposit paid out');S.hold=S.hold.filter(x=>x!==h);save();render();toast(`${h.name} removed`,{undo:1})},
 /* accounts */
 setbal(e){acctForm(S.accts.find(a=>a.id===e.dataset.id))},acctnew(e){if(S.ax)axRead();acctForm(null,e.dataset.v==='card'?{type:'card'}:{})},sbsave(e){acctSave(e.dataset.id)},
 acctdel(e){const a=S.accts.find(x=>x.id===e.dataset.id),n=(TXA().get(a.id)||[]).length;if(!e.dataset.sure){e.dataset.sure=1;e.textContent=n?`Delete it and ${plur(n,'payment')}?`:'Delete it?';return}mark('deleting an account');S.tx=S.tx.filter(t=>t.acct!==a.id);S.accts=S.accts.filter(x=>x!==a);fixXf();save();closeModal();render();toast(`${a.name} deleted`,{undo:1})},
 /* add and edit a payment */
 add(){if(S.view==='tx'&&S.faccts.length===1){const a=S.accts.find(x=>x.id===S.faccts[0]);return a?payForm({m:a.member,acct:a.id}):payForm({})}payForm({});setTimeout(()=>$('#tamt')&&$('#tamt').focus(),30)},
 axt(e){axRead();S.ax.type=e.dataset.v;S.ax.cat='';if(e.dataset.v==='mv'&&!S.ax.to){const o=S.accts.find(a=>a.id!==S.ax.acct);S.ax.to=o?o.id:''}keep(()=>payForm())},axm(e){axRead();S.ax.m=e.dataset.v;S.ax.acct='';S.ax.cur='';keep(()=>payForm())},axa(e){axRead();const a0=acur(S.accts.find(a=>a.id===S.ax.acct));S.ax.acct=e.dataset.v;if(S.ax.cur===a0)S.ax.cur='';S.ax.chg='';keep(()=>payForm())},axc(e){axRead();S.ax.cat=e.dataset.v;keep(()=>payForm())},axd(e){$('#tdate').value=addDays(today(),-e.dataset.v)},
 txsave(e){txSave(e.dataset.v==='more')},txedit(e){const t=S.tx.find(x=>x.id===e.dataset.id);if(!t)return;payForm({id:t.id,type:t.amt>0?'in':'out',amt:String(t.fx?t.fx.a:Math.abs(t.amt)),cur:t.fx?t.fx.c:'',chg:t.fx?String(Math.abs(t.amt)):'',desc:t.desc,d:t.d,nt:t.nt||'',cat:t.cat,m:t.m,acct:t.acct})},
 txdel(e){const t=S.tx.find(x=>x.id===e.dataset.id);mark('deleting a payment');if(t.xf)unlinkXf(t);S.tx=S.tx.filter(x=>x!==t);save();closeModal();render();toast('Payment deleted',{undo:1})},
 onlyone(){const u=undoS;if(!u||!u.one)return;const {id,cat}=u.one;const m=S.member;applyState(JSON.parse(u.json));S.member=m;const t=S.tx.find(x=>x.id===id);if(t)t.cat=cat;save();renderTxRows();renderChrome();toast('Changed only this payment',{undo:1})},
 dlcsv(){const a=txFiltered(),q=v=>`"${xcell(v).replace(/"/g,'""')}"`,u=document.createElement('a');u.href=URL.createObjectURL(new Blob(['﻿Date,Description,Category,Account,Owner,Amount,Currency,Amount in '+S.cur+',Note\n'+a.map(t=>[t.d,q(t.desc),q(t.cat),q(acctOf(t.acct).name),q(memOf(t.m).name),(t.nat??t.amt).toFixed(2),t.cu||S.cur,t.amt.toFixed(2),q(t.nt||'')].join(',')).join('\n')],{type:'text/csv'}));u.download=`payments-${today()}.csv`;u.click();toast(`${plur(a.length,'payment')} saved`)},
 /* settings */
 settings(e){settings(e&&e.dataset&&e.dataset.v)},sgo(e){settings(e.dataset.v)},updpage(){S.view='upd';render();scrollTo(0,0)},sback(){S.sq='';S.view=S.back||'overview';render();scrollTo(0,0)},
 ratesave(e){const c=e.dataset.v,r=parseFloat($('#rt-'+c).value);if(!(r>0))return toast('Enter a rate above 0');E.setRate(S.rates,c,today(),r);save();render();toast(`1 ${c} = ${r} ${S.cur} from today`)},ratedel(e){delete S.rates[e.dataset.v];save();render()},rateadd(){const c=$('#ncur').value,r=parseFloat($('#ncr').value);if(!(r>0))return toast(`Enter how much 1 ${c} is worth in ${S.cur}`);E.setRate(S.rates,c,today(),r);save();render();toast(`${c} added`)},
 curconv(e){const r=parseFloat($('#cdr').value);if(!(r>0))return toast('Enter the rate');convertHome(e.dataset.v,r);closeModal();render();toast(`Totals are in ${S.cur} now`,{undo:1})},curlabel(e){mark('currency change');S.cur=e.dataset.v;save();closeModal();render();toast(`Amounts are shown as ${S.cur}`,{undo:1})},
 ruledel(e){const k=e.dataset.v;mark('forgetting a rule');delete S.rules[k];for(const t of S.tx)if(ruleKey(t.desc,t.amt)===k&&!t.xf)t.cat=categorize(t.desc,t.amt);regular();save();render();toast('Forgotten',{undo:1})}
});
/** From a number to its payments, keeping the period and person on screen. */
function jump(o){const rg=getRange();clearFilters();Object.assign(S,o);if(rg&&S.range!=='all'){S.ffrom=rg.from;S.fto=rg.end}S.fp=false;S.view='tx';render();scrollTo(0,0)}
function sortOne(k,cat){if(!cat)return;mark(`sorting ${pretty(k.replace('+',''))}`);const n=applyRule(k,cat);save();render();toast(cat===RECV?'Kept out of income':cat==='Other'?'Left as Other':`${plur(n,'payment')} moved to ${cat}`,{undo:1})}
document.addEventListener('click',e=>{const t=e.target.closest('[data-act]');if(t&&A[t.dataset.act]){A[t.dataset.act](t,e)}else if(e.target.id==='modal'&&!$('[data-act=pwok]'))closeModal()});
const C={
 perpage(el){S.limit=+el.value;S.pf.per=S.limit;S.page=0;save();renderTxRows()},
 iacct(el){readImp();S.imp.acct=el.value;S.imp.how='';S.imp.over={};keep(txDialog)},impmap(){readImp();S.imp.over={};keep(txDialog)},
 mwsel(){mwDialog($('#mwm').value,$('#mwr').checked)},
 stbank(el){const i=S.imp;if(!i||!i.stmt)return;const m=$('#imem');if(m)i.mem=m.value;i.stmt.bank=canonBank(el.value);i.stmt.bankSure=true;i.bankHint='';stmtDialog()},
 mname(el){const m=S.members.find(x=>x.id===el.dataset.id);m.name=el.value.trim()||m.name;save();render()},
 pwmeter(el){const n=strength(el.value),m=$(el.id==='gpw1'?'#gpm':'#pwm');m.style.width=(n*25)+'%';m.style.background=n>=3?'var(--in)':n===2?'var(--warn)':'var(--out)'},
 bkevery(el){bk.every=+el.value;saveMeta();toast(bk.every?`Backup reminder every ${bk.every} days`:'Backup reminders are off')},
 autolock(el){autoLockMin=+el.value;saveMeta();toast(autoLockMin?`Auto-lock after ${autoLockMin} min`:'Auto-lock is off')},
 htype(el){const f=$('#hfy');if(!f.value&&LIMITS[el.value])f.placeholder='Up to '+money(LIMITS[el.value])},
 stpick(el){S.imp.pick[+el.dataset.n]=el.checked},sthold(el){S.imp.hold=el.checked},
};
Object.assign(C,{
 cat(el){const t=S.tx.find(x=>x.id===el.dataset.id),cat=el.value;mark('category change');if(t.xf){const p=S.tx.find(x=>x!==t&&x.xf===t.xf);unlinkXf(t);t.xn=1;if(p)p.xn=1}const k=ruleKey(t.desc,t.amt);t.cat=cat;undoS.one={id:t.id,cat};const n=applyRule(k,cat);save();renderTxRows();renderChrome();toast(n?`Moved ${n+1} “${pretty(mkey(t.desc))}” payments to ${cat}`:'Category updated',{undo:1,alt:n?['Only this one','onlyone']:null})},
 srt(el){sortOne(el.dataset.k,el.value)},rulec(el){mark('rule change');applyRule(el.dataset.k,el.value);save();render();toast('Updated',{undo:1})},
 cur(el){curDialog(el.value);el.value=S.cur},fdate(el){S[el.dataset.k]=el.value;S.page=0;renderTxRows();const c=$('.fbtn');if(c){const n=txFilterN();c.innerHTML=`${svg(ICON.filter,16)}Filters${n?`<span class="cnt">${n}</span>`:''}`}},
 setsec(el){if(el.value==='upd')A.updpage();else settings(el.value)},pref(el){const v=el.dataset.k==='per'?+el.value:el.value;S.pf[el.dataset.k]=v;if(el.dataset.k==='per')S.limit=v;if(el.dataset.k==='range'){S.range=v;S.off=0}save();toast('Saved')},
 mcolor(el){S.members.find(x=>x.id===el.dataset.id).color=el.value;save();render()},
 sbre(){const g=i=>$('#'+i).value,v=g('sbv');keep(()=>acctForm(S._af,{type:g('sbt'),cur:g('sbc2'),name:g('sbn'),bank:g('sbb'),no:g('sbno'),member:g('sbm')}));$('#sbv').value=v},
 axre(){axRead();if($('#tcur')&&document.activeElement===$('#tcur'))S.ax.chg='';keep(()=>payForm())},axcat(el){axRead();S.ax.cat=el.value;keep(()=>payForm())},
 impinc(el){S.imp.over[+el.dataset.n]=el.checked;readImp();keep(txDialog)}
});
function readImp(){const i=S.imp;if(!i||i.kind!=='tx')return;const v=(id,k)=>{const e=$('#'+id);if(e)i.map[k]=+e.value};v('mdate','date');v('mdesc','desc');v('mamt','amt');v('mbal','bal');v('mdeb','debit');v('mcre','credit');
  const g=(id,k)=>{const e=$('#'+id);if(e)i[k]=e.type==='checkbox'?e.checked:e.value};g('iorder','order');g('iflip','flip');g('inm','nm');g('ity','acctType');g('imem','mem');g('icur','cur');g('iacct','acct');const d=$('#modal details.cols');if(d)i.colsOpen=d.open}
document.addEventListener('change',e=>{const t=e.target;if(t.dataset&&t.dataset.change&&C[t.dataset.change]){C[t.dataset.change](t)}
  else if(t.id==='fysel'){if(t.value){const [k,o]=t.value.split('|');S.range=k;S.off=+(o||0);render()}}
  else if(t.id==='bkfile'){t.files[0]&&t.files[0].text().then(x=>{$('#bktxt').value=x})}
  else if(t.id==='file'){const f=[...t.files];t.value='';takeFiles(f)}});
let qT;document.addEventListener('input',e=>{const t=e.target;if(t.id==='q'){S.q=t.value;S.page=0;clearTimeout(qT);qT=setTimeout(renderTxRows,S.tx.length>4000?140:0)}
  else if(t.id==='sq'){S.sq=t.value;if(S.view!=='settings')S.view='settings';render()}else if(t.id==='rq'){S._rq=t.value;const p=t.selectionStart;render();const n=$('#rq');n.focus();n.setSelectionRange(p,p)}
  else if(t.id==='tdesc'&&S.ax&&S.ax.type!=='mv'&&!S.ax.cat){const c=t.value?categorize(t.value,S.ax.type==='in'?1:-1):'',on=$('#axc');if(on){S.ax.desc=t.value;const chip=(act,v,o,x,s)=>`<button type="button" class="fchip" ${s?`style="--c:${s}"`:''} aria-pressed="${o}" data-act="${act}" data-v="${esc(v)}">${x}</button>`;on.innerHTML=axCats(S.ax,c,topCatsOf(S.ax.type),chip)}}
  else if(t.id==='tamt'&&$('#tchg')){const r=fxGuess($('#tcur').value,acur(S.accts.find(a=>a.id===S.ax.acct)),$('#tdate').value||today());if(r)$('#tchg').value=t.value?Math.round(t.value*r*100)/100:''}
  else if(t.dataset&&/^pwmeter/.test(t.dataset.change))C.pwmeter(t)});
document.addEventListener('keydown',e=>{const inF=/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||''),open=!$('#modal').hidden;
  if(e.key==='Escape'&&open&&!$('[data-act=pwok]')&&!$('[data-act=recdone]')){if(S.imp)A.impcancel();else closeModal()}
  if(e.key==='Enter'){const id=e.target.id;if(id==='pw')A.pwok();else if(id==='lockpw')doUnlock();else if(id==='gpw1'||id==='gpw2')gateGo();else if(/^t(amt|desc|note|chg)$/.test(id)&&S.ax){e.preventDefault();txSave(false)}else if(id==='newm')A.madd();else if(id==='pwc'||id==='pw1'||id==='pw2'){const b=$('#secgo');if(b)b.click()}}
  if(e.key==='Tab'&&open){const f=[...$('#modal').querySelectorAll('button:not([disabled]),input:not([disabled]),select,textarea,summary,a[href]')].filter(x=>x.offsetParent);if(f.length){const a=f[0],z=f[f.length-1];if(e.shiftKey&&(document.activeElement===a||document.activeElement===$('#modal .sheet'))){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}}}
  if(!inF&&!open&&$('#cmd').hidden&&booted&&$('#lock').hidden&&$('#gate').hidden&&!e.metaKey&&!e.ctrlKey&&!e.altKey){if(e.key==='n'){e.preventDefault();A.add()}else if(e.key==='i'){e.preventDefault();A.import()}}});
/* Files or a copied table pasted anywhere start an import. */
addEventListener('paste',e=>{if(!booted||!$('#modal').hidden||/INPUT|TEXTAREA/.test((e.target||{}).tagName||''))return;const d=e.clipboardData;if(!d)return;if(d.files&&d.files.length){e.preventDefault();return takeFiles([...d.files])}const t=d.getData('text/plain')||'';if(t.trim().split('\n').length>=2&&/\t/.test(t)){e.preventDefault();takeFiles([new File([t],pasteN(),{type:'text/csv'})])}});
/* Installed app: open a statement with Portfolio from the file manager (launchQueue), or share one to it on Android (sw.js keeps it until we take it). */
let waiting=[];const takeWaiting=()=>{if(booted&&waiting.length){const f=waiting;waiting=[];takeFiles(f)}};
if('launchQueue' in window)launchQueue.setConsumer(async p=>{if(!p.files||!p.files.length)return;waiting.push(...await Promise.all(p.files.map(h=>h.getFile())));takeWaiting()});
async function takeShared(){try{if(!('caches' in window)||!location.protocol.startsWith('http')||!(await caches.has('pf-shared')))return;const c=await caches.open('pf-shared');for(const r of await c.keys()){const x=await c.match(r);if(x)waiting.push(new File([await x.blob()],decodeURIComponent(x.headers.get('x-name')||'shared.pdf')))}await caches.delete('pf-shared');takeWaiting()}catch(e){console.error(e)}}
takeShared();
/* tooltips + chart highlight */
const tip=$('#tip');
function tipMove(e){const t=e.target.closest&&e.target.closest('[data-tip]');if(!t){tip.style.opacity=0;return}tip.innerHTML=t.getAttribute('data-tip');tip.style.opacity=1;
  const w=tip.offsetWidth,h=tip.offsetHeight;let x=e.clientX+14,y=e.clientY+14;if(x+w>innerWidth-8)x=e.clientX-w-14;if(y+h>innerHeight-8)y=e.clientY-h-14;tip.style.left=Math.max(8,x)+'px';tip.style.top=Math.max(8,y)+'px'}
document.addEventListener('pointermove',e=>{const h=e.target.closest&&e.target.closest('.hit');document.querySelectorAll('.guide').forEach(g=>g.style.opacity=0);if(h){const g=h.closest('svg').querySelector('.guide');if(g){g.setAttribute('x1',h.dataset.x);g.setAttribute('x2',h.dataset.x);g.style.opacity=.8}}});document.addEventListener('pointermove',tipMove);document.addEventListener('pointerdown',tipMove);document.addEventListener('pointerleave',()=>tip.style.opacity=0);
document.addEventListener('pointerover',e=>{const s=e.target.closest&&e.target.closest('[data-seg]');const d=$('[data-donut]');if(!d||!d._d)return;
  d.querySelectorAll('.seg').forEach(c=>c.style.opacity=s&&c.dataset.seg!==s.dataset.seg?.25:1);document.querySelectorAll('.lrow[data-seg]').forEach(r=>r.classList.toggle('hi',!!s&&r.dataset.seg===s.dataset.seg));
  const c=d.querySelector('.ctr');if(c){const it=s&&d._d.items.find(x=>x[0]===s.dataset.seg);c.innerHTML=it?`<small>${esc(it[0])}</small><b class="num">${compact(it[1])}</b>`:`<small>${esc(d._d.center[0])}</small><b class="num">${esc(d._d.center[1])}</b>`}});
/* drag and drop */
let dc=0;const dz=$('#drop');
addEventListener('dragenter',e=>{if(e.dataTransfer&&[...e.dataTransfer.types].includes('Files')){dc++;dz.hidden=false}});
addEventListener('dragleave',()=>{dc=Math.max(0,dc-1);if(!dc)dz.hidden=true});addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{e.preventDefault();dc=0;dz.hidden=true;if(e.dataTransfer.files.length)takeFiles([...e.dataTransfer.files])});
let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(()=>{CH.forEach(([id,fn])=>{const el=document.getElementById(id);if(el&&el._W!==el.clientWidth){el._W=el.clientWidth;fn(el)}});},120)});
/* command palette events */
$('#cmdq').addEventListener('input',()=>{cmdSel=0;drawCmd()});
$('#cmdq').addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();cmdSel=Math.min(cmdList.length-1,cmdSel+1);drawCmd()}else if(e.key==='ArrowUp'){e.preventDefault();cmdSel=Math.max(0,cmdSel-1);drawCmd()}else if(e.key==='Enter'){e.preventDefault();runCmd(cmdSel)}else if(e.key==='Escape')closeCmd()});
$('#cmdl').addEventListener('click',e=>{const b=e.target.closest('.ci');if(b)runCmd(+b.dataset.i)});
$('#cmd').addEventListener('click',e=>{if(e.target.id==='cmd')closeCmd()});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.dataset&&e.target.dataset.act==='xrow'){e.preventDefault();A.xrow(e.target)}});
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('#cmd').hidden?openCmd():closeCmd()}
  else if(e.key==='/'&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'')&&$('#cmd').hidden&&$('#modal').hidden){e.preventDefault();openCmd()}});
try{if(/Mac|iPhone|iPad/.test(navigator.platform))$('.search kbd').textContent='⌘K'}catch(e){}


/* theme */
const TK='pocketbook.theme';let themeMode='system';try{themeMode=localStorage.getItem(TK)||'system'}catch(e){}
const TMODES=['light','dark','tlight','tdark'];
function paintTheme(){const r=document.documentElement;if(!TMODES.includes(themeMode))themeMode='light';r.setAttribute('data-theme',themeMode==='tdark'||themeMode==='dark'?'dark':'light');themeMode==='tlight'||themeMode==='tdark'?r.setAttribute('data-sb',themeMode==='tdark'?'dark':'light'):r.removeAttribute('data-sb');const tb=$('#themebtn');if(tb){const d=effTheme()==='dark';tb.classList.toggle('dark',d);tb.setAttribute('aria-label',d?'Switch to light theme':'Switch to dark theme')}}
function effTheme(){return themeMode==='dark'||themeMode==='tdark'?'dark':'light'}
function setTheme(mode,btn){if(mode===themeMode)return;const go=()=>{themeMode=mode;try{localStorage.setItem(TK,mode)}catch(e){}paintTheme()};
  if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion:reduce)').matches){const b=btn.getBoundingClientRect(),st=document.documentElement.style;st.setProperty('--tx',(b.left+b.width/2)+'px');st.setProperty('--ty',(b.top+b.height/2)+'px');document.startViewTransition(go)}else go()}
document.addEventListener('click',e=>{const b=e.target.closest('[data-theme-toggle]');if(b)setTheme({light:'dark',dark:'light',tlight:'tdark',tdark:'tlight'}[themeMode]||'dark',b)});
paintTheme();
/* Same-origin update check: version.json is replaced when a new release is deployed. No third-party requests. */
async function checkUpdate(manual){
  try{const r=await fetch('version.json?'+Date.now(),{cache:'no-store'});if(!r.ok)throw 0;const v=String((await r.json()).version||'');
    if(v&&v!==VERSION){showUpdate(v);if(manual)toast('Version '+v+' is ready')}else if(manual)toast('You are on the latest version (v'+VERSION+')')}
  catch(e){if(manual)toast('Could not check. Updates apply to sites served over http(s).')}}
let updAvail='',instEv=null;
const standalone=()=>{try{return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}catch(e){return false}};
if(!DESK){addEventListener('beforeinstallprompt',e=>{e.preventDefault();instEv=e;try{renderChrome();if(S.view==='settings')render()}catch(x){}});addEventListener('appinstalled',()=>{instEv=null;toast('Portfolio is installed');try{renderChrome()}catch(x){}})}
async function installApp(){if(instEv){const e=instEv;instEv=null;try{e.prompt();await e.userChoice}catch(x){}try{renderChrome()}catch(x){}return}
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  modal(`<h2>Install Portfolio</h2><div class="muted">${ios?'In Safari tap <b>Share</b>, then <b>Add to Home Screen</b>.':'In Chrome or Edge open the browser menu (three dots) and choose <b>Install Portfolio</b> or <b>Add to Home screen</b>. The install icon in the address bar does the same.'}<br>Firefox on a computer cannot install web apps. Use the desktop download from the Releases page instead.</div><div class="acts"><button class="btn primary" data-act="close">Got it</button></div>`)}
function agoTxt(t){const m=Math.round((Date.now()-t)/60000);return m<1?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':Math.round(m/1440)+' d ago'}
function showUpdate(v){updAvail=v;try{renderChrome()}catch(e){}if($('#upd'))return;const d=document.createElement('div');d.id='upd';d.setAttribute('role','status');d.innerHTML=`<span>Portfolio <b>v${esc(v)}</b> is available.</span><button class="btn sm primary" data-act="reload">Reload</button><button class="btn sm" data-act="updx" aria-label="Dismiss">Later</button>`;document.body.appendChild(d)}
if(location.protocol.startsWith('http')){setTimeout(()=>checkUpdate(false),4000);if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{})}
boot();
})();
