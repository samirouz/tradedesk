
(()=>{'use strict';
const {SUPABASE_URL,SUPABASE_ANON_KEY}=window.TRADEDESK_CONFIG||{};
if(!SUPABASE_URL||!SUPABASE_ANON_KEY)throw new Error('Configuration Supabase absente.');
const $=id=>document.getElementById(id);
const specs={'MGC1!':10,'MES1!':5,'MNQ1!':2,'CL1!':1000,'XAUUSD':1,'BTCUSD':1};
let supabase=null,user=null,data=null,filter='all',editingId=null,activeTradeId=null,pendingTradeId=null,supabaseSdkPromise=null,initPromise=null,authListener=null;
const money=n=>(Number(n)||0).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
function setCloud(text,ok=false){$('cloudState').textContent=text;$('cloudState').classList.toggle('off',!ok)}
function showLogin(){ $('loginView').classList.remove('hidden');$('journalView').classList.add('hidden') }
function showJournal(){ $('loginView').classList.add('hidden');$('journalView').classList.remove('hidden') }
function normalizeRoot(root){
 if(typeof root==='string'){try{root=JSON.parse(root)}catch{root={}}}
 if(!root||typeof root!=='object'||Array.isArray(root))root={};
 return {...root,trades:Array.isArray(root.trades)?root.trades:[],opportunities:Array.isArray(root.opportunities)?root.opportunities:[],strategies:Array.isArray(root.strategies)?root.strategies:[],campaigns:Array.isArray(root.campaigns)?root.campaigns:[],realRefs:Array.isArray(root.realRefs)?root.realRefs:[],days:root.days&&typeof root.days==='object'?root.days:{},risks:Array.isArray(root.risks)?root.risks:[],settings:root.settings&&typeof root.settings==='object'?root.settings:{}};
}
async function withTimeout(p,ms,label){let timer;return Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(new Error(label)),ms))]).finally(()=>clearTimeout(timer))}
async function ensureSupabaseSdk(){
 if(window.supabase?.createClient)return window.supabase;
 if(supabaseSdkPromise)return supabaseSdkPromise;
 supabaseSdkPromise=(async()=>{
  const urls=[
   'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js',
   'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.js'
  ];
  let lastError=null;
  for(const src of urls){
   try{
    await new Promise((resolve,reject)=>{
     const script=document.createElement('script');
     let settled=false;
     const finish=(error)=>{
      if(settled)return;settled=true;clearTimeout(timer);
      if(error){script.remove();reject(error)}else resolve();
     };
     const timer=setTimeout(()=>finish(new Error('Délai dépassé pour '+new URL(src).hostname)),10000);
     script.src=src;script.async=true;
     script.onload=()=>window.supabase?.createClient?finish():finish(new Error('Le SDK chargé ne fournit pas createClient.'));
     script.onerror=()=>finish(new Error('Chargement impossible depuis '+new URL(src).hostname));
     document.head.appendChild(script);
    });
    if(window.supabase?.createClient)return window.supabase;
   }catch(error){lastError=error}
  }
  throw new Error('Impossible de charger le module Supabase Auth. '+(lastError?.message||'Vérifie la connexion internet puis recharge.'));
 })().finally(()=>{supabaseSdkPromise=null});
 return supabaseSdkPromise;
}
async function init(){
 if(supabase?.auth)return supabase;
 if(initPromise)return initPromise;
 initPromise=(async()=>{
  const sdk=await ensureSupabaseSdk();
  const client=sdk.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storage:window.localStorage}});
  if(!client||!client.auth||typeof client.auth.getSession!=='function'||typeof client.auth.signInWithPassword!=='function'){
   throw new Error('Le client Supabase a été créé, mais son module Auth est absent ou incomplet.');
  }
  supabase=client;
  if(!authListener){
   const result=supabase.auth.onAuthStateChange((event)=>{
    if(event==='SIGNED_OUT'){user=null;data=null;showLogin()}
   });
   authListener=result?.data?.subscription||true;
  }
  const {data:sessionData,error}=await withTimeout(supabase.auth.getSession(),10000,'Lecture de session trop longue.');
  if(error)throw error;
  if(sessionData?.session?.user){user=sessionData.session.user;await loadCloud()}else showLogin();
  return supabase;
 })().finally(()=>{initPromise=null});
 return initPromise;
}
function validLegacyRoot(root){
 if(typeof root==='string'){try{root=JSON.parse(root)}catch{return false}}
 if(!root||typeof root!=='object'||Array.isArray(root))return false;
 for(const k of ['trades','opportunities','strategies','campaigns','realRefs','risks'])if(root[k]!==undefined&&!Array.isArray(root[k]))return false;
 if(root.days!==undefined&&(!root.days||typeof root.days!=='object'||Array.isArray(root.days)))return false;
 if(root.settings!==undefined&&(!root.settings||typeof root.settings!=='object'||Array.isArray(root.settings)))return false;
 return true;
}
function hasLegacyContent(root){
 return ['trades','opportunities','strategies','campaigns','realRefs','risks'].some(k=>Array.isArray(root[k])&&root[k].length>0)||(root.days&&Object.keys(root.days).length>0);
}
function mergeLegacyIntoCloud(cloud,legacy){
 const merged={...legacy,...cloud};
 const mergeArray=(a,b)=>{const out=[],seen=new Set();[...(Array.isArray(a)?a:[]),...(Array.isArray(b)?b:[])].forEach(item=>{const key=item&&typeof item==='object'?(item.id||item.uuid||item.key||JSON.stringify(item)):String(item);if(seen.has(key))return;seen.add(key);out.push(item)});return out};
 for(const k of ['trades','opportunities','strategies','campaigns','realRefs','risks'])merged[k]=mergeArray(cloud[k],legacy[k]);
 merged.days={...(legacy.days||{}),...(cloud.days||{})};
 merged.settings={...(legacy.settings||{}),...(cloud.settings||{})};
 for(const k of ['instruments','strategies','timeframes','confluences','errors'])if(Array.isArray(legacy.settings?.[k])||Array.isArray(cloud.settings?.[k]))merged.settings[k]=mergeArray(cloud.settings?.[k],legacy.settings?.[k]);
 merged.settings.instrumentSpecs={...(legacy.settings?.instrumentSpecs||{}),...(cloud.settings?.instrumentSpecs||{})};
 return normalizeRoot(merged);
}
async function migrateLegacyBrowserData(cloudRoot){
 let raw;
 try{raw=localStorage.getItem('tradedesk_v6_data')}catch{return cloudRoot}
 if(!raw)return cloudRoot;
 let legacy;
 try{legacy=JSON.parse(raw)}catch{return cloudRoot}
 if(!validLegacyRoot(legacy)||!hasLegacyContent(legacy))return cloudRoot;
 const merged=mergeLegacyIntoCloud(cloudRoot,legacy);
 if(JSON.stringify(merged)===JSON.stringify(cloudRoot))return cloudRoot;
 setCloud('CLOUD · IMPORT ANCIEN HISTORIQUE…');
 const {error}=await withTimeout(supabase.from('tradedesk_data').upsert({user_id:user.id,data:merged,updated_at:new Date().toISOString()},{onConflict:'user_id'}),20000,'Import cloud trop long.');
 if(error)throw new Error('Import de l’ancien historique impossible : '+error.message);
 return merged;
}
async function loadCloud(){
 setCloud('CLOUD · CHARGEMENT…');
 const {data:row,error}=await withTimeout(supabase.from('tradedesk_data').select('data,updated_at').eq('user_id',user.id).maybeSingle(),15000,'Lecture Supabase trop longue.');
 if(error)throw new Error('Lecture cloud : '+error.message);
 data=await migrateLegacyBrowserData(normalizeRoot(row?.data));
 showJournal();render();
 setCloud('CLOUD · SYNCHRONISÉ · '+data.trades.length+' TRADES',true);
}
async function persist(){
 if(!user||!supabase)throw new Error('Session cloud absente : enregistrement refusé.');
 const {data:latest,error:readError}=await withTimeout(supabase.from('tradedesk_data').select('data').eq('user_id',user.id).maybeSingle(),15000,'Relecture de sécurité trop longue.');
 if(readError)throw new Error('Relecture avant sauvegarde : '+readError.message);
 const latestRoot=normalizeRoot(latest?.data);
 // Le journal V9 ne modifie que les trades. Les nouveaux trades arrivés depuis un autre appareil sont conservés.
 const byId=new Map((latestRoot.trades||[]).map(t=>[t.id,t]));
 const changed=(data.trades||[]).find(t=>t.id===pendingTradeId);
 if(changed)byId.set(changed.id,changed);
 const merged={...latestRoot,trades:[...byId.values()]};
 const {error}=await withTimeout(supabase.from('tradedesk_data').upsert({user_id:user.id,data:merged,updated_at:new Date().toISOString()},{onConflict:'user_id'}),15000,'Écriture Supabase trop longue.');
 if(error)throw new Error('Écriture cloud : '+error.message);
 data=merged;pendingTradeId=null;setCloud('CLOUD · SYNCHRONISÉ',true);
}
function getMetrics(t){
 const pv=Number(data?.settings?.instrumentSpecs?.[t.instrument]?.pointValue)||specs[t.instrument]||0;
 const dir=t.direction==='Short'?-1:1;
 let remaining=0,avg=0,realized=0,initialQty=0,initialEntry=0,initialRisk=0,stop=Number(t.stop||0),target=Number(t.target||0);
 const events=Array.isArray(t.events)?t.events:[];
 if(events.length){
  for(const ev of events){const q=Number(ev.qty||0),p=Number(ev.price||0);
   if(ev.type==='entry'){remaining=q;avg=p;initialQty=q;initialEntry=p;stop=Number(ev.stop||0);target=Number(ev.target||0);initialRisk=stop&&pv?Math.abs(p-stop)*pv*q:Number(ev.riskUsd||0)}
   else if(ev.type==='add'&&q>0&&p>0){avg=(avg*remaining+p*q)/(remaining+q);remaining+=q}
   else if((ev.type==='partial'||ev.type==='exit')&&q>0&&p>0&&remaining>0){const closed=Math.min(q,remaining);realized+=(p-avg)*dir*closed*pv;remaining-=closed;if(!remaining)avg=0}
   else if(ev.type==='be')stop=avg||initialEntry;
   else if(ev.type==='stop')stop=p;
   else if(ev.type==='target')target=p;
  }
 }else{
  initialQty=Number(t.qty||0);initialEntry=Number(t.entry||0);avg=initialEntry;remaining=initialQty;
  initialRisk=stop&&pv?Math.abs(initialEntry-stop)*pv*initialQty:Number(t.riskUsd||0);
  const oldExit=Number(t.finalExitPrice||t.earlyExitPrice||t.closePrice||0);
  if(['Fermé','Clôturée'].includes(t.status)&&oldExit>0){realized=(oldExit-initialEntry)*dir*initialQty*pv;remaining=0}
  if(!remaining)avg=0;
 }
 const status=remaining>0?'open':'closed';
 const r=initialRisk>0&&status==='closed'?realized/initialRisk:null;
 return {pv,remaining,avg,realized,initialRisk,initialQty,initialEntry,stop,target,status,r};
}
function render(){
 const q=$('search').value.trim().toLowerCase();
 const all=data.trades.map(t=>({t,m:getMetrics(t)})).filter(x=>(filter==='all'||x.m.status===filter)&&(!q||[x.t.instrument,x.t.session,x.t.notes,x.t.bias].join(' ').toLowerCase().includes(q))).sort((a,b)=>((b.t.date||'')+(b.t.time||'')).localeCompare((a.t.date||'')+(a.t.time||'')));
 const closed=all.filter(x=>x.m.status==='closed');
 const pnl=closed.reduce((s,x)=>s+x.m.realized,0);
 const wins=closed.filter(x=>x.m.realized>0).length;
 $('statTrades').textContent=String(data.trades.length);
 $('statWin').textContent=closed.length?Math.round(wins/closed.length*100)+'%':'—';
 $('statPnl').textContent=closed.length?money(pnl)+' $':'—';
 $('statPnl').className=pnl>0?'positive':pnl<0?'negative':'';
 $('periodLabel').textContent=data.trades.length+' trades · historique cloud';
 $('tradeList').innerHTML=all.length?all.map(({t,m})=>{
 const result=m.status==='closed'?(m.realized>0?'+':'')+money(m.realized)+' $':'EN COURS';
 const cls=m.status==='closed'?(m.realized>=0?'positive':'negative'):'';
 return '<button class="trade" type="button" data-id="'+esc(t.id)+'"><div class="trade-head"><div><div class="ticker">'+esc(t.instrument||'Instrument')+' · '+esc(t.direction||'Long')+'</div><div class="meta">'+esc(t.date||'')+' '+esc(t.time||'')+' · '+esc(t.session||'')+'</div></div><div style="text-align:right"><span class="status '+(m.status==='closed'?'closed':'')+'">'+(m.status==='closed'?'CLÔTURÉ':'EN COURS')+'</span><div class="pnl '+cls+'" style="margin-top:7px">'+result+'</div></div></div><div class="levels"><span><small>ENTRÉE</small><b>'+esc(m.initialEntry||t.entry||'—')+'</b></span><span><small>STOP</small><b>'+esc(m.stop||'—')+'</b></span><span><small>TP</small><b>'+esc(m.target||'—')+'</b></span><span><small>RÉSULTAT</small><b>'+(m.r===null?'—':(m.r>0?'+':'')+m.r.toFixed(2)+' R')+'</b></span></div></button>'
 }).join(''):'<div class="empty">Aucun trade pour ce filtre.<br>Ajoute ton premier trade pour commencer.</div>';
 document.querySelectorAll('[data-id]').forEach(b=>b.addEventListener('click',()=>openDetail(b.dataset.id)));
 document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===filter));
}
function openForm(t=null){
 editingId=t?.id||null;
 const f=$('tradeForm');f.reset();
 const set=(n,v)=>{if(f.elements[n])f.elements[n].value=v??''};
 set('date',t?.date||today());set('time',t?.time||new Date().toTimeString().slice(0,5));set('instrument',t?.instrument||'MGC1!');set('session',t?.session||'London');set('direction',t?.direction||'Long');set('timeframe',t?.timeframe||'M15');set('entry',t?.initialEntry??t?.entry??'');set('stop',t?.stop??t?.currentStop??'');set('target',t?.target??t?.currentTarget??'');set('qty',t?.initialQty??t?.qty??1);set('bias',t?.bias||'Neutre');set('market',t?.market||'Indécis');set('notes',t?.notes||'');
 $('formTitle').textContent=t?'Modifier le trade':'Nouveau trade';$('formError').textContent='';$('formOverlay').classList.add('show');
}
function closeOverlay(id){$(id).classList.remove('show')}
$('tradeForm').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,fd=new FormData(f),v=Object.fromEntries(fd.entries());
 const entry=Number(v.entry),stop=Number(v.stop),target=Number(v.target),qty=Number(v.qty),direction=v.direction;
 if(!(entry>0&&stop>0&&qty>0)){ $('formError').textContent='Entrée, Stop Loss et quantité doivent être valides.';return}
 if(direction==='Long'&&stop>=entry||direction==='Short'&&stop<=entry){$('formError').textContent='Le Stop Loss doit être du bon côté de l’entrée.';return}
 if(target>0&&(direction==='Long'?target<=entry:target>=entry)){$('formError').textContent='Le Take Profit doit être du bon côté de l’entrée.';return}
 const btn=$('saveTradeBtn');btn.disabled=true;btn.textContent='Enregistrement cloud…';$('formError').textContent='';
 try{
  const now=new Date().toISOString(),id=editingId||('td_'+crypto.randomUUID());
  const old=data.trades.find(t=>t.id===id);
  let trade;
  if(old){
   trade={...old,date:v.date,time:v.time,instrument:v.instrument,session:v.session,direction, timeframe:v.timeframe,bias:v.bias,market:v.market,notes:v.notes,entry,stop,target,qty};
   if(Array.isArray(old.events)&&old.events.length){trade.events=old.events.map((ev,i)=>i===0?{...ev,price:entry,qty,stop,target}:ev)}
   else trade.events=[{type:'entry',price:entry,qty,stop,target,at:old.createdAt||now,label:'Entrée initiale'}];
   trade.updatedAt=now;
  }else{
   trade={id,date:v.date,time:v.time,instrument:v.instrument,session:v.session,direction,timeframe:v.timeframe,bias:v.bias,market:v.market,notes:v.notes,entry,stop,target,qty,hasStop:true,hasPartial:false,partialQty:0,partialPrice:0,customRisk:false,customRiskUsd:0,riskUsd:0,createdAt:now,updatedAt:now,images:[],confluences:[],errors:[],audit:[],events:[{type:'entry',price:entry,qty,stop,target,at:now,label:'Entrée initiale'}]};
  }
  if(old)data.trades=data.trades.map(x=>x.id===id?trade:x);else data.trades.unshift(trade);
  pendingTradeId=id;
  await persist();closeOverlay('formOverlay');render();
 }catch(err){$('formError').textContent=err.message||'Enregistrement impossible.'}
 finally{btn.disabled=false;btn.textContent='Enregistrer dans le cloud'}
});
function openDetail(id){
 const t=data.trades.find(x=>x.id===id);if(!t)return;activeTradeId=id;const m=getMetrics(t);
 $('detailTitle').textContent=(t.instrument||'Trade')+' · '+(t.direction||'Long');
 const ev=(t.events||[]).map(x=>'<div class="event">'+esc(x.label||x.type)+' · '+esc(x.price||'—')+' · '+esc(x.qty||'')+' · '+esc(x.at||'')+'</div>').join('');
 $('detailContent').innerHTML='<div class="levels"><span><small>ENTRÉE</small><b>'+esc(m.initialEntry||t.entry||'—')+'</b></span><span><small>STOP</small><b>'+esc(m.stop||'—')+'</b></span><span><small>TAKE PROFIT</small><b>'+esc(m.target||'—')+'</b></span><span><small>QUANTITÉ RESTANTE</small><b>'+m.remaining+'</b></span></div><div class="detail-block"><div class="detail-title">HISTORIQUE DE POSITION</div>'+(ev||'<div class="event">Historique non disponible pour cet ancien enregistrement.</div>')+'</div><div class="form-actions"><button class="btn" id="editCurrent">Modifier</button>'+(m.status==='open'?'<button class="btn primary" id="closeCurrent">Clôturer</button>':'')+'</div><div id="detailError" class="error" style="font-size:12px;margin-top:10px"></div>';
 $('detailOverlay').classList.add('show');
 $('editCurrent').onclick=()=>{closeOverlay('detailOverlay');openForm(t)};
 if(m.status==='open')$('closeCurrent').onclick=()=>closeTrade(t,m);
}
async function closeTrade(t,m){
 const raw=prompt('Prix de sortie réel :');if(raw===null)return;const price=Number(raw.replace(',','.'));
 if(!(price>0)){alert('Prix de sortie invalide.');return}
 const qty=m.remaining;if(!(qty>0))return;
 t.events=Array.isArray(t.events)?t.events:[{type:'entry',price:m.initialEntry,qty:m.initialQty,stop:m.stop,target:m.target,at:t.createdAt||new Date().toISOString(),label:'Entrée initiale'}];
 t.events.push({type:'exit',price,qty,reason:'manual',at:new Date().toISOString(),label:'Clôture manuelle'});
 t.finalExitPrice=price;t.updatedAt=new Date().toISOString();pendingTradeId=t.id;
 const b=$('closeCurrent');if(b){b.disabled=true;b.textContent='Enregistrement…'}
 try{await persist();closeOverlay('detailOverlay');render()}catch(e){$('detailError').textContent=e.message}
}
$('newTrade').onclick=()=>openForm();
$('refresh').onclick=async()=>{try{await loadCloud()}catch(e){setCloud('CLOUD · ERREUR');alert(e.message)}};
$('search').addEventListener('input',render);
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;render()});
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>closeOverlay(b.dataset.close));
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();const btn=$('loginBtn');btn.disabled=true;btn.textContent='Connexion…';$('loginError').textContent='';
 try{
  if(!supabase?.auth){await init();if(!supabase?.auth)throw new Error('Supabase n’est pas initialisé. Recharge la page puis réessaie.')}
  const {data:res,error}=await withTimeout(supabase.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value}),15000,'Connexion trop longue.');
  if(error)throw error;if(!res.session)throw new Error('Aucune session retournée par Supabase.');
  user=res.user||res.session.user;await loadCloud()
 }
 catch(err){$('loginError').textContent=err.message||'Connexion impossible.'}
 finally{btn.disabled=false;btn.textContent='Se connecter'}
});
$('logout').onclick=async()=>{try{await supabase.auth.signOut({scope:'local'})}catch(e){alert(e.message)}};
window.addEventListener('online',()=>{if(user)loadCloud().catch(e=>setCloud('CLOUD · HORS LIGNE'))});
init().catch(e=>{$('loginError').textContent=e.message||'Initialisation impossible.';showLogin()});
})();

