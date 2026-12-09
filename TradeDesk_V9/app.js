
(()=>{'use strict';
const $=id=>document.getElementById(id), today=()=>new Date().toLocaleDateString('en-CA');
const KEY='tradedesk_v6_data';
const CLOUD_CLEAR_PENDING_KEY=KEY+'_cloud_clear_pending';
let cloudClearAuthorized=localStorage.getItem(CLOUD_CLEAR_PENDING_KEY)==='1';
const INSTRUMENT_CATALOG={
 'MGC1!':{name:'Micro Gold Futures',market:'CME',tickSize:0.1,tickValue:1,pointValue:10,currency:'USD',verified:true},
 'MES1!':{name:'Micro E-mini S&P 500',market:'CME',tickSize:0.25,tickValue:1.25,pointValue:5,currency:'USD',verified:true},
 'MNQ1!':{name:'Micro E-mini Nasdaq-100',market:'CME',tickSize:0.25,tickValue:0.5,pointValue:2,currency:'USD',verified:true},
 'CL1!':{name:'WTI Crude Oil Futures',market:'CME',tickSize:0.01,tickValue:10,pointValue:1000,currency:'USD',verified:true},
 'ES1!':{name:'E-mini S&P 500 Futures',market:'CME',tickSize:0.25,tickValue:12.5,pointValue:50,currency:'USD',verified:true},
 'NQ1!':{name:'E-mini Nasdaq-100 Futures',market:'CME',tickSize:0.25,tickValue:5,pointValue:20,currency:'USD',verified:true},
 'MGC':{name:'Micro Gold Futures',market:'CME',tickSize:0.1,tickValue:1,pointValue:10,currency:'USD',verified:true},
 'MES':{name:'Micro E-mini S&P 500',market:'CME',tickSize:0.25,tickValue:1.25,pointValue:5,currency:'USD',verified:true},
 'MNQ':{name:'Micro E-mini Nasdaq-100',market:'CME',tickSize:0.25,tickValue:0.5,pointValue:2,currency:'USD',verified:true},
 'ES':{name:'E-mini S&P 500 Futures',market:'CME',tickSize:0.25,tickValue:12.5,pointValue:50,currency:'USD',verified:true},
 'NQ':{name:'E-mini Nasdaq-100 Futures',market:'CME',tickSize:0.25,tickValue:5,pointValue:20,currency:'USD',verified:true},
 'CL':{name:'WTI Crude Oil Futures',market:'CME',tickSize:0.01,tickValue:10,pointValue:1000,currency:'USD',verified:true}
};
const defaults={trades:[],opportunities:[],deletedTradeIds:[],deletedOpportunityIds:[],strategies:[],campaigns:[],realRefs:[],days:{},risks:[],settings:{instruments:['MGC1!','MES1!','MNQ1!','CL1!','XAUUSD','BTCUSD'],instrumentSpecs:structuredClone(INSTRUMENT_CATALOG),strategies:['London Structure V1','NY Reversal V1','Breakout / Retest','Pullback'],timeframes:['M5','M15','M30','H1','H4','D1'],confluences:['CHoCH','BOS','iBOS','Liquidity Sweep','FVG','Order Block','VWAP','Volume Profile','POC','Premium / Discount','High / Low de session'],errors:['Entrée anticipée','Sortie prématurée','Stop Loss déplacé','FOMO','Revenge trading','Mauvaise lecture du contexte','Non-respect du risque','Surtrading','Trade hors setup']}};
let selectedBacktestMonth='all';
let localDataCorrupt=false;
let state=load(), currentPage='home', modalMode='', editingId=null, selectedDay=today(), calDate=new Date(), quickCampaignId=null, modalDirty=false;
function isPlainObject(v){return !!v&&typeof v==='object'&&!Array.isArray(v)}
function validateTradeDeskData(d){
 if(!isPlainObject(d))return false;
 for(const k of ['trades','opportunities','deletedTradeIds','deletedOpportunityIds','strategies','campaigns','realRefs','risks'])if(d[k]!==undefined&&!Array.isArray(d[k]))return false;
 if(d.days!==undefined&&!isPlainObject(d.days))return false;
 if(d.settings!==undefined&&!isPlainObject(d.settings))return false;
 if(isPlainObject(d.settings))for(const k of ['instruments','strategies','timeframes','confluences','errors'])if(d.settings[k]!==undefined&&!Array.isArray(d.settings[k]))return false;
 if(isPlainObject(d.settings?.instrumentSpecs)&&Object.values(d.settings.instrumentSpecs).some(v=>!isPlainObject(v)))return false;
 return true;
}
function load(){
 try{
  const raw=localStorage.getItem(KEY);if(!raw)return structuredClone(defaults);
  const parsed=JSON.parse(raw);if(!validateTradeDeskData(parsed)){localDataCorrupt=true;console.error('TradeDesk : sauvegarde locale invalide, écriture bloquée pour protéger les données.');return structuredClone(defaults)}
  return Object.assign(structuredClone(defaults),parsed,{settings:Object.assign({},defaults.settings,parsed.settings||{})});
 }catch(e){localDataCorrupt=true;console.error('TradeDesk : lecture locale impossible, écriture bloquée pour protéger les données.',e);return structuredClone(defaults)}
}

function authDiag(message){console.info('[TradeDesk auth] '+message)}
let supabaseClient=null,supabaseSdkPromise=null,supabaseClientPromise=null,currentUser=null,cloudSaveTimer=null,cloudBusy=false,cloudDirty=false,cloudLoadPromise=null,cloudWriteAllowed=false,authMode='login',authListener=null,authFlowVersion=0;let authSubmitInProgress=false;
const LEGACY_PIN_KEYS=['tradedesk_local_pin_v1','tradedesk_local_username_v1','tradedesk_pin_unlocked_v1'];
function clearLegacyPin(){LEGACY_PIN_KEYS.forEach(k=>{localStorage.removeItem(k);sessionStorage.removeItem(k)})}
const SUPABASE_URL='https://nqlfzojgqavaatjllkgb.supabase.co';
const SUPABASE_ANON_KEY='sb_publishable_uQSq149Vn9zIaGomnoaPtQ_9_oSRBwu';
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
     const finish=error=>{
      if(settled)return;
      settled=true;
      clearTimeout(timer);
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
async function getSupabaseClient(){
 if(supabaseClient?.auth?.getSession&&supabaseClient?.auth?.signInWithPassword)return supabaseClient;
 if(supabaseClientPromise)return supabaseClientPromise;
 supabaseClientPromise=(async()=>{
  const sdk=await ensureSupabaseSdk();
  const client=sdk.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storage:window.localStorage}});
  if(!client?.auth||typeof client.auth.getSession!=='function'||typeof client.auth.signInWithPassword!=='function'){
   throw new Error('Le client Supabase a été créé, mais son module Auth est absent ou incomplet.');
  }
  supabaseClient=client;
  return client;
 })().finally(()=>{supabaseClientPromise=null});
 return supabaseClientPromise;
}
function withTimeout(promise,ms,label){
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+' après '+Math.round(ms/1000)+' s')),ms)})]).finally(()=>clearTimeout(timer));
}
async function openCloudLogin(){
 // Afficher le formulaire immédiatement : ne pas attendre le SDK ni déclencher
 // l'autoremplissage iOS avant que le formulaire soit visible.
 const gate=$('cloudAuthGate');
 gate.style.display='flex';
 gate.style.zIndex='10030';
 setAuthMode('login');
 
 $('authError').textContent='Préparation de la connexion…';
 try{
  await getSupabaseClient();
  $('authError').textContent='';
 }catch(e){
  $('authError').textContent=e.message||'Service de connexion indisponible.';
 }
}
function setCloudStatus(message,online=false){
 const el=$('cloudStatus');if(el){el.textContent=message;el.classList.toggle('online',online)}
 const login=$('cloudConnectBtn'),logout=$('signOutBtn');
 if(login)login.style.display=currentUser?'none':'block';
 if(logout)logout.style.display=currentUser?'block':'none';
 const retry=$('cloudRetry');if(retry)retry.hidden=online;
}
function ensureCloudRetry(){
 const host=document.querySelector('.side-bottom');if(!host||$('cloudRetry'))return;
 const b=document.createElement('button');b.type='button';b.id='cloudRetry';b.className='text-link';b.textContent='Reconnecter le cloud ↻';b.hidden=true;b.style.marginTop='8px';b.addEventListener('click',retryCloudConnection);host.insertBefore(b,host.querySelector('#signOutBtn'));
}
function save(){
 if(localDataCorrupt){setCloudStatus('Données locales illisibles : sauvegarde bloquée',false);toast('Écriture bloquée pour protéger une ancienne sauvegarde illisible. Importe une copie valide avant de continuer.');return false}
 try{localStorage.setItem(KEY,JSON.stringify(state));setCloudStatus('Données enregistrées sur cet appareil',true)}
 catch(e){setCloudStatus('Stockage local indisponible',false);toast('Stockage presque plein : exporte une sauvegarde et réduis les captures.');return false}
 if(currentUser&&supabaseClient&&cloudWriteAllowed){cloudDirty=true;clearTimeout(cloudSaveTimer);cloudSaveTimer=setTimeout(()=>syncToCloud(),1200)}
 return true;
}
async function writeCloudSnapshot(){
 if(!currentUser||!supabaseClient)throw new Error('Session cloud absente');
 if(localDataCorrupt)throw new Error('Sauvegarde locale illisible : écriture cloud bloquée pour protéger les données.');
 if(!validateTradeDeskData(state)||(!hasDataObject(state)&&!cloudClearAuthorized))throw new Error('État vide ou invalide : aucune écriture cloud effectuée sans demande explicite de réinitialisation.');
 const {error}=await supabaseClient.from('tradedesk_data').upsert({user_id:currentUser.id,data:state,updated_at:new Date().toISOString()},{onConflict:'user_id'});
 if(error)throw new Error('Écriture cloud : '+(error.message||error.code||'erreur inconnue'));
 if(cloudClearAuthorized){cloudClearAuthorized=false;localStorage.removeItem(CLOUD_CLEAR_PENDING_KEY);}
}
async function syncToCloud(){
 if(!currentUser||!supabaseClient||!cloudWriteAllowed||cloudBusy||!cloudDirty)return;
 cloudBusy=true;cloudDirty=false;setCloudStatus('Cloud : synchronisation…');
 try{await writeCloudSnapshot();setCloudStatus('Cloud : synchronisé',true)}
 catch(e){cloudDirty=true;setCloudStatus('Cloud : erreur · '+(e?.message||'écriture impossible').slice(0,100));console.error('TradeDesk cloud sync:',e)}
 finally{cloudBusy=false;if(cloudDirty){clearTimeout(cloudSaveTimer);cloudSaveTimer=setTimeout(()=>syncToCloud(),12000)}}
}
async function flushCloudSync(){
 clearTimeout(cloudSaveTimer);
 if(!cloudDirty)return;
 if(cloudBusy){await withTimeout(new Promise(resolve=>{const check=()=>cloudBusy?setTimeout(check,100):resolve() }),5000,'Synchronisation en attente');}
 if(cloudDirty)await syncToCloud();
 if(cloudDirty)throw new Error('Synchronisation cloud non confirmée : tes données restent sur cet appareil.');
}
async function syncDeletionToCloud(){
 if(!currentUser||!supabaseClient||!cloudWriteAllowed)return;
 try{await flushCloudSync();setCloudStatus('Cloud : suppression synchronisée',true)}
 catch(e){setCloudStatus('Cloud : suppression en attente · '+(e?.message||'erreur').slice(0,70),false);toast('Suppression conservée sur cet appareil, synchronisation cloud à vérifier.')}
}
function hasDataObject(d){if(!d||typeof d!=='object'||Array.isArray(d))return false;return Object.entries(d).some(([key,value])=>key!=='settings'&&(Array.isArray(value)?value.length>0:value&&typeof value==='object'?Object.keys(value).length>0:value!==null&&value!==''))}
function hasLocalUserData(){return hasDataObject(state)}
function getTradeDataCounts(d){return {trades:d?.trades?.length||0,backtests:d?.opportunities?.length||0}}
function mergeCloudAndLocal(localData,cloudData){
 const base=Object.assign(structuredClone(defaults),cloudData||{}),local=Object.assign(structuredClone(defaults),localData||{});
 const merged=Object.assign({},local,base);
 const mergeArray=(a,b)=>{const out=[],seen=new Set();[...(Array.isArray(b)?b:[]),...(Array.isArray(a)?a:[])].forEach(item=>{const key=item&&typeof item==='object'?(item.id||item.uuid||item.key||JSON.stringify(item)):String(item);if(seen.has(key))return;seen.add(key);out.push(item)});return out};
 merged.deletedTradeIds=mergeArray(local.deletedTradeIds,base.deletedTradeIds);
 merged.deletedOpportunityIds=mergeArray(local.deletedOpportunityIds,base.deletedOpportunityIds);
 ['trades','opportunities','strategies','campaigns','realRefs','risks'].forEach(k=>merged[k]=mergeArray(local[k],base[k]));
 const deletedTrades=new Set(merged.deletedTradeIds),deletedOpps=new Set(merged.deletedOpportunityIds);
 merged.trades=merged.trades.filter(x=>!deletedTrades.has(x.id));
 merged.realRefs=merged.realRefs.filter(x=>!deletedTrades.has(x.sourceId));
 merged.opportunities=merged.opportunities.filter(x=>!deletedOpps.has(x.id));
 merged.days=Object.assign({},local.days||{},base.days||{});
 // Les listes de paramètres du cloud sont autoritaires : conserver exactement
 // leur contenu et leur ordre, sans réinjecter les valeurs par défaut supprimées.
 const cloudSettings=cloudData?.settings||{};
 merged.settings=Object.assign({},defaults.settings||{},cloudSettings);
 ['instruments','strategies','timeframes','confluences','errors'].forEach(k=>{
  if(Array.isArray(cloudSettings[k]))merged.settings[k]=[...cloudSettings[k]];
  else if(Array.isArray(local.settings?.[k]))merged.settings[k]=[...local.settings[k]];
 });
 merged.settings.instrumentSpecs=Object.assign({},defaults.settings?.instrumentSpecs||{},cloudSettings.instrumentSpecs||local.settings?.instrumentSpecs||{});
 return merged;
}
async function loadCloudData(){
 authDiag('Début récupération des données cloud');
 if(cloudLoadPromise){authDiag('Récupération cloud déjà en cours');return cloudLoadPromise;}
 cloudWriteAllowed=false;
 cloudLoadPromise=(async()=>{
  if(!currentUser||!supabaseClient)throw new Error('Session cloud absente');
  setCloudStatus('Cloud : récupération des données…');
  const result=await withTimeout(supabaseClient.from('tradedesk_data').select('data,updated_at').eq('user_id',currentUser.id).maybeSingle(),20000,'Lecture Supabase trop longue');
  const {data,error}=result;
  if(error){authDiag('Échec lecture cloud : '+(error.message||error.code||'erreur inconnue'));throw new Error('Lecture cloud : '+(error.message||error.code||'erreur inconnue'))}
  authDiag('Lecture Supabase réussie · '+(data?'sauvegarde cloud trouvée':'aucune ligne cloud'));
  let cloudState=data?.data;
  if(typeof cloudState==='string'){
   try{cloudState=JSON.parse(cloudState)}catch(parseError){throw new Error('Les données cloud ne sont pas au format JSON attendu. Aucune donnée locale n’a été remplacée.')}
  }
  if(data){
   if(cloudState===null||cloudState===undefined||!validateTradeDeskData(cloudState))throw new Error('La ligne cloud existe mais son contenu est vide ou invalide. Aucune donnée locale ou distante n’a été écrasée.');
   // Le cloud est la source de vérité entre navigateurs. Ne jamais fusionner
   // les anciennes listes locales d’un navigateur avec la sauvegarde distante.
   state=mergeCloudAndLocal(defaults,cloudState);
   if(!validateTradeDeskData(state))throw new Error('La sauvegarde cloud a un format inattendu. Aucune donnée locale n’a été remplacée.');
   localDataCorrupt=false;
   try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){console.warn('TradeDesk : cache local non actualisé',e)}
   cloudDirty=false;cloudWriteAllowed=true;renderAll();nav('home');$('cloudAuthGate').style.display='none';
   const c=getTradeDataCounts(state);setCloudStatus('Cloud : synchronisé · '+c.trades+' trades / '+c.backtests+' backtests',true);
   authDiag('Restauration cloud autoritaire terminée');
   return;
  }
  // Aucun enregistrement cloud : initialiser le cloud depuis les données locales
  // uniquement lors de la toute première création de la sauvegarde.
  if(localDataCorrupt)throw new Error('Aucune sauvegarde cloud trouvée et les données locales sont illisibles. Aucune écriture effectuée.');
  if(hasLocalUserData()){
   setCloudStatus('Cloud : première sauvegarde de cet appareil…');
   await withTimeout(writeCloudSnapshot(),20000,'Écriture Supabase trop longue');
   cloudDirty=false;cloudWriteAllowed=true;try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){}
   $('cloudAuthGate').style.display='none';
   const c=getTradeDataCounts(state);setCloudStatus('Cloud : synchronisé · '+c.trades+' trades / '+c.backtests+' backtests',true);
   return;
  }
  cloudWriteAllowed=true;$('cloudAuthGate').style.display='none';setCloudStatus('Cloud : prêt · aucune donnée distante',true);
 })();
 try{return await cloudLoadPromise}finally{cloudLoadPromise=null}
}

function showLocalMode(message){
 // Échec cloud = accès refusé. Ne jamais basculer en mode local après authentification.
 cloudWriteAllowed=false;
 $('cloudAuthGate').style.display='flex';
 setAuthMode('login');
 setCloudStatus(message||'Cloud : indisponible · connexion requise',false);
 $('authError').textContent='La session est reconnue, mais les données cloud ne sont pas accessibles. Ton espace reste verrouillé pour protéger ton journal. Réessaie la connexion.';
 ensureCloudRetry();
}
async function retryCloudConnection(){
 const b=$('cloudRetry');if(b){b.disabled=true;b.textContent='Connexion…'}
 try{
  const client=await getSupabaseClient(),{data,error}=await withTimeout(client.auth.getSession(),8000,'Session Supabase trop longue');
  if(error)throw error;
  if(!data?.session){currentUser=null;$('cloudAuthGate').style.display='flex';setAuthMode('login');setCloudStatus('Cloud : connexion requise');return}
  currentUser=data.session.user;await loadCloudData();
 }catch(e){console.warn('TradeDesk cloud retry:',e);showLocalMode('Cloud : erreur · '+(e?.message||'cause inconnue').slice(0,100));toast(e?.message||'Connexion cloud impossible')}
 finally{if(b){b.disabled=false;b.textContent='Reconnecter le cloud ↻';b.hidden=!!(currentUser&&supabaseClient&&!cloudDirty)}}
}
function setAuthMode(mode){
 authMode=mode;$('authTitle').textContent=mode==='login'?'Connexion':'Créer mon compte';$('authDescription').textContent=mode==='login'?'Connecte-toi avec ton adresse e-mail et ton mot de passe.':'Crée ton compte TradeDesk avec ton adresse e-mail et un mot de passe.';$('authSubmit').textContent=mode==='login'?'Se connecter':'Créer mon compte';$('authToggle').textContent=mode==='login'?'Créer mon compte':'J’ai déjà un compte';$('authPassword').autocomplete=mode==='login'?'current-password':'new-password';$('authError').textContent='';
}
async function handleAuthenticatedSession(session){
 if(!session?.user)return;
 currentUser=session.user;
 try{await loadCloudData()}
 catch(e){console.warn('TradeDesk récupération cloud:',e);showLocalMode('Cloud : erreur · '+(e?.message||'cause inconnue').slice(0,100))}
}
async function initCloudBackground(){
 // TradeDesk démarre immédiatement en mode local. Le cloud est restauré en arrière-plan
 // uniquement si une session Supabase existe déjà sur cet appareil.
 setCloudStatus('Mode local · données enregistrées sur cet appareil',true);
 try{
  const client=await withTimeout(getSupabaseClient(),10000,'Initialisation du cloud trop longue');
  const {data,error}=await withTimeout(client.auth.getSession(),8000,'Lecture de session trop longue');
  if(error)throw error;
  if(!data?.session?.user){
   currentUser=null;cloudWriteAllowed=false;
   setCloudStatus('Mode local · connexion cloud à réactiver ultérieurement',true);
   return;
  }
  currentUser=data.session.user;
  await loadCloudData();
  const c=getTradeDataCounts(state);
  setCloudStatus('Cloud synchronisé · '+c.trades+' trades / '+c.backtests+' backtests',true);
 }catch(e){
  currentUser=null;cloudWriteAllowed=false;
  setCloudStatus('Mode local · cloud indisponible, données conservées sur cet appareil',true);
  console.warn('TradeDesk : restauration cloud en arrière-plan indisponible ; mode local conservé.',e);
 }
}
async function initCloudAuth(){
 // Une tentative de connexion manuelle invalide cette vérification initiale,
 // pour qu'une réponse getSession plus ancienne ne réaffiche pas le formulaire.
 const initVersion=authFlowVersion;
 // Bloquer l’espace personnel tant que l’authentification n’a pas été vérifiée.
 $('cloudAuthGate').style.display='flex';setAuthMode('login');setCloudStatus('Cloud : vérification de la connexion…');
 ensureCloudRetry();
 try{
  const client=await getSupabaseClient();
  if(!authListener){
   authListener=client.auth.onAuthStateChange((event,session)=>{
    // Le formulaire est l'unique propriétaire du flux SIGNED_IN :
    // il vérifie la session puis charge les données. Ne jamais lancer ici
    // une seconde récupération concurrente qui pourrait rouvrir le portail.
    authDiag('Événement Supabase : '+event+(session?.user?' · utilisateur présent':' · sans utilisateur'));
    if(event==='SIGNED_IN')return;
    if(authSubmitInProgress&&event==='SIGNED_OUT')return;
    if(event==='SIGNED_OUT'){currentUser=null;cloudWriteAllowed=false;$('cloudAuthGate').style.display='flex';setAuthMode('login');setCloudStatus('Cloud : déconnecté',false);return}
    if(event==='TOKEN_REFRESHED'&&session?.user){currentUser=session.user;setCloudStatus('Cloud : session active',true)}
   });
  }
  const {data,error}=await withTimeout(client.auth.getSession(),8000,'Lecture de session trop longue');
  if(authFlowVersion!==initVersion)return;
  if(error)throw error;
  clearLegacyPin();
  if(data?.session){currentUser=data.session.user;try{await loadCloudData()}catch(e){console.warn('TradeDesk cloud au démarrage:',e);cloudWriteAllowed=false;$('cloudAuthGate').style.display='flex';setAuthMode('login');$('authError').textContent='Session reconnue, mais récupération des données cloud impossible : '+(e?.message||'erreur inconnue')+'. Réessaie de te connecter ou recharge la page.';setCloudStatus('Cloud : session détectée · synchronisation en échec',false);ensureCloudRetry()}}
  else{currentUser=null;cloudWriteAllowed=false;$('cloudAuthGate').style.display='flex';setCloudStatus('Cloud : connexion requise');}
 }catch(e){
  if(authFlowVersion!==initVersion)return;
  console.warn('TradeDesk initialisation cloud:',e);
  // Ne jamais masquer l’écran de connexion si la session n’a pas pu être vérifiée.
  currentUser=null;cloudWriteAllowed=false;$('cloudAuthGate').style.display='flex';setAuthMode('login');
  setCloudStatus('Cloud : connexion requise · '+(e?.message||'service indisponible').slice(0,80));
 }
}
let resumeAuthCheck=null,lastResumeAuthCheck=0;
async function checkSessionOnResume(){
 if(!supabaseClient||document.visibilityState==='hidden')return;
 if(resumeAuthCheck)return resumeAuthCheck;
 if(Date.now()-lastResumeAuthCheck<5000)return;
 lastResumeAuthCheck=Date.now();
 const checkVersion=authFlowVersion;
 resumeAuthCheck=(async()=>{
  try{
   let {data,error}=await supabaseClient.auth.getSession();
   if(error)throw error;
   if(checkVersion!==authFlowVersion)return;
   let session=data?.session;
   if(session?.expires_at&&session.expires_at<=Math.floor(Date.now()/1000)+600){
    const refreshed=await supabaseClient.auth.refreshSession();
    if(refreshed.error)throw refreshed.error;
    session=refreshed.data?.session||session;
   }
   if(checkVersion!==authFlowVersion)return;
   if(session?.user){
    currentUser=session.user;
    setCloudStatus('Cloud : session active',true);
    if(cloudDirty)await syncToCloud();
   }
  }catch(e){
   console.warn('TradeDesk reprise session:',e);
   setCloudStatus('Cloud : vérification momentanément indisponible');
   ensureCloudRetry();
  }
 })().finally(()=>{resumeAuthCheck=null});
 return resumeAuthCheck;
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')checkSessionOnResume()});
window.addEventListener('pageshow',()=>checkSessionOnResume());
window.addEventListener('online',()=>checkSessionOnResume());
$('cloudConnectBtn').addEventListener('click',openCloudLogin);
$('authToggle').onclick=()=>setAuthMode(authMode==='login'?'signup':'login');
$('authForm').addEventListener('submit',async e=>{
 e.preventDefault();
 e.stopPropagation();
 const submit=$('authSubmit'),errorBox=$('authError');
 if(submit.disabled)return;
 const mode=authMode,email=$('authEmail').value.trim(),password=$('authPassword').value;
 errorBox.textContent='';
 if(!email||!password){errorBox.textContent='Saisis ton adresse e-mail et ton mot de passe.';return}
 authFlowVersion++;
 authSubmitInProgress=true;
 authDiag('Formulaire envoyé : appel Supabase en cours');
 submit.disabled=true;submit.textContent='Connexion…';
 errorBox.textContent='Vérification des identifiants…';
 try{
  const client=await withTimeout(getSupabaseClient(),12000,'Initialisation du service de connexion trop longue');
  let result;
  if(mode==='signup')result=await withTimeout(client.auth.signUp({email,password}),15000,'Création du compte trop longue');
  else result=await withTimeout(client.auth.signInWithPassword({email,password}),15000,'Connexion trop longue');
  if(result.error){authDiag('Supabase refuse : '+(result.error.message||result.error.code||'erreur'));throw result.error}
  authDiag('Supabase répond sans erreur');
  const session=result.data?.session;
  const user=result.data?.user||session?.user;
  if(!session||!user){
   if(mode==='signup'){errorBox.textContent='Compte créé. Vérifie ton e-mail pour confirmer ton adresse, puis connecte-toi.';return}
   throw new Error('Supabase n’a pas retourné de session. Vérifie les identifiants et la confirmation de ton compte.');
  }
  // Vérifier que la session est réellement persistée et relisible avant de charger le compte.
  const verified=await withTimeout(client.auth.getSession(),8000,'Vérification de la session trop longue');
  if(verified.error)throw verified.error;
  if(!verified.data?.session?.user||verified.data.session.user.id!==user.id){
   throw new Error('Connexion acceptée, mais la session ne reste pas enregistrée sur cet appareil. Aucune donnée n’a été modifiée.');
  }
  authDiag('Session confirmée et relue dans Safari');
  currentUser=verified.data.session.user;cloudWriteAllowed=false;
  // Garder l’écran de connexion visible jusqu’à la fin du chargement des données.
  setCloudStatus('Cloud : connecté · récupération des données…');
  errorBox.textContent='';
  try{await loadCloudData()}
  catch(syncError){
   console.error('TradeDesk synchronisation après connexion:',syncError);
   showLocalMode('Cloud : synchronisation impossible · '+(syncError?.message||'erreur inconnue').slice(0,140));
  }
 }catch(err){
  authDiag('Échec connexion : '+(err?.message||'erreur inconnue'));
  console.error('TradeDesk connexion:',err);
  errorBox.textContent=err?.message||'Connexion impossible. Réessaie.';
  setCloudStatus('Cloud : connexion échouée');
 }finally{
  authSubmitInProgress=false;
  authDiag('Fin de la tentative de connexion');
  submit.disabled=false;
  submit.textContent=mode==='login'?'Se connecter':'Créer mon compte';
 }
});
$('signOutBtn')?.addEventListener('click',async()=>{
 if(!supabaseClient)return;
 try{await flushCloudSync();await supabaseClient.auth.signOut({scope:'local'})}
 catch(e){toast('Déconnexion annulée : synchronisation non confirmée. '+(e?.message||''));return}
 currentUser=null;clearLegacyPin();$('cloudAuthGate').style.display='flex';setAuthMode('login');setCloudStatus('Cloud : déconnecté');
});

function uid(){return 'td_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7)}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function fmt(v,n=2){return Number(v||0).toLocaleString('fr-FR',{maximumFractionDigits:n})}
function instrumentPriceUnit(ticker){
 const code=String(ticker||'').toUpperCase().replace(/!$/,'').replace(/[^A-Z0-9]/g,'');
 const custom=state.settings?.instrumentSpecs?.[ticker]||state.settings?.instrumentSpecs?.[code]||{};
 if(custom.quoteUnit||custom.priceUnit)return custom.quoteUnit||custom.priceUnit;
 if(/^(MGC|GC|XAUUSD)/.test(code))return '$/oz';
 if(/^(MES|ES|MNQ|NQ|MYM|YM|M2K|RTY|SPX|US500|NAS100|US30)/.test(code))return 'pts';
 if(/^(CL|MCL)/.test(code))return '$/baril';
 if(/^(BTC|ETH|SOL|BNB|XRP|ADA|DOGE)(USD|USDT|USDC)$/.test(code))return '$/'+code.replace(/(USDT|USDC|USD)$/,'');
 if(/^[A-Z]{6}$/.test(code)){
  const quote=code.slice(3);
  return quote+'/'+code.slice(0,3);
 }
 return '';
}
function formatInstrumentPrice(value,ticker){
 if(value===undefined||value===null||value==='')return '—';
 const unit=instrumentPriceUnit(ticker);
 return fmt(value,6)+(unit?' '+unit:'');
}
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');setTimeout(()=>$('toast').classList.remove('show'),2300)}
function showModal(title,html,mode,id=null){
 modalMode=mode;editingId=id;modalDirty=false;
 $('modalTitle').textContent=title;
 $('modalFields').innerHTML=html;
 $('modalBg').classList.toggle('detail-mode',mode==='detail'||mode==='econ-detail');$('modalBg').classList.toggle('econ-detail',mode==='econ-detail');
 $('modalBg').classList.add('open');
 document.body.classList.add('modal-open');
 const modal=$('modalBg').querySelector('.modal');
 if(modal)modal.scrollTop=0;
 const fields=$('modalFields');
 if(fields){fields.scrollTop=0;fields.scrollTo?.(0,0)}
}
function closeModal(force=false){
 if(!force&&modalDirty&&!confirm('Abandonner cette fiche ? Les modifications non enregistrées seront perdues.'))return;
 modalDirty=false;
 $('modalBg').classList.remove('open','detail-mode','econ-detail');
 document.body.classList.remove('modal-open');
 $('modalForm').reset();modalMode='';editingId=null;
}
$('modalForm').addEventListener('input',()=>{if(modalMode==='trade')modalDirty=true});$('modalForm').addEventListener('change',()=>{if(modalMode==='trade')modalDirty=true});
function field(label,name,html,full=false){return `<div class="field ${full?'full':''}"><label>${label}</label>${html}</div>`}
function input(name,label,value='',type='text',opts={}){const mode=opts.inputmode||(type==='number'?'decimal':null);return field(label,name,`<input name="${name}" type="${type}" value="${esc(value)}" ${opts.required?'required':''} ${opts.readonly?'readonly':''} ${opts.step?`step="${opts.step}"`:''} ${mode?`inputmode="${mode}"`:''} placeholder="${opts.placeholder||''}">`,opts.full)}
function select(name,label,options,value='',full=false){return field(label,name,`<select name="${name}">${options.map(x=>`<option value="${esc(x)}" ${x===value?'selected':''}>${esc(x)}</option>`).join('')}</select>`,full)}
function textarea(name,label,value='',full=true,placeholder=''){return field(label,name,`<textarea name="${name}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`,full)}
if('scrollRestoration' in history)history.scrollRestoration='auto';history.replaceState({tdPage:currentPage},'',location.href);document.body.classList.add('home-active');
function closeMobileNav(){document.body.classList.remove('nav-open');$('sidebar').classList.remove('open');$('sidebarBackdrop').classList.remove('open');$('mobileMenu').setAttribute('aria-expanded','false')}
function toggleMobileNav(){const open=!$('sidebar').classList.contains('open');$('sidebar').classList.toggle('open',open);$('sidebarBackdrop').classList.toggle('open',open);document.body.classList.toggle('nav-open',open);$('mobileMenu').setAttribute('aria-expanded',String(open))}
function nav(page,fromHistory=false){
 if(page==='backtest'||page==='backtest-log')page='trading';
 if(!page||!$('page-'+page))return;
 if(page===currentPage&&!$('modalBg').classList.contains('open'))return;
 if($('modalBg').classList.contains('open')){closeModal();if($('modalBg').classList.contains('open'))return}
 closeTradeLightbox();closeMobileNav();
 if(!fromHistory)history.pushState({tdPage:page},'',location.href);
 currentPage=page;
 document.body.classList.toggle('home-active',page==='home');
 document.querySelectorAll('.page').forEach(x=>x.classList.toggle('active',x.id==='page-'+page));
 document.querySelectorAll('#sidebar [data-page]').forEach(x=>x.classList.toggle('active',x.dataset.page===page));
 $('masthead').style.display=page==='home'?'flex':'none';
 $('globalHomeBtn').hidden=page==='home';
 document.body.classList.remove('modal-open','nav-open');
 window.scrollTo(0,0);
 if(page==='home')renderHome();if(page==='econ')renderEconomicFull();if(page==='trading')renderUnifiedJournal();if(page==='trade-log')renderTradeLog();if(page==='backtest')renderBacktest();if(page==='backtest-log')renderBacktestLog();if(page==='analytics')renderAnalytics();if(page==='calendar')renderCalendar();if(page==='settings'){showSettingsIndex();renderSettings()}
}
window.addEventListener('popstate',event=>{const target=event.state?.tdPage||'home';nav(target,true)});document.querySelectorAll('[data-page]').forEach(b=>b.addEventListener('click',()=>nav(b.dataset.page)));$('mobileMenu').onclick=toggleMobileNav;$('sidebarBackdrop').onclick=closeMobileNav;$('globalHomeBtn').onclick=()=>nav('home');$('globalHomeBtn').hidden=true;document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMobileNav()});$('modalClose').onclick=closeModal;$('modalCancel').onclick=closeModal;$('modalBg').addEventListener('click',e=>{if(e.target===$('modalBg'))closeModal()});
function partsAt(date,zone){const p=new Intl.DateTimeFormat('en-GB',{timeZone:zone,weekday:'short',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);return Object.fromEntries(p.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]))}
function timeAt(zone){return new Intl.DateTimeFormat('fr-FR',{timeZone:zone,hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date())}
function isSessionOpen(now,zone,start,end){const p=partsAt(now,zone),h=+p.hour,d=new Date(Date.UTC(+p.year,+p.month-1,+p.day)).getUTCDay();return d>=1&&d<=5&&(h>start||h===start)&&(h<end)}
function nextOpenAt(zone,start,end,now){const base=new Date(now);base.setMinutes(0,0,0);if(base<=now)base.setHours(base.getHours()+1);for(let i=0;i<8*24;i++){const t=new Date(base.getTime()+i*3600000),p=partsAt(t,zone),h=+p.hour,m=+p.minute,d=new Date(Date.UTC(+p.year,+p.month-1,+p.day)).getUTCDay();if(d>=1&&d<=5&&h===start&&m===0&&t>now)return t}return null}
const sessionSpecs=[{n:'ASIE · TOKYO',z:'Asia/Tokyo',a:9,b:18},{n:'LONDRES',z:'Europe/London',a:8,b:17},{n:'NEW YORK',z:'America/New_York',a:8,b:17}];let cachedNextOpens=null,lastSessionMinute='';
function sessions(){const now=new Date(),fmtParis=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',dateStyle:'full'});if($('liveDate'))$('liveDate').textContent=fmtParis.format(now)+' · Paris';const clocks=sessionSpecs.map(x=>{const p=partsAt(now,x.z),h=+p.hour,m=+p.minute,sec=+p.second,open=isSessionOpen(now,x.z,x.a,x.b),hourDeg=((h%12)+m/60)*30,minDeg=(m+sec/60)*6,secDeg=sec*6;return `<div class="world-clock"><div class="clock-face" aria-hidden="true"><i class="hand hour" style="transform:translateX(-50%) rotate(${hourDeg}deg)"></i><i class="hand minute" style="transform:translateX(-50%) rotate(${minDeg}deg)"></i><i class="hand second" style="transform:translateX(-50%) rotate(${secDeg}deg)"></i><i class="pin"></i></div><div class="clock-info"><span class="clock-city">${x.n.replace(' · ',' ')}</span><strong class="clock-time">${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}</strong><span class="clock-state ${open?'open':''}">${open?'Marché ouvert':'Marché fermé'}</span></div></div>`}).join('');if($('worldClocks'))$('worldClocks').innerHTML=clocks;}
setInterval(sessions,1000);sessions();
function closedTrades(rows){return rows.filter(t=>!['Ouvert','En cours'].includes(t.status)&&t.resultR!==''&&t.resultR!==null&&t.resultR!==undefined&&Number.isFinite(Number(t.resultR)))}
function stats(rows){const c=closedTrades(rows),r=c.map(t=>Number(t.resultR)),wins=r.filter(x=>x>0),loss=r.filter(x=>x<0),gw=wins.reduce((a,b)=>a+b,0),gl=Math.abs(loss.reduce((a,b)=>a+b,0));return{count:rows.length,closed:c.length,win:c.length?wins.length/c.length*100:null,exp:c.length?r.reduce((a,b)=>a+b,0)/c.length:null,pf:gl?gw/gl:gw?'∞':null,sum:r.reduce((a,b)=>a+b,0)}}
function drawCurve(el,rows,period='all'){let filtered=closedTrades(rows);const now=new Date(),todayStr=today();if(period==='7'||period==='30'){const days=Number(period),cut=new Date(now);cut.setDate(cut.getDate()-days+1);const min=cut.toISOString().slice(0,10);filtered=filtered.filter(t=>t.date>=min&&t.date<=todayStr)}else if(period==='month'){const min=todayStr.slice(0,8)+'01';filtered=filtered.filter(t=>t.date>=min&&t.date<=todayStr)}const ordered=filtered.slice().sort((a,b)=>(a.date+' '+(a.time||'')).localeCompare(b.date+' '+(b.time||'')));if(!ordered.length){el.innerHTML='<div class="chart-empty">La courbe apparaîtra après tes premiers trades clôturés.</div>';return}let v=0,vals=ordered.map(t=>v+=Number(t.resultR)),min=Math.min(0,...vals),max=Math.max(0,...vals),range=max-min||1,w=760,h=205,p=16,pts=vals.map((x,i)=>[p+(vals.length===1?(w-2*p)/2:i/(vals.length-1)*(w-2*p)),h-p-(x-min)/range*(h-2*p)]),d=pts.map((q,i)=>(i?'L':'M')+q[0]+','+q[1]).join(' ');el.innerHTML=`<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Courbe de performance cumulée en R"><line x1="${p}" y1="${h-p}" x2="${w-p}" y2="${h-p}" stroke="#e2e7df"/><line x1="${p}" y1="${p}" x2="${w-p}" y2="${p}" stroke="#edf0e9" stroke-dasharray="3 5"/><path d="${d}" fill="none" stroke="#16834f" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><text x="${p}" y="12" fill="#78847d" font-size="11">${fmt(vals.at(-1))}R</text></svg>`}
const ECON_API='https://showmytrades.com/api/public/calendar/v1';
const ECON_CACHE_KEY='tradedesk_economic_calendar_v1';
let economicEvents=[];let economicLastLoaded=0;let economicLoading=null;
// Hydratation synchrone du cache local : les annonces s'affichent avant tout appel réseau.
try{
 const cached=JSON.parse(localStorage.getItem(ECON_CACHE_KEY)||'null');
 if(cached&&Array.isArray(cached.events)){
  economicEvents=cached.events.filter(e=>e&&e.time&&e.title).sort((a,b)=>new Date(a.time)-new Date(b.time));
  economicLastLoaded=Number(cached.savedAt)||0;
 }
}catch(cacheReadError){console.warn('Cache économique illisible :',cacheReadError)}
function parisDate(d=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(d)}
function parisTime(iso){const d=new Date(iso);return new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hour12:false}).format(d)}
function parisDayLabel(iso){const d=new Date(iso);return new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',weekday:'long',day:'numeric',month:'long'}).format(d)}
function econImpactLabel(x){return ({high:'Fort',medium:'Moyen',low:'Faible',holiday:'Férié'})[x]||'—'}
function frenchEconomicTitle(title){
 const raw=String(title||'Publication économique').trim();
 const key=raw.toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ');
 const exact={
  'continuing jobless claims':'Inscriptions hebdomadaires au chômage (continuing claims)',
  'initial jobless claims':'Nouvelles inscriptions hebdomadaires au chômage',
  'unit labor costs':'Coût unitaire de la main-d’œuvre',
  'nonfarm productivity':'Productivité du secteur non agricole',
  'nonfarm payrolls':'Créations d’emplois non agricoles (NFP)',
  'non-farm payrolls':'Créations d’emplois non agricoles (NFP)',
  'unemployment rate':'Taux de chômage',
  'average hourly earnings':'Salaire horaire moyen',
  'consumer price index (cpi)':'Indice des prix à la consommation (CPI)',
  'core consumer price index (cpi)':'Indice des prix à la consommation hors alimentation et énergie (Core CPI)',
  'consumer price index':'Indice des prix à la consommation (CPI)',
  'core cpi':'Inflation sous-jacente (Core CPI)',
  'producer price index (ppi)':'Indice des prix à la production (PPI)',
  'core producer price index (ppi)':'Indice des prix à la production hors alimentation et énergie (Core PPI)',
  'personal consumption expenditures (pce) price index':'Indice des prix des dépenses de consommation (PCE)',
  'core pce price index':'Indice PCE sous-jacent',
  'retail sales':'Ventes au détail',
  'core retail sales':'Ventes au détail hors automobiles',
  'gross domestic product (gdp)':'Produit intérieur brut (PIB)',
  'ism manufacturing pmi':'Indice ISM manufacturier',
  'ism services pmi':'Indice ISM des services',
  'fomc economic projections':'Projections économiques de la Fed (FOMC)',
  'fomc press conference':'Conférence de presse de la Fed (FOMC)',
  'interest rate projections - 1st year':'Projections des taux directeurs — 1re année',
  'interest rate projections - 2nd year':'Projections des taux directeurs — 2e année',
  'interest rate projections - 3rd year':'Projections des taux directeurs — 3e année',
  'interest rate projections - current':'Projections des taux directeurs — année en cours',
  'interest rate projections - longer':'Projections des taux directeurs — à long terme',
  'fomc interest rate decision':'Décision de la Fed sur les taux directeurs',
  'federal funds rate':'Taux directeur de la Réserve fédérale (Fed)',
  'fed interest rate decision':'Décision de la Fed sur les taux directeurs',
  'fomc meeting minutes':'Compte rendu de la réunion du FOMC',
  'fed chair warsh speaks':'Discours de Kevin Warsh (Réserve fédérale américaine)',
  "fed's warsh speech":"Discours de Kevin Warsh (Réserve fédérale américaine)",
  'fed chair powell speaks':'Intervention de Jerome Powell (Réserve fédérale américaine)',
  "fed's powell speech":"Intervention de Jerome Powell (Réserve fédérale américaine)",
  "fed's hammack speech":"Intervention de Beth Hammack (Réserve fédérale américaine)",
  "fed's barkin speech":"Intervention de Thomas Barkin (Réserve fédérale américaine)",
  'hammack speech':'Intervention de Beth Hammack (Réserve fédérale américaine)',
  'barkin speech':'Intervention de Thomas Barkin (Réserve fédérale américaine)',
  'beige book':'Livre beige de la Réserve fédérale',
  'consumer confidence':'Confiance des consommateurs',
  'michigan consumer sentiment':'Indice de confiance des consommateurs du Michigan',
  'durable goods orders':'Commandes de biens durables',
  'housing starts':'Mises en chantier de logements',
  'building permits':'Permis de construire',
  'industrial production':'Production industrielle',
  'capacity utilization':'Taux d’utilisation des capacités industrielles',
  'trade balance':'Balance commerciale',
  'jolts job openings':'Offres d’emploi JOLTS',
  'adp employment change':'Variation de l’emploi privé ADP',
  'challenger job cuts':'Suppressions d’emplois annoncées par Challenger',
  'wholesale inventories':'Stocks des grossistes',
  'business inventories':'Stocks des entreprises'
 };
 if(exact[key])return exact[key];
 if(/lagarde.*speech|speech.*lagarde/.test(key))return 'Intervention de Christine Lagarde (BCE)';
 if(/bailey.*speech|speech.*bailey/.test(key))return 'Intervention d’Andrew Bailey (Banque d’Angleterre)';
 if(/ueda.*speech|speech.*ueda/.test(key))return 'Intervention de Kazuo Ueda (Banque du Japon)';
 if(/macklem.*speech|speech.*macklem/.test(key))return 'Intervention de Tiff Macklem (Banque du Canada)';
 if(/bullock.*speech|speech.*bullock/.test(key))return 'Intervention de Michele Bullock (Banque de réserve d’Australie)';
 if(/breman.*speech|speech.*breman/.test(key))return 'Intervention d’Anna Breman (Banque de réserve de Nouvelle-Zélande)';
 if(/schlegel.*speech|speech.*schlegel/.test(key))return 'Intervention de Martin Schlegel (Banque nationale suisse)';
 if(/warsh.*speech|speech.*warsh/.test(key))return 'Intervention de Kevin Warsh (Réserve fédérale américaine)';
 if(/powell.*speech|speech.*powell/.test(key))return 'Intervention de Jerome Powell (Réserve fédérale américaine)';
 if(/fomc.*(rate|decision)|(rate|decision).*fomc/.test(key))return 'Décision de la Fed sur les taux directeurs';
 if(/jobless claims/.test(key))return /continuing/.test(key)?'Inscriptions hebdomadaires au chômage (continuing claims)':'Nouvelles inscriptions hebdomadaires au chômage';
 if(/consumer price index/.test(key))return /core/.test(key)?'Inflation sous-jacente (Core CPI)':'Indice des prix à la consommation (CPI)';
 if(/producer price index/.test(key))return /core/.test(key)?'Indice des prix à la production sous-jacent (Core PPI)':'Indice des prix à la production (PPI)';
 if(/adp employment change/.test(key))return /4.?week|four.?week/.test(key)?'Variation moyenne sur 4 semaines de l’emploi privé ADP':'Variation de l’emploi privé ADP';
 if(/retail sales control group/.test(key))return 'Ventes au détail — groupe de contrôle';
 if(/retail sales/.test(key))return /ex.?auto|less.?auto|excluding.?auto/.test(key)?'Ventes au détail hors automobiles':'Ventes au détail';
 if(/musalem/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention d’Alberto Musalem (Réserve fédérale américaine)';
 if(/hammack/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Beth Hammack (Réserve fédérale américaine)';
 if(/barkin/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Thomas Barkin (Réserve fédérale américaine)';
 if(/williams/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de John Williams (Réserve fédérale américaine)';
 if(/waller/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Christopher Waller (Réserve fédérale américaine)';
 if(/jefferson/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Philip Jefferson (Réserve fédérale américaine)';
 if(/bowman/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Michelle Bowman (Réserve fédérale américaine)';
 if(/goolsbee/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention d’Austan Goolsbee (Réserve fédérale américaine)';
 if(/bostic/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Raphael Bostic (Réserve fédérale américaine)';
 if(/daly/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Mary Daly (Réserve fédérale américaine)';
 if(/kashkari/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Neel Kashkari (Réserve fédérale américaine)';
 if(/warsh/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Kevin Warsh (Réserve fédérale américaine)';
 if(/powell/.test(key)&&/(speech|speaks|talks)/.test(key))return 'Intervention de Jerome Powell (Réserve fédérale américaine)';
 if(/fed.?s? .*speech|speech.*fed|federal reserve.*speech/.test(key))return 'Intervention d’un membre de la Réserve fédérale';
 if(/employment cost index/.test(key))return 'Indice du coût de l’emploi';
 if(/private payrolls/.test(key))return 'Créations d’emplois dans le secteur privé';
 if(/initial claims/.test(key))return 'Nouvelles inscriptions au chômage';
 if(/continuing claims/.test(key))return 'Inscriptions continues au chômage';
 if(/average hourly earnings/.test(key))return /yoy|year/.test(key)?'Évolution annuelle du salaire horaire moyen':'Salaire horaire moyen';
 if(/manufacturing pmi/.test(key))return 'Indice PMI manufacturier';
 if(/services pmi/.test(key))return 'Indice PMI des services';
 if(/composite pmi/.test(key))return 'Indice PMI composite';
 if(/pending home sales/.test(key))return 'Ventes de logements en attente';
 if(/existing home sales/.test(key))return 'Ventes de logements anciens';
 if(/new home sales/.test(key))return 'Ventes de logements neufs';
 if(/consumer credit/.test(key))return 'Crédit à la consommation';
 if(/personal income/.test(key))return 'Revenus des ménages';
 if(/personal spending|personal consumption/.test(key))return 'Dépenses de consommation des ménages';
 if(/factory orders/.test(key))return 'Commandes à l’industrie';
 if(/durable goods/.test(key))return 'Commandes de biens durables';
 if(/import prices/.test(key))return 'Prix à l’importation';
 if(/export prices/.test(key))return 'Prix à l’exportation';
 if(/retail inventories/.test(key))return 'Stocks du commerce de détail';
 if(/crude oil inventories|eia crude/.test(key))return 'Stocks hebdomadaires de pétrole brut';
 if(/eia.*distillate.*stocks|distillate.*stocks.*change/.test(key))return 'Variation des stocks de distillats (EIA)';
 if(/eia.*gasoline.*stocks|gasoline.*stocks.*change/.test(key))return 'Variation des stocks d’essence (EIA)';
 if(/eia.*heating oil.*stocks|heating oil.*stocks.*change/.test(key))return 'Variation des stocks de fioul domestique (EIA)';
 if(/weekly.*oil.*inventor/.test(key))return 'Stocks hebdomadaires de pétrole brut';
 if(/fed.*balance sheet/.test(key))return 'Bilan de la Réserve fédérale';
 if(/treasury.*auction/.test(key))return 'Adjudication de bons du Trésor américain';
 if(/natural gas storage/.test(key))return 'Stocks hebdomadaires de gaz naturel';
 if(/business optimism/.test(key))return 'Optimisme des entreprises';
 if(/nfib/.test(key))return 'Indice NFIB de confiance des petites entreprises';
 if(/philly fed|philadelphia fed/.test(key))return 'Indice manufacturier de la Fed de Philadelphie';
 if(/empire state/.test(key))return 'Indice manufacturier Empire State';
 if(/richmond fed/.test(key))return 'Indice manufacturier de la Fed de Richmond';
 if(/chicago pmi/.test(key))return 'Indice PMI de Chicago';
 if(/consumer sentiment/.test(key))return 'Indice de confiance des consommateurs';
 if(/housing market index/.test(key))return 'Indice du marché immobilier';
 if(/building permits/.test(key))return 'Permis de construire';
 if(/housing starts/.test(key))return 'Mises en chantier de logements';
 if(/industrial production/.test(key))return 'Production industrielle';
 if(/capacity utilization/.test(key))return 'Taux d’utilisation des capacités industrielles';
 if(/trade balance/.test(key))return 'Balance commerciale';
 if(/current account/.test(key))return 'Balance des paiements courants';
 if(/wholesale inventories/.test(key))return 'Stocks des grossistes';
 if(/business inventories/.test(key))return 'Stocks des entreprises';
 if(/mortgage applications/.test(key))return 'Demandes hebdomadaires de prêts immobiliers';
 if(/weekly.*jobless/.test(key))return 'Inscriptions hebdomadaires au chômage';
 if(/speech|speaks|testimony/.test(key))return 'Discours ou audition d’un responsable de banque centrale';
 if(/fed|federal reserve/.test(key))return 'Annonce de la Réserve fédérale';
 if(!raw||/^(publication économique américaine|publication de la réserve fédérale américaine|publication économique)$/i.test(raw))return 'Indicateur économique non identifié';
 return raw;
}
function renderEconomicValues(e){
 const hasActual=e.actual!==null&&e.actual!==undefined&&String(e.actual).trim()!=='';
 const expectsValue=Boolean(String(e.forecast??'').trim()||String(e.previous??'').trim());
 const actual=hasActual
  ?'<span class="econ-value actual"><small>Réel</small><b>'+esc(e.actual)+'</b></span>'
  :expectsValue
   ?'<span class="econ-value actual"><small>Réel</small><b>En attente</b></span>'
   :'';
 return '<div class="econ-values">'+(e.forecast?'<span class="econ-value forecast"><small>Prévision</small><b>'+esc(e.forecast)+'</b></span>':'')+(e.previous?'<span class="econ-value previous"><small>Précédent</small><b>'+esc(e.previous)+'</b></span>':'')+actual+'</div>';
}
function renderEconomicRows(rows,emptyText,groupByDay=true){
 if(!rows.length)return `<div class="econ-empty-state"><span class="econ-empty-icon">◷</span><strong>Aucune annonce à afficher</strong><small>${emptyText}</small></div>`;
 const sorted=[...rows].sort((a,b)=>new Date(a.time)-new Date(b.time));
 if(!groupByDay)return sorted.map(e=>{
  const idx=economicEvents.indexOf(e);
  const values=renderEconomicValues(e);
  const status=e.status==='tentative'?'Horaire à confirmer':e.status==='moved'?'Horaire modifié':'';
  return `<button type="button" class="econ-event-button" data-econ-detail="${idx}" aria-label="Comprendre l’annonce ${esc(frenchEconomicTitle(e.title))}"><span class="econ-event"><span class="econ-event-time-wrap"><time class="econ-event-time">${parisTime(e.time)}</time><span class="econ-event-currency">${esc(e.currency||'—')}</span></span><span class="econ-event-content"><span class="econ-event-title">${esc(frenchEconomicTitle(e.title))}</span>${values}${status?`<span class="econ-event-status">${status}</span>`:''}</span><span class="econ-event-side"><span class="econ-impact ${esc(e.impact)}">${econImpactLabel(e.impact)}</span></span></span></button>`;
 }).join('');
 const today=parisDate(),tomorrowDate=new Date(today+'T12:00:00');tomorrowDate.setDate(tomorrowDate.getDate()+1);
 const tomorrow=parisDate(tomorrowDate);
 const groups=new Map();
 sorted.forEach(e=>{const key=parisDate(new Date(e.time));if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e)});
 return [...groups.entries()].map(([day,events])=>{
  const sample=events[0],label=parisDayLabel(sample.time);
  const marker=day===today?'ANNONCES DU JOUR':day===tomorrow?'DEMAIN':'AGENDA';
  const eventRows=events.map(e=>{
   const idx=economicEvents.indexOf(e);
   const values=renderEconomicValues(e);
   const status=e.status==='tentative'?'Horaire à confirmer':e.status==='moved'?'Horaire modifié':'';
   if(!groupByDay)return `<button type="button" class="econ-event-button" data-econ-detail="${idx}" aria-label="Comprendre l’annonce ${esc(frenchEconomicTitle(e.title))}"><span class="econ-event"><span class="econ-event-time-wrap"><time class="econ-event-time">${parisTime(e.time)}</time><span class="econ-event-currency">${esc(e.currency||'—')}</span></span><span class="econ-event-content"><span class="econ-event-title">${esc(frenchEconomicTitle(e.title))}</span>${values}${status?`<span class="econ-event-status">${status}</span>`:''}</span><span class="econ-event-side"><span class="econ-impact ${esc(e.impact)}">${econImpactLabel(e.impact)}</span></span></span></button>`;
   return `<button type="button" class="econ-event-button" data-econ-detail="${idx}" aria-label="Comprendre l’annonce ${esc(frenchEconomicTitle(e.title))}"><span class="econ-event"><span class="econ-event-time-wrap"><time class="econ-event-time">${parisTime(e.time)}</time><span class="econ-event-currency">${esc(e.currency||'—')}</span></span><span class="econ-event-content"><span class="econ-event-title">${esc(frenchEconomicTitle(e.title))}</span>${values}${status?`<span class="econ-event-status">${status}</span>`:''}</span><span class="econ-event-side"><span class="econ-impact ${esc(e.impact)}">${econImpactLabel(e.impact)}</span></span></span></button>`;
  }).join('');
  return `<section class="econ-day-group"><header class="econ-day-heading"><div class="econ-day-heading-main"><span class="econ-day-kicker">${marker}</span><strong>${esc(label)}</strong></div><span class="econ-day-count">${events.length} ${events.length>1?'annonces':'annonce'}</span></header><div class="econ-day-events">${eventRows}</div></section>`;
 }).join('');
}
function economicLearningContent(e){
 const raw=String(e.title||'').toLowerCase().replace(/[’‘]/g,"'").replace(/[^a-z0-9]+/g,' ').trim();
 const currency=e.currency||'cette devise';
 const is=(re)=>re.test(raw);
 const map={
  USD:'Dollar américain (DXY), EUR/USD, USD/JPY, rendements des bons du Trésor et surtout le GOLD (XAUUSD/MGC). Pour l’or, surveille particulièrement les rendements réels américains et le dollar.',
  EUR:'EUR/USD, obligations d’État européennes, Euro Stoxx 50 et DAX. L’or peut réagir indirectement via le dollar et les rendements.',
  GBP:'GBP/USD, gilts britanniques et FTSE 100. L’or peut réagir si la livre ou le dollar bougent fortement.',
  JPY:'USD/JPY, obligations japonaises et Nikkei. Les mouvements du yen peuvent modifier l’appétit pour le risque.',
  AUD:'AUD/USD, obligations australiennes et actifs liés aux matières premières et à la Chine.',
  NZD:'NZD/USD, obligations néo-zélandaises et devises liées au risque.',
  CAD:'USD/CAD, obligations canadiennes et pétrole (WTI/CL).',
  CHF:'USD/CHF, EUR/CHF et demande de valeurs refuges.',
  CNY:'USD/CNH, cuivre, matières premières industrielles et sentiment sur la croissance chinoise.'
 };
 let what='Cette publication apporte une information précise sur l’économie. Son interprétation dépend de la série mesurée : il faut comparer le chiffre publié à sa prévision et aux révisions des périodes précédentes.';
 let compare='Compare le réel à la prévision lorsqu’elle existe, puis regarde si la valeur précédente a été révisée. Le sens favorable dépend de l’indicateur : un chiffre plus élevé n’est pas toujours positif.';
 let goldType='other';
 let higher='Un chiffre supérieur aux attentes peut soutenir la devise et les rendements, ce qui peut peser sur l’or.';
 let lower='Un chiffre inférieur aux attentes peut affaiblir la devise et les rendements, ce qui peut soutenir l’or.';
 let relation=map[e.currency]||'La devise concernée, ses obligations et les actifs de son économie peuvent réagir. L’impact dépend des attentes déjà intégrées et du contexte global.';
 if(is(/interest rate projections|federal funds rate projections|rate projections/)){
  goldType='fed_projection';
  let horizon=is(/1st year|first year/)?'première année de projection':is(/2nd year|second year/)?'deuxième année de projection':is(/3rd year|third year/)?'troisième année de projection':is(/current/)?'année en cours':is(/longer/)?'horizon de long terme':'horizon indiqué';
  what='Cette ligne correspond à la projection du taux des fonds fédéraux publiée dans le Summary of Economic Projections (SEP) de la Fed. Elle représente la médiane des estimations individuelles des membres du FOMC pour '+horizon+'. Ce n’est ni une décision déjà prise ni une promesse : chaque participant estime le niveau de taux qu’il juge approprié au vu de l’inflation et de l’emploi.';
  compare='Compare cette projection à celle du SEP précédent et aux attentes du marché. Une médiane plus élevée signifie que les responsables envisagent en moyenne des taux plus hauts à cet horizon ; une médiane plus basse indique une trajectoire envisagée plus accommodante. Regarde aussi la dispersion des points : la médiane ne montre pas tout le désaccord entre membres.';
  higher='Projection de taux plus élevée que prévu ou relevée par rapport au SEP précédent : signal plus restrictif (hawkish), susceptible de soutenir le dollar et les rendements réels ; biais initial souvent défavorable à l’or.';
  lower='Projection de taux plus basse que prévu ou abaissée par rapport au SEP précédent : signal plus accommodant (dovish), susceptible de peser sur le dollar et les rendements réels ; biais initial souvent favorable à l’or.';
  relation='DXY, EUR/USD, USD/JPY, bons du Trésor américains et GOLD (XAUUSD/MGC). Le marché réévalue surtout la trajectoire future des taux, pas seulement le taux du jour.';
 }else if(is(/fomc economic projections|summary of economic projections|economic projections/)){
  goldType='fed_projection';
  what='La Fed publie les projections des participants du FOMC pour la croissance du PIB, le chômage, l’inflation PCE et le taux directeur approprié. Le document montre les médianes, les fourchettes et les points individuels (dot plot). Ce sont des estimations conditionnelles, pas des engagements de la Fed.';
  compare='Ne lis pas ce document comme un seul chiffre. Compare chaque médiane à la publication précédente : inflation PCE, chômage, croissance et trajectoire des taux. Une inflation projetée plus persistante ou des taux projetés plus élevés peuvent être perçus comme hawkish ; une trajectoire plus basse peut être dovish. Vérifie aussi la dispersion des points.';
  higher='Des projections d’inflation ou de taux plus élevées que prévu peuvent renforcer le scénario de politique monétaire restrictive, soutenir le dollar et les rendements réels et peser sur l’or.';
  lower='Des projections d’inflation ou de taux plus faibles que prévu peuvent réduire les anticipations de resserrement, affaiblir le dollar et les rendements réels et soutenir l’or.';
  relation='DXY, EUR/USD, USD/JPY, rendements américains et GOLD (XAUUSD/MGC). Les projections de taux et d’inflation sont particulièrement importantes pour la valorisation de l’or.';
 }else if(is(/fomc press conference|press conference.*fomc/)){
  goldType='fed_speech';
  what='Conférence de presse organisée après la décision du FOMC. Le président de la Réserve fédérale explique la décision, les perspectives économiques et les risques, puis répond aux journalistes. Les réponses peuvent préciser ou nuancer le communiqué et les projections.';
  compare='Il n’y a généralement pas de chiffre réel à comparer. Écoute le ton : la Fed insiste-t-elle davantage sur le risque d’inflation ou sur le ralentissement de l’emploi ? Les mots employés sur les prochaines réunions et le rythme d’éventuelles baisses/hausses de taux comptent.';
  higher='Un discours plus ferme que prévu (hawkish), qui insiste sur l’inflation et la nécessité de garder les taux élevés, peut soutenir le dollar et les rendements et peser sur l’or.';
  lower='Un discours plus souple que prévu (dovish), qui ouvre la porte à des baisses de taux, peut affaiblir le dollar et les rendements et soutenir l’or.';
  relation='DXY, rendements US à 2 ans et 10 ans, EUR/USD, USD/JPY et GOLD (XAUUSD/MGC). Les mouvements peuvent être brusques pendant les réponses aux questions.';
 }else if(is(/fomc|federal funds rate|interest rate decision|fed interest rate/)){
  goldType='fed_rate';
  what='La Fed annonce la fourchette cible du taux des fonds fédéraux, qui influence le coût du crédit à court terme aux États-Unis. Le communiqué donne aussi son diagnostic sur l’économie, l’inflation et l’emploi.';
  compare='Compare la décision à ce que le marché avait déjà anticipé, pas seulement au taux précédent. Une décision conforme peut provoquer peu de réaction ; le communiqué, les votes et les indications sur les prochaines réunions peuvent compter davantage.';
  higher='Décision ou communication plus restrictive que prévu : dollar et rendements peuvent monter, ce qui exerce souvent une pression baissière sur l’or.';
  lower='Décision ou communication plus accommodante que prévu : dollar et rendements peuvent baisser, ce qui peut soutenir l’or.';
  relation='DXY, obligations américaines (surtout 2 ans), EUR/USD, USD/JPY, indices US et GOLD (XAUUSD/MGC).';
 }else if(is(/interest rate decision|rate announcement|policy rate decision|monetary policy decision|cash rate decision/)){
  goldType='other';
  what='Cette publication annonce la décision de politique monétaire de la banque centrale concernée, notamment le taux directeur ou le taux cible. Elle peut aussi être accompagnée d’un communiqué expliquant l’évaluation de l’inflation, de l’activité et des risques.';
  compare='Compare le taux annoncé au consensus et à la décision précédente, puis lis le communiqué : les indications sur les prochaines réunions, le vote et les risques peuvent compter davantage que le mouvement immédiat. Une décision déjà anticipée peut provoquer peu de réaction.';
  higher='Un taux supérieur au consensus ou un message plus restrictif peut soutenir la devise et les rendements de ce pays. L’effet sur le GOLD n’est pas mécanique : il dépend surtout des conséquences sur le dollar et les rendements américains.';
  lower='Un taux inférieur au consensus ou un message plus accommodant peut peser sur la devise et les rendements de ce pays. L’effet sur le GOLD reste indirect et dépend du dollar, des rendements américains et du contexte global.';
  relation='La devise et les obligations du pays émetteur, ainsi que ses indices boursiers. Pour l’or, surveille surtout la réaction du dollar américain et des rendements réels US.';
 }else if(is(/core.*cpi|core consumer price/)){
  goldType='inflation';
  what='Le Core CPI mesure l’évolution des prix à la consommation aux États-Unis en excluant l’alimentation et l’énergie, plus volatiles. Il sert à suivre la tendance sous-jacente de l’inflation.';
  compare='Compare la variation mensuelle (MoM) à la prévision, puis regarde l’évolution annuelle (YoY) et les composantes des services et du logement. Une surprise mensuelle peut compter davantage qu’un chiffre annuel déjà connu.';
  higher='Core CPI supérieur aux attentes : inflation sous-jacente plus persistante, anticipations de taux potentiellement plus élevées ; dollar et rendements peuvent monter, ce qui pèse souvent sur l’or.';
  lower='Core CPI inférieur aux attentes : désinflation sous-jacente possible, anticipations de taux potentiellement plus basses ; dollar et rendements peuvent reculer, ce qui soutient souvent l’or.';
  relation='DXY, rendements US, EUR/USD, USD/JPY et GOLD (XAUUSD/MGC). Les composantes des services et du logement sont particulièrement suivies.';
 }else if(is(/cpi|consumer price index|inflation rate/)){
  goldType='inflation';
  what='Le CPI mesure l’évolution moyenne des prix payés par les consommateurs. Le chiffre global inclut l’alimentation et l’énergie ; il existe aussi une mesure sous-jacente qui les exclut.';
  compare='Vérifie si la donnée est mensuelle (MoM) ou annuelle (YoY), puis compare le réel à la prévision et regarde les révisions. Ne mélange pas le CPI global avec le Core CPI.';
  higher='Inflation globale plus forte que prévu : peut repousser les baisses de taux, soutenir le dollar et les rendements et peser sur l’or.';
  lower='Inflation globale plus faible que prévu : peut renforcer les anticipations de baisse de taux, affaiblir le dollar et les rendements et soutenir l’or.';
  relation='DXY, rendements américains, EUR/USD, USD/JPY et GOLD (XAUUSD/MGC).';
 }else if(is(/core.*pce|pce.*core/)){
  goldType='inflation';
  what='Le Core PCE mesure l’évolution des prix des dépenses de consommation personnelles hors alimentation et énergie. C’est une mesure d’inflation particulièrement suivie par la Fed dans son objectif de stabilité des prix.';
  compare='Compare le réel à la prévision en MoM et YoY. Observe aussi les dépenses et revenus personnels publiés avec le rapport : ils aident à comprendre si la demande entretient les pressions sur les prix.';
  higher='Core PCE plus élevé que prévu : pression inflationniste persistante possible, scénario de taux plus élevés plus longtemps ; dollar et rendements peuvent monter, défavorable à l’or.';
  lower='Core PCE plus faible que prévu : désinflation possible, scénario de taux moins restrictif ; dollar et rendements peuvent baisser, favorable à l’or.';
  relation='DXY, rendements US, EUR/USD et GOLD (XAUUSD/MGC). C’est une publication importante pour les anticipations de politique monétaire de la Fed.';
 }else if(is(/pce|personal consumption expenditures/)){
  goldType='inflation';
  what='L’indice PCE suit les prix des biens et services achetés par les ménages. Contrairement au CPI, sa pondération évolue avec les habitudes de consommation ; la Fed le suit de près.';
  compare='Distingue le PCE global du Core PCE (hors alimentation et énergie). Compare MoM et YoY au consensus et vérifie les révisions.';
  higher='PCE plus élevé que prévu : peut raviver les craintes d’inflation et soutenir les taux, le dollar et les rendements ; pression possible sur l’or.';
  lower='PCE plus faible que prévu : peut calmer les anticipations de taux ; soutien potentiel à l’or si dollar et rendements reculent.';
  relation='DXY, rendements US, EUR/USD et GOLD (XAUUSD/MGC).';
 }else if(is(/core.*ppi|core producer price/)){
  goldType='inflation';
  what='Le Core PPI désigne une mesure sous-jacente des prix reçus par les producteurs. Les composantes exclues dépendent de la série publiée : vérifie l’intitulé exact (par exemple hors alimentation, énergie et/ou services commerciaux) avant de comparer les chiffres.';
  compare='Compare le réel au consensus sur la même série et la même unité (MoM ou YoY). Vérifie précisément la définition de la série sous-jacente et ses composantes : le PPI ne se transmet pas mécaniquement au CPI.';
  higher='Core PPI supérieur aux attentes : pressions de coûts plus fortes, risque d’inflation persistante et de taux plus élevés ; biais souvent défavorable à l’or.';
  lower='Core PPI inférieur aux attentes : pressions de coûts plus faibles ; peut détendre les anticipations de taux et soutenir l’or.';
  relation='DXY, rendements US, anticipations d’inflation et GOLD (XAUUSD/MGC).';
 }else if(is(/ppi|producer price index/)){
  goldType='inflation';
  what='Le PPI mesure l’évolution des prix reçus par les producteurs pour leurs biens et services. Il donne une indication des pressions de prix en amont de la consommation.';
  compare='Regarde le chiffre global et le Core PPI, les variations mensuelles et annuelles, ainsi que les révisions. Le PPI ne se répercute pas automatiquement sur le CPI.';
  higher='PPI plus élevé que prévu : peut signaler des coûts en hausse et renforcer les anticipations de taux ; pression possible sur l’or.';
  lower='PPI plus faible que prévu : peut signaler des pressions de coûts moins fortes ; soutien potentiel à l’or si les rendements baissent.';
  relation='DXY, rendements US et GOLD (XAUUSD/MGC), avec un effet souvent moins direct que le CPI ou le PCE.';
 }else if(is(/non.?farm|payrolls|employment change|employment situation/)){
  goldType='jobs';
  what='Le rapport sur l’emploi (NFP) mesure notamment la variation des emplois salariés non agricoles, le taux de chômage et les salaires horaires. Il donne une photographie majeure du marché du travail américain.';
  compare='Ne regarde pas seulement le NFP : compare les créations d’emplois au consensus, vérifie les révisions des deux mois précédents, le taux de chômage et les salaires horaires. Ces composantes peuvent envoyer des signaux différents.';
  higher='Créations d’emplois et salaires plus forts que prévu, avec chômage stable ou en baisse : peut soutenir le dollar et les rendements et peser sur l’or.';
  lower='Emploi plus faible que prévu ou révisions négatives : peut réduire les anticipations de taux, affaiblir le dollar et les rendements et soutenir l’or. Vérifie toutefois le taux de chômage et les salaires.';
  relation='DXY, rendements US à 2 ans, EUR/USD, USD/JPY, indices US et GOLD (XAUUSD/MGC).';
 }else if(is(/unemployment rate/)){
  goldType='unemployment';
  what='Le taux de chômage représente la part de la population active sans emploi, disponible et en recherche d’emploi. Il complète les créations d’emplois du rapport NFP.';
  compare='Un taux plus élevé n’est pas automatiquement négatif pour tous les actifs : compare-le au consensus et vérifie le taux de participation ainsi que les créations d’emplois.';
  higher='Chômage plus élevé que prévu : signe possible de refroidissement du marché du travail ; le dollar et les rendements peuvent baisser, ce qui peut soutenir l’or.';
  lower='Chômage plus faible que prévu : marché du travail potentiellement plus solide ; dollar et rendements peuvent monter, ce qui peut peser sur l’or.';
  relation='DXY, rendements US, EUR/USD, USD/JPY et GOLD (XAUUSD/MGC), en complément du NFP.';
 }else if(is(/initial.*claims|initial jobless claims/)){
  goldType='claims';
  what='Les initial jobless claims comptent les nouvelles demandes d’allocation chômage déposées pendant la semaine. C’est un indicateur fréquent et rapide des licenciements.';
  compare='Le chiffre est hebdomadaire et volatil : compare au consensus, regarde la moyenne sur quatre semaines et distingue les nouvelles demandes des demandes continues.';
  higher='Plus de demandes initiales que prévu : hausse possible des licenciements, marché du travail qui se fragilise ; dollar et rendements peuvent baisser, favorable à l’or.';
  lower='Moins de demandes que prévu : marché du travail plus résistant ; dollar et rendements peuvent monter, défavorable à l’or.';
  relation='DXY, rendements US et GOLD (XAUUSD/MGC). L’effet est généralement moins puissant que le rapport NFP.';
 }else if(is(/continuing.*claims|continuing jobless claims/)){
  goldType='claims';
  what='Les continuing claims comptent les personnes qui continuent de percevoir une allocation chômage après leur demande initiale. La série renseigne sur la difficulté à retrouver un emploi.';
  compare='Compare au consensus et observe la tendance sur plusieurs semaines. Une hausse peut indiquer que les demandeurs restent plus longtemps au chômage.';
  higher='Demandes continues supérieures aux attentes : possible difficulté accrue à retrouver un emploi, ce qui peut détendre les anticipations de taux et soutenir l’or.';
  lower='Demandes continues inférieures aux attentes : réemploi potentiellement plus rapide, pouvant soutenir le dollar et les rendements et peser sur l’or.';
  relation='DXY, rendements US et GOLD (XAUUSD/MGC), avec une lecture à confirmer par les autres données d’emploi.';
 }else if(is(/average hourly earnings|hourly earnings|wage/)){
  goldType='jobs';
  what='Les salaires horaires moyens mesurent l’évolution de la rémunération horaire des salariés. Ils aident à évaluer le pouvoir d’achat et les pressions salariales susceptibles d’alimenter l’inflation des services.';
  compare='Regarde surtout la variation mensuelle et annuelle, puis compare au consensus. Un salaire plus élevé soutient les revenus mais peut aussi signaler des pressions de coûts.';
  higher='Salaires plus élevés que prévu : risque de pressions inflationnistes persistantes, pouvant soutenir le dollar et les rendements et peser sur l’or.';
  lower='Salaires moins élevés que prévu : pressions salariales potentiellement plus faibles, pouvant détendre les anticipations de taux et soutenir l’or.';
  relation='DXY, rendements US et GOLD (XAUUSD/MGC). À interpréter avec le NFP et le taux de chômage.';
 }else if(is(/gdp|gross domestic product/)){
  goldType='growth';
  what='Le PIB mesure la valeur de la production de biens et services d’une économie. La publication américaine peut être une estimation avancée, révisée ensuite lors des estimations suivantes.';
  compare='Vérifie s’il s’agit de l’estimation avancée, préliminaire ou finale. Compare au consensus et regarde la consommation, l’investissement et l’indice des prix associé ; les révisions comptent.';
  higher='Croissance plus forte que prévu : peut soutenir le dollar et les rendements si elle repousse les baisses de taux ; pression possible sur l’or.';
  lower='Croissance plus faible que prévu : peut faire baisser les rendements et soutenir l’or, mais une forte inquiétude sur la croissance peut aussi provoquer des mouvements de refuge complexes.';
  relation='DXY, rendements US, indices actions et GOLD (XAUUSD/MGC).';
 }else if(is(/ism.*manufacturing|manufacturing pmi/)){
  goldType='growth';
  what='L’ISM manufacturier est une enquête auprès des responsables d’achats du secteur industriel américain. L’indice composite résume l’évolution de l’activité ; au-dessus de 50, l’activité progresse, sous 50 elle se contracte.';
  compare='Compare l’indice global au consensus et regarde les sous-indices nouvelles commandes, production, emploi et prix payés. Le sous-indice des prix peut compter pour les anticipations d’inflation.';
  higher='ISM et nouvelles commandes plus forts que prévu : activité plus robuste, dollar et rendements potentiellement soutenus ; pression possible sur l’or.';
  lower='ISM plus faible que prévu : ralentissement industriel possible, rendements potentiellement plus bas ; soutien possible à l’or, sauf si les prix payés surprennent à la hausse.';
  relation='DXY, rendements US, indices actions et GOLD (XAUUSD/MGC).';
 }else if(is(/ism.*services|services pmi/)){
  goldType='growth';
  what='L’ISM des services interroge les entreprises du vaste secteur des services américain. Il suit notamment l’activité, les nouvelles commandes, l’emploi et les prix payés.';
  compare='Au-dessus de 50, le secteur signale généralement une expansion ; sous 50, une contraction. Vérifie surtout l’activité, les nouvelles commandes et les prix payés.';
  higher='Services plus solides que prévu, surtout avec prix payés élevés : peut soutenir dollar et rendements et peser sur l’or.';
  lower='Services plus faibles que prévu : peut détendre les anticipations de taux et soutenir l’or, à confirmer avec la composante prix.';
  relation='DXY, rendements US et GOLD (XAUUSD/MGC). Les services représentent une grande part de l’économie américaine.';
 }else if(is(/pmi|purchasing managers/)){
  goldType='growth';
  what='Le PMI est une enquête auprès des directeurs d’achats. Il mesure si l’activité, les commandes, l’emploi et les délais de livraison progressent ou reculent ; 50 sépare généralement expansion et contraction.';
  compare='Compare l’indice au consensus et à 50. Vérifie s’il s’agit du secteur manufacturier, des services ou du composite, ainsi que les sous-indices de prix et d’emploi.';
  higher='PMI plus fort que prévu : activité potentiellement plus dynamique, pouvant soutenir la devise et les rendements et peser sur l’or.';
  lower='PMI plus faible que prévu : activité potentiellement plus faible, pouvant faire reculer les rendements et soutenir l’or.';
  relation='Devise concernée, obligations locales, indices actions et GOLD si le dollar ou les rendements US sont affectés.';
 }else if(is(/retail sales/)){
  goldType='growth';
  what='Les ventes au détail mesurent les ventes des détaillants et donnent une indication de la consommation des ménages. Le rapport américain est publié en valeur nominale : il ne corrige pas directement l’effet des variations de prix.';
  compare='Compare la variation mensuelle au consensus et regarde les ventes hors automobiles ainsi que le groupe de contrôle utilisé pour estimer la consommation dans le PIB. Les révisions sont importantes.';
  higher='Ventes plus fortes que prévu : consommation résistante, croissance et rendements potentiellement plus élevés ; dollar soutenu et pression possible sur l’or.';
  lower='Ventes plus faibles que prévu : consommation qui ralentit, rendements potentiellement plus bas ; soutien possible à l’or.';
  relation='DXY, rendements US, indices de consommation et GOLD (XAUUSD/MGC).';
 }else if(is(/consumer confidence|consumer sentiment|michigan/)){
  goldType='growth';
  what='Cette enquête mesure le moral des ménages, leurs attentes économiques et parfois leurs anticipations d’inflation. Elle donne un indice de leur propension à consommer, mais ce n’est pas une mesure directe des dépenses réelles.';
  compare='Compare l’indice au consensus et distingue la situation actuelle des anticipations. Pour l’enquête du Michigan, surveille aussi les anticipations d’inflation à un et cinq ans.';
  higher='Confiance et anticipations plus fortes : peut signaler une consommation plus solide et soutenir dollar et rendements ; effet potentiellement négatif pour l’or.';
  lower='Confiance plus faible : peut annoncer une demande moins dynamique et faire baisser les rendements ; soutien possible à l’or.';
  relation='DXY, rendements US, indices actions et GOLD (XAUUSD/MGC).';
 }else if(is(/jolts|job openings/)){
  goldType='jobs';
  what='Le rapport JOLTS mesure notamment les postes vacants, les embauches, les départs volontaires et les licenciements aux États-Unis. Il renseigne sur la tension entre offre et demande de travail.';
  compare='Regarde les postes vacants, les démissions et les licenciements ensemble. Une baisse des offres peut signaler un rééquilibrage du marché du travail, mais les révisions et la tendance comptent.';
  higher='Postes vacants et démissions plus élevés que prévu : marché du travail plus tendu, salaires et taux potentiellement sous pression ; biais possible contre l’or.';
  lower='Postes vacants en baisse : marché du travail qui se détend, pouvant réduire les anticipations de taux et soutenir l’or.';
  relation='DXY, rendements US et GOLD (XAUUSD/MGC), en complément des NFP et des inscriptions au chômage.';
 }else if(is(/durable goods/)){
  goldType='growth';
  what='Les commandes de biens durables suivent les nouvelles commandes de produits conçus pour durer au moins trois ans, comme les machines, véhicules et équipements. Elles donnent un signal sur l’investissement et la demande industrielle.';
  compare='Regarde le chiffre global et les commandes hors transport, car les avions et véhicules peuvent rendre la série très volatile. Compare aussi les révisions.';
  higher='Commandes sous-jacentes plus fortes : activité et investissement potentiellement solides, pouvant soutenir dollar et rendements et peser sur l’or.';
  lower='Commandes sous-jacentes plus faibles : ralentissement possible de l’investissement, pouvant détendre les rendements et soutenir l’or.';
  relation='DXY, rendements US, actions industrielles et GOLD (XAUUSD/MGC).';
 }else if(is(/housing starts|building permits/)){
  goldType='growth';
  what='Les mises en chantier comptent les nouveaux logements dont la construction a commencé ; les permis de construire mesurent les autorisations délivrées. Ces données évaluent l’activité immobilière et sa sensibilité aux taux.';
  compare='Distingue les mises en chantier des permis, puis regarde les maisons individuelles et collectives ainsi que les révisions. Les permis donnent souvent un signal en amont.';
  higher='Activité immobilière plus forte : croissance potentiellement plus solide et rendements susceptibles de monter ; pression possible sur l’or.';
  lower='Activité immobilière plus faible : effet possible de taux élevés sur le secteur, pouvant faire baisser les rendements et soutenir l’or.';
  relation='DXY, rendements US, constructeurs immobiliers et GOLD (XAUUSD/MGC).';
 }else if(is(/trade balance|current account/)){
  goldType='other';
  what='La balance commerciale compare les exportations et les importations de biens (et selon la série, de services). Le solde peut influencer la demande de devises et renseigne sur les échanges extérieurs.';
  compare='Vérifie si le déficit se creuse ou se réduit par rapport au consensus et à la période précédente. Regarde séparément exportations et importations : le solde seul ne dit pas si la demande intérieure est forte ou faible.';
  relation='La devise du pays, les secteurs exportateurs et les actifs liés au commerce international. L’effet sur l’or est généralement indirect.';
 }else if(is(/speech|speaks|testimony|press conference/)){
  goldType=/fed|federal reserve|fomc|warsh|powell/.test(raw)?'fed_speech':'other';
  what='Il s’agit d’une intervention ou d’une audition d’un responsable public ou d’une banque centrale. Le contenu exact dépend de l’intervenant : discours préparé, réponses aux questions ou témoignage devant des élus.';
  compare='Il n’y a généralement pas de chiffre réel à comparer. Identifie l’intervenant, son rôle et le sujet du discours ; repère les indications nouvelles sur les taux, l’inflation, la croissance ou les risques.';
  higher='Un ton plus restrictif que prévu peut soutenir la devise et les rendements, ce qui peut peser sur l’or.';
  lower='Un ton plus accommodant que prévu peut affaiblir la devise et les rendements, ce qui peut soutenir l’or.';
  relation='Devise concernée, obligations souveraines et actifs directement liés aux propos. L’or réagit surtout si le discours modifie les anticipations de taux US.';
 }
 const genericWhat='Cette publication apporte une information précise sur l’économie. Son interprétation dépend de la série mesurée : il faut comparer le chiffre publié à sa prévision et aux révisions des périodes précédentes.';
 const unsupportedExplanation=what===genericWhat;
 if(unsupportedExplanation){
  what='L’intitulé reçu ne correspond pas à une fiche pédagogique validée dans TradeDesk. Pour éviter de t’induire en erreur, l’application ne va pas deviner ce que mesure cette publication.';
  compare='Vérifie le nom complet, l’organisme émetteur, la période mesurée et l’unité sur la source officielle. Tant que ces éléments ne sont pas identifiés, ne tire aucune conclusion à partir du réel, du précédent ou de la prévision.';
 }
 const actual=e.actual,forecast=e.forecast,previous=e.previous;
 let goldSummary='En attente du réel ou de la prévision : aucun biais directionnel fiable ne peut encore être déduit.';
 const number=value=>{if(value===null||value===undefined||String(value).trim()==='')return null;const m=String(value).replace(/,/g,'').match(/[-+]?\d+(?:\.\d+)?/);return m?Number(m[0]):null};
 const actualN=number(actual),forecastN=number(forecast);
 if((goldType==='fed_projection'||goldType==='fed_rate')&&actualN!==null&&forecastN!==null){
  goldSummary=actualN>forecastN?'Valeur supérieure à la prévision : lecture potentiellement plus hawkish, à confirmer par le communiqué et les projections complètes.':actualN<forecastN?'Valeur inférieure à la prévision : lecture potentiellement plus dovish, à confirmer par le communiqué et les projections complètes.':'Valeur conforme à la prévision : la réaction dépendra surtout des détails et du ton.';
 }else if(actualN!==null&&forecastN!==null&&goldType!=='other'){
  goldSummary=actualN===forecastN?'Réel conforme à la prévision : pas de surprise chiffrée nette. La réaction dépendra des détails, révisions et du positionnement.':(actualN>forecastN?higher:lower);
 }else if(goldType==='fed_speech'){
  goldSummary='Pas de chiffre directionnel : il faut analyser les propos exacts et les nouvelles indications de politique monétaire.';
 }
 if(goldType==='other'){
  goldSummary=unsupportedExplanation?'Aucune lecture directionnelle du GOLD : l’indicateur n’est pas encore identifié et sa fiche n’est pas validée.':'Aucun biais directionnel fiable sur le GOLD ne peut être déduit de cette publication seule.';
  higher='Pas de scénario automatique. Une surprise à la hausse sur cet indicateur ne permet pas, à elle seule, de prévoir le sens du GOLD.';
  lower='Pas de scénario automatique. Une surprise à la baisse sur cet indicateur ne permet pas, à elle seule, de prévoir le sens du GOLD.';
 }
 const goldSupported=goldType!=='other'&&goldType!=='fed_speech';
 return {what,compare,relation:map[e.currency]||relation,gold:{summary:goldSummary,higher,lower,supported:goldSupported,known:actualN!==null&&forecastN!==null&&goldSupported}};
}
function openEconomicExplanation(index){
 const e=economicEvents[Number(index)];if(!e)return;
 const x=economicLearningContent(e),title=frenchEconomicTitle(e.title);
 const firstSentence=(text)=>{
  const raw=String(text||'').replace(/\\s+/g,' ').trim();
  if(!raw)return '';
  const match=raw.match(/^.*?[.!?](?=\\s|$)/);
  return match?match[0]:raw;
 };
 const value=(v)=>v?esc(v):'—';
 const status=e.actual?'Publié':'En attente';
 const values=(e.forecast||e.previous||e.actual)
  ?'<div class="econ-learn-values">'+
    (e.forecast?'<div class="econ-value forecast"><small>Prévision</small><b>'+value(e.forecast)+'</b></div>':'')+
    (e.previous?'<div class="econ-value previous"><small>Précédent</small><b>'+value(e.previous)+'</b></div>':'')+
    '<div class="econ-value actual"><small>Réel</small><b>'+value(e.actual||'En attente')+'</b></div></div>'
  :'<p class="econ-learn-muted">Aucun chiffre disponible pour le moment.</p>';
 const gold=x.gold.supported
  ?'<div class="econ-learn-gold"><p><strong>Au-dessus :</strong> '+esc(firstSentence(x.gold.higher))+'</p><p><strong>En dessous :</strong> '+esc(firstSentence(x.gold.lower))+'</p></div>'
  :'<p class="econ-learn-muted">'+esc(firstSentence(x.gold.summary))+'</p>';
 showModal('Comprendre cette annonce',
  '<div class="econ-learn econ-learn-compact">'+
   '<div class="econ-learn-top"><span class="econ-pill">'+esc(e.currency||'—')+'</span><span class="econ-impact '+esc(e.impact)+'">'+econImpactLabel(e.impact)+'</span><span class="econ-learn-date">'+esc(parisDayLabel(e.time))+' · '+parisTime(e.time)+' · '+status+'</span></div>'+
   '<h3>'+esc(title)+'</h3>'+
   '<section><h4>En bref</h4><p>'+esc(firstSentence(x.what))+'</p></section>'+
   '<section><h4>Les chiffres</h4>'+values+'</section>'+
   '<section><h4>Impact possible sur le Gold</h4>'+gold+'</section>'+
  '</div>','econ-detail');
 $('modalBg').querySelector('.form-actions').style.display='none';
}
document.addEventListener('click',ev=>{const trigger=ev.target.closest('[data-econ-detail]');if(trigger){ev.preventDefault();openEconomicExplanation(trigger.dataset.econDetail)}});
// Source secondaire gratuite : complète uniquement les valeurs réelles manquantes.
// Le calendrier principal et son affichage restent inchangés.
let biquoteLoading=null;
let biquoteLastLoaded=0;
function economicEventKey(title){
 const value=String(title||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[^a-z0-9]+/g,' ').trim();
 if(!value)return '';
 if(/core.*(cpi|consumer price)|core inflation/.test(value))return 'core_cpi';
 if(/(cpi|consumer price index|inflation rate)/.test(value))return 'cpi';
 if(/core.*(ppi|producer price)/.test(value))return 'core_ppi';
 if(/(ppi|producer price index)/.test(value))return 'ppi';
 if(/initial.*(jobless|unemployment)|initial claims/.test(value))return 'initial_jobless_claims';
 if(/continuing.*(jobless|unemployment)|continuing claims/.test(value))return 'continuing_jobless_claims';
 if(/non.?farm|payrolls|employment change/.test(value))return 'employment_change';
 if(/unemployment rate/.test(value))return 'unemployment_rate';
 if(/average hourly earnings|hourly earnings/.test(value))return 'hourly_earnings';
 if(/employment cost index/.test(value))return 'employment_cost_index';
 if(/fomc.*press conference|conference de presse.*fed|fed press conference/.test(value))return 'fomc_press_conference';
 if(/fomc.*(rate decision|statement)|fed.*(rate decision|decision.*taux)|decision.*fed.*taux|federal funds rate|interest rate decision/.test(value))return 'fed_rate_decision';
 if(/projections? economiques?.*fed|fed.*economic projections|summary of economic projections|fomc projections/.test(value))return 'fomc_projections';
 if(/annonce.*reserve federale|communique.*fed|fed statement|fomc statement/.test(value))return 'fomc_statement';
 if(/personal consumption|\bpce\b/.test(value))return 'pce';
 if(/gross domestic product|\bgdp\b/.test(value))return 'gdp';
 if(/retail sales/.test(value))return 'retail_sales';
 if(/jolts|job openings/.test(value))return 'jolts';
 if(/durable goods/.test(value))return 'durable_goods';
 if(/ism.*manufacturing|manufacturing pmi/.test(value))return 'ism_manufacturing';
 if(/ism.*services|services pmi/.test(value))return 'ism_services';
 if(/industrial production/.test(value))return 'industrial_production';
 if(/housing starts/.test(value))return 'housing_starts';
 if(/trade balance/.test(value))return 'trade_balance';
 if(/consumer confidence/.test(value))return 'consumer_confidence';
 if(/business inventories/.test(value))return 'business_inventories';
 if(/eia.*distillate.*stocks|distillate.*stocks/.test(value))return 'eia_distillate_stocks';
 if(/eia.*gasoline.*stocks|gasoline.*stocks/.test(value))return 'eia_gasoline_stocks';
 if(/eia.*heating oil.*stocks|heating oil.*stocks/.test(value))return 'eia_heating_oil_stocks';
 if(/eia.*crude.*stocks|crude oil inventories|crude oil stocks/.test(value))return 'eia_crude_oil_stocks';
 if(/natural gas storage|natural gas inventories/.test(value))return 'eia_natural_gas_storage';
 return '';
}
function economicComparableValue(value){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 const raw=String(value).replace(/,/g,'').trim();
 const m=raw.match(/[-+]?\d+(?:\.\d+)?/);
 return m?Number(m[0]):null;
}
function economicValuesMatch(a,b){
 const x=economicComparableValue(a),y=economicComparableValue(b);
 return x!==null&&y!==null&&Math.abs(x-y)<=Math.max(0.0001,Math.abs(x)*0.00001);
}
function formatBiquoteActual(item){
 if(!item||item.actual===null||item.actual===undefined||String(item.actual).trim()==='')return '';
 const raw=String(item.actual).trim();
 if(/[A-Za-z%$€£]/.test(raw))return raw;
 const value=Number(raw);
 if(!Number.isFinite(value))return '';
 const requestedDigits=Number(item.digits);
 const digits=Number.isInteger(requestedDigits)&&requestedDigits>=0&&requestedDigits<=6
  ?requestedDigits
  :Math.min(3,(String(raw).split('.')[1]||'').length);
 const formatted=new Intl.NumberFormat('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}).format(value);
 const multiplier=String(item.multiplier||'').toLowerCase();
 const suffix=({thousands:'K',thousand:'K',millions:'M',million:'M',billions:'B',billion:'B',trillions:'T',trillion:'T'})[multiplier]||'';
 const unit=String(item.unit||'').toLowerCase();
 if(unit==='percent'||unit==='percentage')return formatted+'%';
 if(suffix)return formatted+suffix;
 if(unit==='job'||unit==='jobs')return formatted+' jobs';
 if(unit==='barrel'||unit==='barrels')return formatted+' barrels';
 return formatted;
}
async function refreshBiquoteActuals(){
 if(!economicEvents.length)return false;
 if(biquoteLoading)return biquoteLoading;
 const now=Date.now();
 const nearRelease=economicEvents.some(e=>{
  if(e.actual&&String(e.actual).trim())return false;
  const t=Date.parse(e.time);
  return Number.isFinite(t)&&t>=now-3*60*60*1000&&t<=now+60*60*1000;
 });
 const minInterval=nearRelease?30*1000:5*60*1000;
 if(now-biquoteLastLoaded<minInterval)return;
 biquoteLoading=(async()=>{
  try{
   const from=new Date(Date.now()-6*60*60*1000).toISOString();
   const to=new Date(Date.now()+36*60*60*1000).toISOString();
   const url='https://biquote.io/api/calendar?'+new URLSearchParams({from,to,countries:'US,EU,GB,JP,AU,NZ,CA,CH,CN',importance:'low',limit:'500'});
   const response=await fetch(url,{headers:{'Accept':'application/json'},cache:'no-store'});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const feed=await response.json();
   if(!Array.isArray(feed))throw new Error('Format biquote inattendu');
   let changed=false;
   const claimed=new Set();
   const itemId=item=>String(item.id||item.eventId||((item.name||'')+'|'+(item.time||'')));
   const genericEvent=event=>!economicEventKey(event.title);
   const matchCandidate=(event,item)=>{
    const eventTime=Date.parse(event.time),itemTime=Date.parse(item.time);
    return Number.isFinite(eventTime)&&Number.isFinite(itemTime)&&Math.abs(itemTime-eventTime)<=15*60*1000&&String(item.currency||'').toUpperCase()===String(event.currency||'').toUpperCase()&&(!item.timeMode||item.timeMode==='exact');
   };
   for(const event of economicEvents){
    const eventTime=Date.parse(event.time);
    if(!Number.isFinite(eventTime))continue;
    const key=economicEventKey(event.title);
    const generic=!key;
    const previousKnown=event.previous!==null&&event.previous!==undefined&&String(event.previous).trim()!=='';
    const forecastKnown=event.forecast!==null&&event.forecast!==undefined&&String(event.forecast).trim()!=='';
    const candidates=feed.filter(item=>{
     if(!item||!matchCandidate(event,item)||claimed.has(itemId(item)))return false;
     if(!generic)return economicEventKey(item.name)===key;
     if(!previousKnown&&!forecastKnown)return false;
     const previousMatch=previousKnown&&economicValuesMatch(event.previous,item.previous);
     const forecastMatch=forecastKnown&&economicValuesMatch(event.forecast,item.forecast);
     if(previousKnown&&forecastKnown)return previousMatch&&forecastMatch;
     if(previousKnown)return previousMatch;
     return forecastMatch;
    });
    if(candidates.length!==1)continue;
    const item=candidates[0],actual=formatBiquoteActual(item);
    claimed.add(itemId(item));
    if(generic&&item.name){event.title=item.name;changed=true}
    if(actual&&(event.actual===null||event.actual===undefined||String(event.actual).trim()==='')){event.actual=actual;changed=true}
   }
   // Dernier recours prudent : s'il ne reste qu'une annonce générique et une seule
   // annonce source à cette heure/devise, leur identité est non ambiguë.
   const genericRemaining=economicEvents.filter(event=>genericEvent(event));
   for(const event of genericRemaining){
    const pool=feed.filter(item=>item&&item.name&&matchCandidate(event,item)&&!claimed.has(itemId(item)));
    const sameSlotEvents=genericRemaining.filter(other=>String(other.currency||'').toUpperCase()===String(event.currency||'').toUpperCase()&&Math.abs(Date.parse(other.time)-Date.parse(event.time))<=15*60*1000);
    if(pool.length!==1||sameSlotEvents.length!==1)continue;
    const item=pool[0];
    claimed.add(itemId(item));
    event.title=item.name;
    const actual=formatBiquoteActual(item);
    if(actual)event.actual=actual;
    changed=true;
   }
   biquoteLastLoaded=Date.now();
   if(changed){
    try{localStorage.setItem(ECON_CACHE_KEY,JSON.stringify({savedAt:economicLastLoaded,events:economicEvents}))}catch(cacheError){console.warn('Cache annonces enrichies non enregistré',cacheError)}
    renderEconomicHome();
    if($('page-econ')&&$('page-econ').classList.contains('active'))renderEconomicFullList();
   }
   return changed;
  }catch(err){
   console.warn('Source secondaire du calendrier indisponible :',err);
   biquoteLastLoaded=Date.now();
   return false;
  }finally{biquoteLoading=null}
 })();
 return biquoteLoading;
}
async function loadBiquoteCalendarFallback(){
 const from=new Date(Date.now()-6*60*60*1000).toISOString();
 const to=new Date(Date.now()+30*24*60*60*1000).toISOString();
 const url='https://biquote.io/api/calendar?'+new URLSearchParams({
  from,to,countries:'US,EU,GB,JP,AU,NZ,CA,CH,CN',importance:'low',limit:'500'
 });
 const response=await fetch(url,{headers:{'Accept':'application/json'},cache:'no-store'});
 if(!response.ok)throw new Error('Biquote HTTP '+response.status);
 const feed=await response.json();
 if(!Array.isArray(feed))throw new Error('Format Biquote inattendu');
 const normalized=feed.filter(item=>item&&item.time&&item.name).map(item=>({
  id:String(item.id||item.eventId||'biquote-'+item.time+'-'+item.name),
  time:item.time,
  currency:String(item.currency||item.countryCode||'').toUpperCase(),
  impact:String(item.importance||'low').toLowerCase(),
  title:String(item.name),
  forecast:item.forecast??'',
  previous:item.previous??'',
  actual:item.actual??'',
  status:item.actual===null||item.actual===undefined?'scheduled':'released',
  source:'biquote'
 })).filter(event=>Number.isFinite(Date.parse(event.time))&&event.currency&&['high','medium','low','holiday'].includes(event.impact))
  .sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
 if(!normalized.length)throw new Error('Biquote n’a retourné aucune annonce exploitable');
 economicEvents=normalized;
 economicLastLoaded=Date.now();
 try{localStorage.setItem(ECON_CACHE_KEY,JSON.stringify({savedAt:economicLastLoaded,events:economicEvents}))}
 catch(cacheError){console.warn('Cache de secours non enregistré',cacheError)}
 renderEconomicHome();
 if($('page-econ')&&$('page-econ').classList.contains('active'))renderEconomicFullList();
 console.warn('Calendrier principal indisponible : affichage de la source de secours Biquote.');
 return economicEvents;
}
async function loadEconomicCalendar(force=false){
 if(economicLoading)return economicLoading;
 const cacheAge=economicLastLoaded?Date.now()-economicLastLoaded:Infinity;
 if(economicEvents.length)renderEconomicHome();
 refreshBiquoteActuals();
 if(!force&&economicEvents.length&&cacheAge<15*60*1000){
  if($('page-econ').classList.contains('active'))renderEconomicFullList();
  return Promise.resolve(economicEvents);
 }
 economicLoading=(async()=>{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),9000);
  try{
   const response=await fetch(ECON_API+'?impact=all&days=30',{headers:{'Accept':'application/json'},cache:'no-store',signal:controller.signal});
   if(!response.ok)throw new Error('HTTP '+response.status);
   const data=await response.json();
   if(!Array.isArray(data.events))throw new Error('Format de réponse inattendu');
   economicEvents=data.events.filter(e=>e.time&&e.title).sort((a,b)=>new Date(a.time)-new Date(b.time));
   economicLastLoaded=Date.now();
   try{localStorage.setItem(ECON_CACHE_KEY,JSON.stringify({savedAt:economicLastLoaded,events:economicEvents}))}catch(cacheError){console.warn('Cache annonces non enregistré',cacheError)}
   renderEconomicHome();if($('page-econ').classList.contains('active'))renderEconomicFullList();
   refreshBiquoteActuals();
   return economicEvents;
  }catch(err){
   console.error('Calendrier économique principal indisponible',err);
   if(!economicEvents.length){
    try{
     const fallbackEvents=await loadBiquoteCalendarFallback();
     refreshBiquoteActuals();
     return fallbackEvents;
    }catch(fallbackError){
     console.error('Source de secours du calendrier indisponible',fallbackError);
    }
   }
   const msg=economicEvents.length?'<div class="empty">Affichage des dernières annonces enregistrées. Actualisation indisponible pour le moment.</div>':'<div class="empty">Impossible de charger les annonces économiques depuis les deux sources. Vérifie ta connexion puis actualise.</div>';
   if($('economicHomeList')&&!economicEvents.length)$('economicHomeList').innerHTML=msg;
   if($('economicFullList')&&!economicEvents.length)$('economicFullList').innerHTML=msg;
   if(economicEvents.length){renderEconomicHome();if($('page-econ').classList.contains('active'))renderEconomicFullList()}
   return economicEvents;
  }finally{clearTimeout(timeout);economicLoading=null}
 })();
 return economicLoading;
}
let economicHomeExpanded=false,economicHomeDayOffset=0;
function renderEconomicHome(){const host=$('economicHomeList');if(!host)return;const selected=new Date(parisDate()+'T12:00:00');selected.setDate(selected.getDate()+economicHomeDayOffset);const selectedKey=selected.getFullYear()+'-'+String(selected.getMonth()+1).padStart(2,'0')+'-'+String(selected.getDate()).padStart(2,'0');const isTomorrow=economicHomeDayOffset===1;const title=$('economicHomeTitle'),next=$('economicHomeNext'),prev=$('economicHomePrev');if(title)title.textContent=isTomorrow?'À surveiller demain':'À surveiller aujourd’hui';if(next)next.hidden=isTomorrow;if(prev)prev.hidden=!isTomorrow;const selectedEvents=economicEvents.filter(e=>parisDate(new Date(e.time))===selectedKey&&e.currency==='USD');const strong=selectedEvents.filter(e=>e.impact==='high');const rows=strong.length?strong:selectedEvents.filter(e=>e.impact==='medium');const visible=economicHomeExpanded?rows:rows.slice(0,3);host.innerHTML=renderEconomicRows(visible,strong.length?'Annonces américaines à fort impact uniquement.':`Aucune annonce américaine forte ${isTomorrow?'demain':'aujourd’hui'}. Les annonces moyennes sont affichées à la place.`,false);if(rows.length>3){const remaining=rows.length-3;host.insertAdjacentHTML('beforeend',`<button type="button" class="econ-expand-btn" id="econHomeToggle" aria-expanded="${economicHomeExpanded}">${economicHomeExpanded?'Réduire la liste':`Afficher les ${remaining} autres annonces`} <span>${economicHomeExpanded?'↑':'↓'}</span></button>`);$('econHomeToggle').onclick=()=>{economicHomeExpanded=!economicHomeExpanded;renderEconomicHome()};}}
$('economicHomeNext')?.addEventListener('click',()=>{economicHomeDayOffset=1;economicHomeExpanded=false;renderEconomicHome()});
$('economicHomePrev')?.addEventListener('click',()=>{economicHomeDayOffset=0;economicHomeExpanded=false;renderEconomicHome()});
function getEconomicMultiSelection(type){return [...document.querySelectorAll(type==='currency'?'[data-econ-currency]':'[data-econ-impact]')].filter(x=>x.checked).map(x=>type==='currency'?x.dataset.econCurrency:x.dataset.econImpact)}
function updateEconomicDropdownLabels(){const currency=getEconomicMultiSelection('currency'),impact=getEconomicMultiSelection('impact');const c=$('econCurrencySummary'),i=$('econImpactSummary');if(c)c.textContent=currency.length===9?'Toutes':currency.length?currency.join(', '):'Aucune';if(i)i.textContent=impact.length===4?'Toutes':impact.length?impact.map(x=>({high:'Fort',medium:'Moyen',low:'Faible',holiday:'Fériés'}[x]||x)).join(', '):'Aucune'}
function syncEconomicSelectAll(type){const boxes=[...document.querySelectorAll(type==='currency'?'[data-econ-currency]':'[data-econ-impact]')],all=document.querySelector('[data-econ-all="'+type+'"]');if(all)all.checked=boxes.length>0&&boxes.every(x=>x.checked)}
function renderEconomicFullList(){const host=$('economicFullList');if(!host)return;const currencies=getEconomicMultiSelection('currency'),impacts=getEconomicMultiSelection('impact'),range=Number($('econRange')?.value||7),now=new Date(),end=new Date(now.getTime()+range*86400000);let rows=economicEvents.filter(e=>{const d=new Date(e.time);return d>=new Date(now.getTime()-6*3600000)&&d<=end&&currencies.includes(e.currency)&&impacts.includes(e.impact)});host.innerHTML=renderEconomicRows(rows,`Aucune annonce ne correspond à ces filtres sur cette période.`)}
function renderEconomicFull(){renderEconomicFullList();loadEconomicCalendar()}
document.querySelectorAll('[data-econ-currency],[data-econ-impact]').forEach(box=>box.addEventListener('change',()=>{const type=box.hasAttribute('data-econ-currency')?'currency':'impact';syncEconomicSelectAll(type);updateEconomicDropdownLabels();renderEconomicFullList()}));
document.querySelectorAll('[data-econ-all]').forEach(box=>box.addEventListener('change',()=>{const type=box.dataset.econAll,selector=type==='currency'?'[data-econ-currency]':'[data-econ-impact]';document.querySelectorAll(selector).forEach(x=>x.checked=box.checked);updateEconomicDropdownLabels();renderEconomicFullList()}));
syncEconomicSelectAll('currency');syncEconomicSelectAll('impact');updateEconomicDropdownLabels();renderEconomicFullList();
$('econCurrencyDropdown')?.addEventListener('toggle',()=>{if($('econCurrencyDropdown').open)$('econImpactDropdown').open=false});
$('econImpactDropdown')?.addEventListener('toggle',()=>{if($('econImpactDropdown').open)$('econCurrencyDropdown').open=false});
$('econRange')?.addEventListener('change',renderEconomicFullList);
if($('econRefresh'))$('econRefresh').onclick=()=>{if($('economicFullList'))$('economicFullList').innerHTML='<div class="empty">Actualisation…</div>';loadEconomicCalendar(true)};
function renderHome(){const s=stats(state.trades),closed=closedTrades(state.trades),evaluated=state.trades.filter(t=>t.plan==='yes'||t.plan==='no'),yes=evaluated.filter(t=>t.plan==='yes').length,no=evaluated.length-yes,rate=evaluated.length?yes/evaluated.length*100:null,wins=closed.filter(t=>Number(t.resultR)>0).length,losses=closed.filter(t=>Number(t.resultR)<0).length;$('homeWin').textContent=s.win===null?'—':fmt(s.win,1)+'%';$('homePF').textContent=s.pf===null?'—':(s.pf==='∞'?'∞':fmt(s.pf,2));$('homeExp').textContent=s.exp===null?'—':(s.exp>0?'+':'')+fmt(s.exp,2)+' R';$('homeTotalR').textContent=(s.sum>0?'+':'')+fmt(s.sum,2)+' R';if($('homePlan'))$('homePlan').textContent=rate===null?'—':fmt(rate,1)+'%';$('homeCount').textContent=state.trades.length;$('homeDays').textContent=new Set(state.trades.map(t=>t.date)).size;$('homeWins').textContent=wins;$('homeLosses').textContent=losses;$('planDonut').style.setProperty('--pct',(s.win||0)+'%');$('planDonutText').textContent=s.win===null?'—':fmt(s.win,0)+'%';const period=$('homeChartPeriod')?.value||'all';const chartRows=closedTrades(state.trades).filter(t=>{const d=t.date||'';if(period==='all')return true;const n=new Date();if(period==='month')return d>=today().slice(0,8)+'01'&&d<=today();const cut=new Date();cut.setDate(cut.getDate()-Number(period)+1);return d>=cut.toISOString().slice(0,10)&&d<=today()});const chartSum=chartRows.reduce((a,t)=>a+Number(t.resultR||0),0);$('homeTotalR').textContent=(chartSum>0?'+':'')+fmt(chartSum,2)+' R';$('homeRangeLabel').textContent=period==='7'?'Résultat · 7 jours':period==='30'?'Résultat · 30 jours':period==='month'?'Résultat · 1 mois':'Résultat · depuis toujours';drawCurve($('homeCurve'),state.trades,period);let recent=state.trades.slice().sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)).slice(0,5);$('homeRecent').innerHTML=recent.length?table(recent,'trade',true):'<div class="empty">Aucune activité enregistrée.</div>'; $('homeRecent').querySelectorAll('[data-view-trade]').forEach(b=>b.onclick=()=>openTradeDetail(b.dataset.viewTrade));renderReviewReminder()}
function table(rows,type,compact=false){if(!rows.length)return '<div class="empty">Aucun enregistrement pour le moment.</div>';let headers=type==='trade'?['Date','Instrument','Session','Résultat','Action']:type==='opp'?['Date','Campagne','Instrument','Setup','Statut','Résultat','Action']:['Nom','Détails','Action'];return `<table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(o=>type==='trade'?`<tr><td>${esc(o.date)} ${esc(o.time||'')}</td><td>${esc(o.instrument)}</td><td>${esc(o.session||'—')}</td><td class="${Number(o.resultR)>0?'positive':Number(o.resultR)<0?'negative':''}">${(['En cours','Ouvert'].includes(o.status)||(!o.status&&(o.resultR===''||o.resultR==null)))?'Ouvert':(o.resultR===''?'Fermé':fmt(o.resultR)+'R')}</td><td><button type="button" class="btn small" data-view-trade="${o.id}">Ouvrir</button></td></tr>`:type==='opp'?`<tr><td>${esc(o.date)}</td><td>${esc((state.campaigns.find(c=>c.id===o.campaignId)||{}).name||'—')}</td><td>${esc(o.instrument)}</td><td><span class="status ${o.status==='taken'?'good':'warn'}">${o.status==='taken'?'Exécutée':'Refusée'}</span></td><td>${o.resultR===''?'—':fmt(o.resultR)+'R'}</td><td><button type="button" class="btn small" data-view-opp="${o.id}">Ouvrir</button></td></tr>`:`<tr><td>${esc(o.name||o.title||'—')}</td><td>${esc(o.subtitle||o.instrument||'—')}</td><td><button type="button" class="btn small" data-view="${o.id}">Ouvrir</button></td></tr>`).join('')}</tbody></table>`}
function dateCut(period){const d=new Date();if(period==='7')d.setDate(d.getDate()-6);else if(period==='30')d.setDate(d.getDate()-29);else if(period==='month')d.setDate(1);else if(period==='year'){d.setMonth(0,1)}else return '';return d.toLocaleDateString('en-CA')}
function directionBadge(direction){const d=String(direction||'').trim().toLowerCase();if(['long','buy','achat','b'].includes(d))return '<span class="direction-badge long">LONG</span>';if(['short','sell','vente','s'].includes(d))return '<span class="direction-badge short">SHORT</span>';return '<span class="direction-badge">'+esc(direction||'—')+'</span>'}

function renderReviewReminder(){const host=$('reviewReminder');if(!host)return;const key=today(),trades=state.trades.filter(t=>t.date===key),review=(state.days[key]?.reviewText||'').trim(),dismissed=localStorage.getItem('td_review_dismissed_'+key)==='1';if(!trades.length||review||dismissed||new Date().getHours()<17){host.classList.add('hidden');host.innerHTML='';return}host.classList.remove('hidden');host.innerHTML=`<div><strong>Petit rappel de fin de journée</strong><span>Ta review du jour n’est pas encore rédigée.</span></div><button type="button" class="review-go" id="reviewGo">Rédiger</button><button type="button" class="review-dismiss" id="reviewDismiss" aria-label="Ignorer le rappel">×</button>`;$('reviewGo').onclick=()=>{selectedDay=key;calDate=new Date();nav('calendar');setTimeout(()=>$('dailyReviewText')?.scrollIntoView({behavior:'smooth',block:'center'}),100)};$('reviewDismiss').onclick=()=>{localStorage.setItem('td_review_dismissed_'+key,'1');host.classList.add('hidden')}}
setInterval(()=>{if(currentPage==='home')renderReviewReminder()},60000);

let journalFilter='real';
function openUnifiedNew(){
 if(journalFilter==='real')return openTradeForm(null,'real');
 if(journalFilter==='backtest')return openTradeForm(null,'backtest');
 showModal('Ajouter au journal','<div class="form-grid"><div class="field full"><button type="button" class="btn primary" id="chooseRealTrade">＋ Trading</button></div><div class="field full"><button type="button" class="btn" id="chooseBacktest">＋ Backtest</button></div></div>','journalChoice');
 $('chooseRealTrade').onclick=()=>{closeModal(true);openTradeForm(null,'real')};
 $('chooseBacktest').onclick=()=>{closeModal(true);openTradeForm(null,'backtest')};
}
function renderUnifiedJournal(){
 state.trades.forEach(tradeLedger);
 const cut=dateCut($('tradePeriod')?.value||'all'),inst=$('tradeInstrument')?.value||'',sess=$('tradeSession')?.value||'',q=($('tradeSearch')?.value||'').toLowerCase();
 const real=state.trades.map(t=>({...t,journalSource:'real'}));
 const backtests=state.opportunities.filter(o=>o.status!=='refused').map(o=>({...o,journalSource:'backtest',status:'Clôturée',finalExitPrice:o.finalExitPrice??o.btExitPrice??(o.btOutcome==='SL touché'?(o.movedToBE?o.entry:o.stop):o.target),notes:o.reason||o.notes||''}));
 let rows=[...(journalFilter==='backtest'?backtests:journalFilter==='real'?real:[...real,...backtests])];
 rows=rows.filter(t=>(!cut||t.date>=cut)&&(!inst||t.instrument===inst)&&(!sess||t.session===sess)&&(!q||[t.instrument,t.session,t.notes,t.reason,t.account,t.bias].join(' ').toLowerCase().includes(q))).sort((a,b)=>((b.date||'')+(b.time||'')).localeCompare((a.date||'')+(a.time||'')));
 const realRows=rows.filter(t=>t.journalSource==='real'),metricRows=rows.map(t=>({...t,status:'Clôturée'})),st=stats(metricRows),pnl=realRows.reduce((sum,t)=>sum+Number(t.pnl||0),0),realHasPnl=realRows.some(t=>t.pnl!==''&&t.pnl!==null&&t.pnl!==undefined);
 $('tradeWin').textContent=st.win===null?'—':fmt(st.win,1)+'%';$('tradePF').textContent=st.pf===null?'—':st.pf==='∞'?'∞':fmt(st.pf);$('tradeExp').textContent=st.exp===null?'—':fmt(st.exp)+'R';$('tradePnL').textContent=realHasPnl?fmt(pnl)+' $':'—';
 const ring=$('tradeWinRing')?.querySelector('.ring-progress');if(ring){const c=2*Math.PI*20;ring.style.strokeDasharray=String(c);ring.style.strokeDashoffset=st.win===null?String(c):String(c*(1-Math.max(0,Math.min(100,st.win))/100));ring.style.stroke=st.win===null?'#52636b':st.win>=50?'#70c99e':'#c85b5b'}
 const tone=(id,mark,v)=>{const e=$(id),m=$(mark),t=v===null?'neutral':v<0?'negative':v>0?'positive':'neutral';if(e){e.classList.toggle('negative',t==='negative');e.classList.toggle('positive',t==='positive')}if(m)m.className='metric-mark '+t};
 tone('tradePF','tradePFMark',st.pf==='∞'?2:st.pf);tone('tradeExp','tradeExpMark',st.exp);tone('tradePnL','tradePnLMark',realHasPnl?pnl:null);
 $('journalHistoryTitle').textContent=journalFilter==='real'?'Trading':journalFilter==='backtest'?'Historique des backtests':'Historique complet';
 $('journalCount').textContent=rows.length+' enregistrement'+(rows.length>1?'s':'');
 $('tradeInstrument').innerHTML='<option value="">Tous les instruments</option>'+[...new Set([...state.trades,...state.opportunities].map(x=>x.instrument).filter(Boolean))].sort().map(x=>'<option value="'+esc(x)+'" '+(x===inst?'selected':'')+'>'+esc(x)+'</option>').join('');
 document.querySelectorAll('[data-journal-filter]').forEach(b=>b.classList.toggle('active',b.dataset.journalFilter===journalFilter));
 const groups=new Map();rows.forEach(t=>{const k=(t.date||'').slice(0,7)||'date-inconnue';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t)});
 const monthName=k=>{if(k==='date-inconnue')return'Date non renseignée';const [y,m]=k.split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'})};
 const card=t=>{const bt=t.journalSource==='backtest',r=Number(t.resultR),result=t.resultR===''||t.resultR==null?'—':(r>0?'+':'')+fmt(r)+' R',cls=r>0?'positive':r<0?'negative':'',exit=t.finalExitPrice??t.btExitPrice??t.earlyExitPrice??t.closePrice??t.target;return '<button class="trade-card" type="button" data-journal-open="'+esc(t.id)+'" data-journal-source="'+(bt?'backtest':'real')+'"><span class="trade-card-top"><span class="trade-card-heading"><span class="trade-card-instrument">'+esc(t.instrument||'—')+' '+directionBadge(t.direction)+' <span class="journal-source-tag '+(bt?'backtest':'real')+'">'+(bt?'BACKTEST':'RÉEL')+'</span></span><span class="trade-card-date">'+esc(t.date||'')+(t.time?' · '+esc(t.time):'')+'</span></span><span class="trade-card-result '+cls+'">'+result+'</span></span><span class="trade-card-levels"><span><small>Entrée</small><strong>'+formatInstrumentPrice(t.entry,t.instrument)+'</strong></span><span><small>Stop</small><strong>'+formatInstrumentPrice(t.stop,t.instrument)+'</strong></span><span><small>Sortie</small><strong>'+formatInstrumentPrice(exit,t.instrument)+'</strong></span></span><span class="trade-card-bottom"><span>'+esc(t.session||'Session —')+'</span><span class="trade-card-open">Examiner →</span></span></button>'};
 $('tradeTable').innerHTML=rows.length?'<div class="trade-month-list">'+[...groups.entries()].sort((a,b)=>b[0].localeCompare(a[0])).map(([k,items])=>{const ms=stats(items.map(t=>({...t,status:'Clôturée'}))),sum=items.reduce((v,t)=>v+(Number(t.resultR)||0),0),open=k===today().slice(0,7)||(!groups.has(today().slice(0,7))&&k===[...groups.keys()].sort().reverse()[0]);return '<details class="trade-month" '+(open?'open':'')+'><summary><span class="trade-month-name">'+esc(monthName(k))+'</span><span class="trade-month-meta"><span>'+items.length+' enregistrement'+(items.length>1?'s':'')+'</span><span>'+(ms.win===null?'—':fmt(ms.win,0)+'% WR')+'</span><strong class="'+(sum>0?'positive':sum<0?'negative':'')+'">'+(sum>0?'+':'')+fmt(sum,2)+'R</strong></span></summary><div class="trade-month-content">'+items.map(card).join('')+'</div></details>'}).join('')+'</div>':'<div class="empty">Aucun enregistrement pour cette sélection.</div>';
 $('tradeTable').querySelectorAll('[data-journal-open]').forEach(btn=>btn.onclick=()=>{const id=btn.dataset.journalOpen;if(btn.dataset.journalSource==='backtest'){openBacktestDetail(state.opportunities.find(x=>x.id===id))}else{openTradeDetail(id)}});
}
document.querySelectorAll('[data-journal-filter]').forEach(b=>b.addEventListener('click',()=>{journalFilter=b.dataset.journalFilter;renderUnifiedJournal()}));
['tradePeriod','tradeInstrument','tradeSession','tradeSearch'].forEach(id=>$(id)?.addEventListener('input',renderUnifiedJournal));
function setupJournalFilterToggle(buttonId,panelId,countId,fieldIds){
 const button=$(buttonId),panel=$(panelId),count=$(countId);if(!button||!panel)return;
 button.addEventListener('click',()=>{const opening=panel.hidden;panel.hidden=!opening;button.setAttribute('aria-expanded',String(opening))});
 const update=()=>{const active=fieldIds.reduce((n,id)=>{const el=$(id);return n+(el&&el.value&&el.value!=='all'?1:0)},0);if(count)count.textContent=active?'· '+active+' actifs':''};
 fieldIds.forEach(id=>$(id)?.addEventListener('input',update));update();
}
setupJournalFilterToggle('tradeFilterToggle','tradeFilterPanel','tradeFilterCount',['tradePeriod','tradeInstrument','tradeSession','tradeSearch']);
setupJournalFilterToggle('btFilterToggle','btFilterPanel','btFilterCount',['btPeriod','btInstrumentFilter','btSessionFilter','btSearch']);
$('newTrade').onclick=openUnifiedNew;
function renderTrading(){return renderUnifiedJournal()}
$('openTradeLog').onclick=()=>nav('trade-log');

let hyperliquidMarkets=[],hyperliquidMarketsPromise=null;
function isCryptoPerp(ticker){return typeof ticker==='string'&&ticker.endsWith('-PERP')}
function cryptoCoin(ticker){return isCryptoPerp(ticker)?ticker.slice(0,-5):''}
async function loadHyperliquidMarkets(){
 if(hyperliquidMarkets.length)return hyperliquidMarkets;
 if(hyperliquidMarketsPromise)return hyperliquidMarketsPromise;
 hyperliquidMarketsPromise=(async()=>{
  const response=await fetch('https://api.hyperliquid.xyz/info',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'meta'}),cache:'no-store'});
  if(!response.ok)throw new Error('Hyperliquid indisponible ('+response.status+').');
  const data=await response.json(),universe=Array.isArray(data?.universe)?data.universe:[];
  hyperliquidMarkets=universe.filter(x=>x&&typeof x.name==='string'&&Number.isInteger(Number(x.szDecimals))).map(x=>({coin:x.name,ticker:x.name+'-PERP',szDecimals:Number(x.szDecimals),maxLeverage:Number(x.maxLeverage)||null}));
  if(!hyperliquidMarkets.length)throw new Error('Aucun marché perpétuel reçu.');
  return hyperliquidMarkets;
 })().catch(error=>{hyperliquidMarketsPromise=null;throw error});
 return hyperliquidMarketsPromise;
}
function tradeSpecFor(ticker){
 if(isCryptoPerp(ticker)){const market=hyperliquidMarkets.find(x=>x.ticker===ticker);return{pointValue:1,tickSize:0,cryptoPerp:true,szDecimals:market?.szDecimals??6,venue:'Hyperliquid',currency:'USD'}}
 const base=INSTRUMENT_CATALOG[ticker]||{},custom=state.settings.instrumentSpecs?.[ticker]||{};
 return{...base,...custom,pointValue:Number(custom.pointValue??base.pointValue)||0,tickSize:Number(custom.tickSize??base.tickSize)||0,cryptoPerp:false};
}
function attachCryptoMarketsToForm(form){
 const instrument=form.querySelector('[name=instrument]');if(!instrument)return;
 const sync=()=>syncCryptoEntryFields(form);instrument.addEventListener('change',sync);
 const add=markets=>{const current=instrument.value,selected=new Set(state.settings.cryptoFavorites||[]);
  markets.filter(m=>selected.has(m.ticker)).forEach(m=>{if(!instrument.querySelector('option[value="'+m.ticker+'"]')){const option=document.createElement('option');option.value=m.ticker;option.textContent=m.coin+' · Perp';instrument.appendChild(option)}});
  if(isCryptoPerp(current)&&!instrument.querySelector('option[value="'+current+'"]')){const option=document.createElement('option');option.value=current;option.textContent=cryptoCoin(current)+' · Perp';instrument.appendChild(option)}
  if(current)instrument.value=current;syncCryptoEntryFields(form);instrument.dispatchEvent(new Event('change',{bubbles:true}));
 };
 loadHyperliquidMarkets().then(add).catch(error=>{console.warn('TradeDesk Hyperliquid markets:',error);if(!isCryptoPerp(instrument.value))toast('Marchés crypto indisponibles pour le moment. Les autres instruments restent disponibles.')});
}
function syncCryptoEntryFields(form){
 const instrument=form.querySelector('[name=instrument]'),qty=form.querySelector('[name=qty]');if(!instrument||!qty)return;
 const crypto=isCryptoPerp(instrument.value),market=hyperliquidMarkets.find(x=>x.ticker===instrument.value),label=qty.closest('.field,.execution-field-card')?.querySelector('label');
 qty.step=crypto?(market?String(1/Math.pow(10,market.szDecimals)):'any'):'1';if(label)label.textContent=crypto?'Quantité ('+cryptoCoin(instrument.value)+')':'Contrats';
}
function tradeLedger(t){
 const pv=tradeSpecFor(t.instrument).pointValue,dir=t.direction==='Short'?-1:1;
 if(!Array.isArray(t.events)||!t.events.length){
  const qty=Number(t.qty||0),entry=Number(t.entry||0),events=[];
  if(qty>0&&entry>0){events.push({type:'entry',price:entry,qty,stop:Number(t.stop||0)||null,target:Number(t.target||0)||null,at:t.createdAt||new Date().toISOString(),label:'Entrée initiale'});
   const partialQty=t.hasPartial?Number(t.partialQty||0):0;
   if(partialQty>0&&Number(t.partialPrice)>0)events.push({type:'partial',price:Number(t.partialPrice),qty:partialQty,at:t.updatedAt||new Date().toISOString(),label:'Prise partielle (historique)'});
   const oldExit=Number(t.finalExitPrice||t.earlyExitPrice||t.closePrice||0);
   if(['Fermé','Clôturée'].includes(t.status)&&oldExit>0){events.push({type:'exit',price:oldExit,qty:Math.max(0,qty-partialQty),reason:'manual',at:t.updatedAt||new Date().toISOString(),label:'Clôture historique'});}
  }
  t.events=events;
 }
 let remaining=0,avg=0,realized=0,stop=0,target=0,initialQty=0,initialEntry=0,initialRisk=0;
 for(const ev of t.events){
  const q=Number(ev.qty||0),p=Number(ev.price||0);
  if(ev.type==='entry'){remaining=q;avg=p;initialQty=q;initialEntry=p;stop=Number(ev.stop||0);target=Number(ev.target||0);initialRisk=stop&&pv?Math.abs(initialEntry-stop)*pv*initialQty:(Number(ev.riskUsd||t.riskUsd||0)||0)}
  else if(ev.type==='add'&&q>0&&p>0){avg=((avg*remaining)+(p*q))/(remaining+q);remaining+=q}
  else if((ev.type==='partial'||ev.type==='exit')&&q>0&&p>0&&remaining>0){const closed=Math.min(q,remaining);realized+=(p-avg)*dir*closed*pv;remaining-=closed;if(remaining===0)avg=0}
  else if(ev.type==='be'){stop=avg||initialEntry}
  else if(ev.type==='stop')stop=p
  else if(ev.type==='target')target=p
 }
 const risk=remaining>0&&stop>0&&pv?Math.abs(avg-stop)*pv*remaining:0;
 const reward=remaining>0&&target>0&&pv?Math.abs(target-avg)*pv*remaining:0;
 t.initialQty=initialQty;t.initialEntry=initialEntry;t.initialRiskUsd=Math.round(initialRisk*100)/100;
 t.remainingQty=remaining;t.avgEntry=remaining>0?avg:initialEntry;t.currentStop=stop;t.currentTarget=target;
 t.pnl=Math.round(realized*100)/100;t.riskUsdCurrent=Math.round(risk*100)/100;t.potentialUsd=Math.round(reward*100)/100;
 t.status=remaining>0?'En cours':'Clôturée';
 t.resultR=remaining===0&&initialRisk>0?Math.round((realized/initialRisk)*10000)/10000:'';
 return{pv,dir,remaining,avg:remaining>0?avg:initialEntry,realized,stop,target,initialQty,initialEntry,initialRisk,risk,reward};
}
function openTradeForm(t=null,source='real'){
 const isEdit=!!t;
 const isBacktest=source==='backtest';
 const html=`<div class="form-grid trade-entry-form"><input type="hidden" name="journalSource" value="${source}">
 <div class="form-section-title full">Position initiale</div>
 <div class="trade-date-time">${input('date','Date',t?.date||today(),'date',{required:true})}${input('time','Heure',t?.time||new Date().toTimeString().slice(0,5),'time')}</div>
 ${select('instrument','Instrument',[...state.settings.instruments,...(isCryptoPerp(t?.instrument)&&!state.settings.instruments.includes(t.instrument)?[t.instrument]:[])],t?.instrument||state.settings.instruments[0])}
 ${select('session','Session',['Asian','London','New York','Autre'],t?.session||'London')}
 ${select('direction','Position',['Long','Short'],t?.direction||'Long')}
 <input type="hidden" name="riskId" value="${esc(t?.riskId||'')}">
 ${select('bias','Biais du marché',['Haussier','Baissier','Neutre'],t?.bias||'Neutre')}
 ${select('market','État du marché',['Tendance','Range','Consolidation','Expansion','Retournement','Indécis'],t?.market||'Indécis')}
 ${select('timeframe','Timeframe',state.settings.timeframes,t?.timeframe||'M15')}
 <div class="execution-panel full"><div class="execution-section-heading">EXÉCUTION</div><div class="execution-toggle-card full" id="tradeCustomRiskToggle"><label class="checkline"><input type="checkbox" name="customRisk" value="1" ${t?.customRisk?'checked':''}><span>Risque exceptionnel pour ce trade</span></label></div><div class="execution-field-card full ${t?.customRisk?'':'hidden'}" id="tradeCustomRiskField">${input('customRiskUsd','Risque souhaité ($)',t?.customRiskUsd??'','number',{step:'any',placeholder:'Ex. 150'})}<small class="muted">Quantité calculée automatiquement selon la distance du Stop Loss. Ton profil ne change pas.</small></div>
 <div class="execution-grid">
 <div class="execution-field-card">${input('entry','Entrée',t?.initialEntry??t?.entry??'','number',{step:'any',required:true})}</div>
 <div class="execution-field-card" id="tradeStopField">${input('stop','Stop Loss',t?.stop??t?.currentStop??'','number',{step:'any',required:true})}</div>
 
  <div class="execution-field-card">${input('target','Take Profit',t?.target??t?.currentTarget??'','number',{step:'any'})}</div>
 <div class="execution-field-card">${input('qty',isCryptoPerp(t?.instrument)?'Quantité ('+cryptoCoin(t.instrument)+')':'Contrats',t?.initialQty??t?.qty??'1','number',{step:isCryptoPerp(t?.instrument)?'any':'1',required:true})}</div></div>
 <div class="execution-preview"><label>R/R potentiel</label><div class="auto-r-preview" id="tradeRRPreview">—</div></div><div class="risk-limit-feedback full" id="tradeRiskFeedback" hidden></div></div>
 <div class="execution-field-card full">${select('closeOutcome','Sortie',['TP atteint','SL touché','Sortie manuelle'],t?.closeReason==='SL touché'||t?.btOutcome==='SL touché'?'SL touché':t?.closeReason==='Sortie manuelle'||t?.btOutcome==='Sortie manuelle'?'Sortie manuelle':'TP atteint')}<div id="manualExitField" class="${t?.closeReason==='Sortie manuelle'||t?.btOutcome==='Sortie manuelle'?'':'hidden'}">${input('exitPrice','Prix de sortie manuel',t?.finalExitPrice??t?.btExitPrice??'','number',{step:'any'})}</div><small class="muted">Même sélection de sortie pour Trading et Backtest. En manuel, indique le prix exact.</small></div>
 <div class="execution-preview trade-result-compact"><label>Résultat réalisé calculé</label><div class="auto-r-preview" id="tradeResultPreview">—</div></div>
 <div class="form-section-title full">Compléments</div>
 ${textarea('notes','Note personnelle',t?.notes||'',true,'Une remarque personnelle…')}
 <div class="field full"><label>Confluences observées</label><details class="confluence-dropdown"><summary><span id="confluenceSummary">Sélectionner les confluences</span></summary><div class="confluence-picker">${(state.settings.confluences||[]).map(c=>`<label class="confluence-option"><input type="checkbox" name="confluences" value="${esc(c)}" ${(t?.confluences||[]).includes(c)?'checked':''}><span>${esc(c)}</span></label>`).join('')}</div></details></div>
 <div class="field full"><label>Erreurs éventuelles</label><details class="confluence-dropdown error-dropdown"><summary><span id="tradeErrorSummary">Sélectionner les erreurs</span></summary><div class="confluence-picker">${(state.settings.errors||[]).map(err=>`<label class="confluence-option"><input type="checkbox" name="errors" value="${esc(err)}" ${(t?.errors||[]).includes(err)?'checked':''}><span>${esc(err)}</span></label>`).join('')}</div></details></div>
 <div class="field full"><label>Captures TradingView (3 maximum)</label><input name="images" type="file" accept="image/*" multiple><small class="muted">${t?.images?.length||0}/3 capture(s) déjà enregistrée(s).</small></div>
 ${input('tvImportUrl','Lien TradingView (facultatif)',t?.chartUrl||'','url',{full:true})}
 </div>`;
 showModal(isEdit?(isBacktest?'Modifier le backtest':'Modifier le trade'):(isBacktest?'Nouveau backtest':'Nouveau trade'),html,'trade',t?.id||null);
 const f=$('modalFields');
 attachCryptoMarketsToForm(f);
 const num=n=>{const v=String(f.querySelector('[name='+n+']')?.value??'').trim().replace(',','.');return v===''?NaN:Number(v)};
 const stopField=$('tradeStopField'),riskSelect=f.querySelector('[name=riskId]'),customToggle=f.querySelector('[name=customRisk]'),customRiskInput=f.querySelector('[name=customRiskUsd]'),customToggleBox=$('tradeCustomRiskToggle'),customRiskBox=$('tradeCustomRiskField'),qtyInput=f.querySelector('[name=qty]'),manualExitField=$('manualExitField'),closeOutcomeInput=f.querySelector('[name=closeOutcome]');
 const profileRisk=()=>{const current=state.risks.find(x=>x.id===(riskSelect?.value||''));return t&&t.riskId===riskSelect?.value&&Number(t.riskLimitUsd)>0?{...(current||{}),maxTrade:t.riskLimitUsd}:current};
 const display=(el,show,mode='grid')=>{if(!el)return;el.toggleAttribute('hidden',!show);el.classList.toggle('hidden',!show);el.style.setProperty('display',show?mode:'none','important')};
 const syncStop=()=>{display(customToggleBox,true);display(customRiskBox,!!customToggle?.checked);};
 riskSelect?.addEventListener('change',calcTrade);
 const syncCustomQty=()=>{if(!customToggle?.checked||!qtyInput)return;const e=num('entry'),sl=num('stop'),inst=f.querySelector('[name=instrument]')?.value,pv=tradeSpecFor(inst).pointValue,per=Math.abs(e-sl)*pv,target=num('customRiskUsd');if(Number.isFinite(per)&&per>0&&Number.isFinite(target)&&target>0){const decimals=tradeSpecFor(inst).szDecimals??0,scale=Math.pow(10,decimals),raw=target/per;qtyInput.value=String(isCryptoPerp(inst)?Math.floor(raw*scale)/scale:Math.floor(raw));}};
 customToggle?.addEventListener('change',()=>{display(customRiskBox,!!customToggle.checked);syncCustomQty();calcTrade()});customRiskInput?.addEventListener('input',()=>{syncCustomQty();calcTrade()});closeOutcomeInput?.addEventListener('change',()=>{display(manualExitField,closeOutcomeInput.value==='Sortie manuelle');calcTrade()});
 function calcTrade(){const e=num('entry'),sl=num('stop'),tp=num('target'),outcome=closeOutcomeInput?.value||'TP atteint',exit=outcome==='SL touché'?sl:outcome==='Sortie manuelle'?num('exitPrice'):tp,qty=num('qty'),dir=f.querySelector('[name=direction]')?.value==='Short'?-1:1,inst=f.querySelector('[name=instrument]')?.value,pv=tradeSpecFor(inst).pointValue,risk=Math.abs(e-sl)*pv*qty,referenceRisk=Number(profileRisk()?.maxTrade||state.settings.defaultRiskUsd||150),rr=$('tradeRRPreview'),res=$('tradeResultPreview');
 const validBase=Number.isFinite(e)&&e>0&&Number.isFinite(sl)&&sl>0&&qty>0&&pv>0&&Number.isFinite(risk)&&risk>0,dirLong=f.querySelector('[name=direction]')?.value!=='Short',badStop=Number.isFinite(sl)&&(dirLong?sl>=e:sl<=e),badTarget=Number.isFinite(tp)&&tp>0&&(dirLong?tp<=e:tp>=e);
 if(rr)rr.textContent=validBase&&Number.isFinite(tp)&&tp>0&&!badTarget?(Math.abs(tp-e)*pv*qty/risk).toFixed(2).replace('.',',')+' R':badTarget?'Vérifie le TP':'—';
 const limit=referenceRisk,feedback=$('tradeRiskFeedback');if(feedback){const exceeded=validBase&&limit>0&&risk>limit+0.009,targetRisk=customToggle?.checked?num('customRiskUsd'):NaN;feedback.hidden=!(validBase&&(limit>0||Number.isFinite(targetRisk)||badStop||badTarget));feedback.classList.toggle('exceeded',exceeded||badStop||badTarget);feedback.textContent=(badStop?'⚠ Stop Loss du mauvais côté du prix d’entrée. ':badTarget?'⚠ Take Profit du mauvais côté du prix d’entrée. ':'')+(validBase?((Number.isFinite(targetRisk)&&targetRisk>0?'Risque obtenu '+fmt(risk)+' $ pour un objectif de '+fmt(targetRisk)+' $ (contrats entiers). ':'')+(limit>0?(exceeded?'⚠ Dépassement de '+fmt(risk-limit)+' $ sur la limite du profil ('+fmt(limit)+' $).':'Risque dans la limite du profil ('+fmt(limit)+' $).'):'')):'' )}
 const validExit=validBase&&Number.isFinite(exit)&&exit>0,pnl=validExit?(exit-e)*dir*qty*pv:NaN,result=validExit?pnl/risk:NaN;if(res)res.textContent=Number.isFinite(result)?(pnl>0?'+':'')+result.toFixed(2).replace('.',',')+' R':'—';
 }
 ['entry','stop','target','qty','exitPrice','direction','instrument','customRiskUsd'].forEach(n=>f.querySelector('[name='+n+']')?.addEventListener('input',calcTrade));
 ['direction','instrument'].forEach(n=>f.querySelector('[name='+n+']')?.addEventListener('change',()=>{syncCryptoEntryFields(f);syncCustomQty();calcTrade()}));syncStop();syncCryptoEntryFields(f);syncCustomQty();calcTrade();
 const refresh=()=>{const v=[...f.querySelectorAll('[name=confluences]:checked')].map(x=>x.value);$('confluenceSummary').textContent=v.length?v.join(' · '):'Sélectionner les confluences'};
 f.querySelectorAll('[name=confluences]').forEach(x=>x.addEventListener('change',refresh));refresh();
 const refreshErr=()=>{const v=[...f.querySelectorAll('[name=errors]:checked')].map(x=>x.value);$('tradeErrorSummary').textContent=v.length?v.join(' · '):'Sélectionner les erreurs'};
 f.querySelectorAll('[name=errors]').forEach(x=>x.addEventListener('change',refreshErr));refreshErr();
}
function saveUnifiedBacktest(form){
 const fd=new FormData(form),id=editingId||uid(),old=state.opportunities.find(x=>x.id===id),o={...(old||{}),...Object.fromEntries(fd.entries())};
 const entry=Number(String(o.entry||'').replace(',','.')),manualExit=Number(String(o.exitPrice||'').replace(',','.')),qty=Number(String(o.qty||'').replace(',','.')),stop=Number(String(o.stop||'').replace(',','.'))||0,target=Number(String(o.target||'').replace(',','.'))||0,dirLong=o.direction!=='Short',closeReason=o.closeOutcome||'TP atteint',exitPrice=closeReason==='SL touché'?stop:closeReason==='TP atteint'?target:manualExit;
 if(!(entry>0&&exitPrice>0&&qty>0)){toast('Renseigne une entrée, une sortie simulée et une quantité valides.');return}
 const spec=tradeSpecFor(o.instrument),tick=spec.tickSize,pv=spec.pointValue;
 for(const [label,value] of [['entrée',entry],['sortie',exitPrice],['Stop Loss',stop],['Take Profit',target]])if(value>0&&tick&&Math.abs(value/tick-Math.round(value/tick))>1e-6){toast('Le prix de '+label+' ne respecte pas le tick minimal ('+tick+').');return}
 const customRisk=!!form.querySelector('[name=customRisk]')?.checked,customRiskUsd=Number(String(o.customRiskUsd||'').replace(',','.'))||0;
 if(!(stop>0)){toast('Renseigne un Stop Loss valide : il est obligatoire.');return}
 if(dirLong?stop>=entry:stop<=entry){toast('Le Stop Loss doit être sous l’entrée en Long et au-dessus en Short.');return}
 if(target>0&&(dirLong?target<=entry:target>=entry)){toast('Le Take Profit est du mauvais côté de l’entrée.');return}
 if(customRisk&&!(customRiskUsd>0)){toast('Renseigne le risque exceptionnel souhaité.');return}
 const risk=Math.abs(entry-stop)*pv*qty;
 if(!(risk>0)){toast('Impossible de calculer le risque avec ces valeurs.');return}
 if(customRisk&&risk>customRiskUsd+0.009){toast('Risque réel de '+fmt(risk)+' $ supérieur à ton objectif de '+fmt(customRiskUsd)+' $. Réduis le nombre de contrats ou ajuste le stop.');return}
 const pnl=(exitPrice-entry)*(dirLong?1:-1)*pv*qty,result=Math.round((pnl/risk)*10000)/10000;
 o.id=id;o.status='taken';o.riskId=(o.riskId||'').split('|')[0];o.marketType=isCryptoPerp(o.instrument)?'crypto-perpetual':(o.marketType||'');o.venue=isCryptoPerp(o.instrument)?'Hyperliquid':(o.venue||'');o.coin=isCryptoPerp(o.instrument)?cryptoCoin(o.instrument):(o.coin||'');o.entry=entry;o.stop=stop;o.target=target;o.qty=qty;o.riskUsd=0;o.hasStop=true;o.customRisk=customRisk;o.customRiskUsd=customRisk?customRiskUsd:0;o.finalExitPrice=exitPrice;o.btExitPrice=exitPrice;o.btOutcome=closeReason;o.closeReason=closeReason;o.resultR=result;o.initialRiskUsd=risk;o.positionManaged=false;o.hasPartial=false;o.partialPrice=0;o.partialQty=0;o.movedToBE=false;o.earlyClose=closeReason==='Sortie manuelle';o.earlyExitPrice=closeReason==='Sortie manuelle'?exitPrice:0;
 o.errors=[...form.querySelectorAll('[name=errors]:checked')].map(x=>x.value);o.error=o.errors[0]||'';o.confluences=[...form.querySelectorAll('[name=confluences]:checked')].map(x=>x.value);o.reason=o.notes||'';o.chartUrl=o.tvImportUrl||old?.chartUrl||'';o.riskLimitUsd=old?.riskLimitUsd??Number(state.risks.find(r=>r.id===o.riskId)?.maxTrade||0);o.riskProfileNameSnapshot=old?.riskProfileNameSnapshot||state.risks.find(r=>r.id===o.riskId)?.name||'';o.riskLimitExceeded=o.riskLimitUsd>0&&risk>o.riskLimitUsd+0.009;o.time=o.time||'';o.images=old?.images||[];
 const files=Array.from(form.querySelector('[name=images]')?.files||[]);if(o.images.length+files.length>3){toast('Maximum 3 captures par backtest.');return}
 Promise.all(files.map(fileToData)).then(imgs=>{o.images=[...(old?.images||[]),...imgs];state.opportunities=old?state.opportunities.map(x=>x.id===id?o:x):[...state.opportunities,o];save();modalDirty=false;closeModal(true);renderUnifiedJournal();renderHome();toast(old?'Backtest mis à jour':'Backtest enregistré')});
}
function saveTrade(form){
 if(form.querySelector('[name=journalSource]')?.value==='backtest')return saveUnifiedBacktest(form);
 const fd=new FormData(form),o=Object.fromEntries(fd.entries()),id=editingId||uid(),old=state.trades.find(t=>t.id===id),oldLedger=old?tradeLedger(old):null;
 o.id=id;o.riskId=(o.riskId||'').split('|')[0];o.marketType=isCryptoPerp(o.instrument)?'crypto-perpetual':(o.marketType||'');o.venue=isCryptoPerp(o.instrument)?'Hyperliquid':(o.venue||'');o.coin=isCryptoPerp(o.instrument)?cryptoCoin(o.instrument):(o.coin||'');o.chartUrl=o.tvImportUrl||old?.chartUrl||'';
 const entry=Number(String(o.entry||'').replace(',','.')),manualExit=Number(String(o.exitPrice||'').replace(',','.')),qty=Number(String(o.qty||'').replace(',','.')),stop=Number(String(o.stop||'').replace(',','.'))||0,target=Number(String(o.target||'').replace(',','.'))||0,riskUsd=Number(String(o.riskUsd||'').replace(',','.'))||0;
 const closeReason=o.closeOutcome||'TP atteint';
 const exitPrice=closeReason==='SL touché'?stop:closeReason==='TP atteint'?target:manualExit;
 if(!(entry>0&&exitPrice>0&&qty>0)){toast(closeReason==='Sortie manuelle'?'Renseigne une entrée, un prix de sortie manuel et une quantité valides.':'Vérifie l’entrée, le niveau de sortie sélectionné et la quantité.');return}
 const tick=tradeSpecFor(o.instrument).tickSize;
 for(const [label,value] of [['entrée',entry],['sortie',exitPrice],['Stop Loss',stop],['Take Profit',target]])if(value>0&&tick&&Math.abs(value/tick-Math.round(value/tick))>1e-6){toast('Le prix de '+label+' ne respecte pas le tick minimal de cet instrument ('+tick+').');return}
 const hasStop=true,customRisk=!!form.querySelector('[name=customRisk]')?.checked,customRiskUsd=Number(String(o.customRiskUsd||'').replace(',','.'))||0,dirLong=o.direction!=='Short';
 if(hasStop&&stop>0&&(dirLong?stop>=entry:stop<=entry)){toast('Le Stop Loss doit être sous l’entrée en Long et au-dessus en Short.');return}
 if(target>0&&(dirLong?target<=entry:target>=entry)){toast('Le Take Profit doit être au-dessus de l’entrée en Long et en dessous en Short.');return}
 if(hasStop&&!(stop>0)){toast('Renseigne un Stop Loss valide ou désactive son utilisation.');return}
 if(!hasStop&&!(riskUsd>0)){toast('Sans Stop Loss, renseigne le risque prévu pour calculer le résultat en R.');return}
 if(customRisk&&!(customRiskUsd>0)){toast('Renseigne le risque exceptionnel souhaité.');return}
 const actualInitialRisk=hasStop?Math.abs(entry-stop)*tradeSpecFor(o.instrument).pointValue*qty:riskUsd;
 if(customRisk&&actualInitialRisk>customRiskUsd+0.009){toast('Risque réel de '+fmt(actualInitialRisk)+' $ supérieur à ton objectif de '+fmt(customRiskUsd)+' $. Réduis le nombre de contrats ou ajuste le stop.');return}
 o.hasStop=hasStop;o.stop=hasStop?stop:0;o.target=target;o.customRisk=customRisk;o.customRiskUsd=customRisk?customRiskUsd:0;o.riskUsd=hasStop?0:riskUsd;o.entry=entry;o.qty=qty;o.finalExitPrice=exitPrice;o.closeReason=closeReason;o.earlyClose=closeReason==='Sortie manuelle';o.earlyExitPrice=closeReason==='Sortie manuelle'?exitPrice:0;o.positionManaged=false;o.hasPartial=false;o.partialPrice=0;o.partialQty=0;o.movedToBE=false;
 o.confluences=[...form.querySelectorAll('[name=confluences]:checked')].map(x=>x.value);o.errors=[...form.querySelectorAll('[name=errors]:checked')].map(x=>x.value);o.error=o.errors[0]||'';
 delete o.exitPrice;delete o.tvImportUrl;delete o.starData;delete o.images;
 o.audit=old?.audit||[];o.createdAt=old?.createdAt||new Date().toISOString();
 const selectedRiskProfile=state.risks.find(r=>r.id===o.riskId);o.riskLimitUsd=old?.riskLimitUsd??Number(selectedRiskProfile?.maxTrade||0);o.riskProfileNameSnapshot=old?.riskProfileNameSnapshot||selectedRiskProfile?.name||'';
 if(old){
  o.events=[...(old.events||[])];o.initialQty=old.initialQty??old.qty;o.initialEntry=old.initialEntry??old.entry;o.updatedAt=new Date().toISOString();o.images=old.images||[];o.chartUrl=o.chartUrl||old.chartUrl||'';o.notes=o.notes||'';
  if(oldLedger&&oldLedger.remaining>0){
   o.events.push({type:'exit',price:exitPrice,qty:oldLedger.remaining,reason:closeReason,at:new Date().toISOString(),label:closeReason});
  }else{
   // Trade déjà clôturé : remplacer la dernière sortie au lieu de conserver l'ancien TP/SL.
   const lastExitIndex=o.events.map((ev,i)=>ev.type==='exit'?i:-1).filter(i=>i>=0).pop();
   if(lastExitIndex!==undefined){
    const previous=o.events[lastExitIndex];
    o.events[lastExitIndex]={...previous,price:exitPrice,reason:closeReason,label:closeReason,at:new Date().toISOString()};
   }else{
    const closedQty=Math.max(0,Number(o.initialQty||o.qty||0)-(o.events||[]).filter(ev=>ev.type==='partial').reduce((sum,ev)=>sum+Number(ev.qty||0),0));
    if(closedQty>0)o.events.push({type:'exit',price:exitPrice,qty:closedQty,reason:closeReason,at:new Date().toISOString(),label:closeReason});
   }
  }
  tradeLedger(o);o.audit.push({field:'Informations générales modifiées',at:new Date().toISOString()});
 }else{
  o.events=[{type:'entry',price:entry,qty,stop,target,riskUsd:o.riskUsd,at:new Date().toISOString(),label:'Entrée initiale'},{type:'exit',price:exitPrice,qty,reason:'manual',at:new Date().toISOString(),label:'Clôture au prix réel'}];o.images=[];tradeLedger(o);
 }
 const finalRiskLedger=tradeLedger(o);o.initialRiskUsd=finalRiskLedger.initialRisk;o.riskLimitExceeded=o.riskLimitUsd>0&&finalRiskLedger.initialRisk>o.riskLimitUsd+0.009;
 const file=Array.from(form.querySelector('[name="images"]')?.files||[]);
 if((old?.images?.length||0)+file.length>3){toast('Maximum 3 captures par trade.');return}
 Promise.all(file.map(fileToData)).then(imgs=>{o.images=[...(old?.images||[]),...imgs];if(old)state.trades=state.trades.map(x=>x.id===id?o:x);else state.trades.push(o);let ref=state.realRefs.find(x=>x.sourceId===id);const copy={...o,sourceId:id,source:'trade réel',pnl:'',realReference:true};if(ref)state.realRefs=state.realRefs.map(x=>x.sourceId===id?copy:x);else state.realRefs.push(copy);save();modalDirty=false;closeModal(true);renderUnifiedJournal();renderHome();toast(old?'Trade mis à jour':'Trade terminé enregistré')})
}
function openTradeEventForm(id){
 const t=state.trades.find(x=>x.id===id);if(!t)return;const l=tradeLedger(t);if(l.remaining<=0){toast('Cette position est déjà clôturée.');return}
 const html=`<div class="form-grid">
 ${select('eventType','Événement',['Ajout de contrats','Prise partielle','Break-even','Modifier Stop Loss','Modifier Take Profit','Clôture totale'],'Prise partielle',true)}
 <div class="field full" id="eventPriceWrap">${input('eventPrice','Prix de l’événement','','number',{step:'any'})}</div>
 <div class="field full" id="eventQtyWrap">${input('eventQty',isCryptoPerp(t.instrument)?'Quantité ('+cryptoCoin(t.instrument)+')':'Nombre de contrats',String(l.remaining),'number',{step:isCryptoPerp(t.instrument)?'any':'1'})}</div>
 <div class="field full" id="eventReasonWrap">${select('eventReason','Motif de clôture',['TP atteint','SL touché','Sortie manuelle'],'Sortie manuelle')}</div>
 <p class="muted full" id="eventHint">Les contrats ajoutés seront intégrés au prix moyen pondéré.</p>
 </div>`;
 showModal('Mettre à jour la position',html,'tradeEvent',id);
 const f=$('modalFields'),type=f.querySelector('[name=eventType]'),price=$('eventPriceWrap'),qty=$('eventQtyWrap'),reason=$('eventReasonWrap'),hint=$('eventHint');
 const sync=()=>{const v=type.value;price.hidden=v==='Break-even';price.style.display=price.hidden?'none':'block';qty.hidden=['Break-even','Modifier Stop Loss','Modifier Take Profit'].includes(v);qty.style.display=qty.hidden?'none':'block';reason.hidden=v!=='Clôture totale';reason.style.display=reason.hidden?'none':'block';if(v==='Ajout de contrats'){hint.textContent='Le prix moyen sera recalculé avec les contrats ajoutés.';f.querySelector('[name=eventQty]').value='1'}else if(v==='Prise partielle'){hint.textContent='Le résultat de cette partie sera immédiatement réalisé.'}else if(v==='Break-even'){hint.textContent='Le Stop Loss sera déplacé au prix moyen d’entrée actuel.'}else if(v==='Clôture totale'){hint.textContent='La quantité restante sera clôturée au prix renseigné.';f.querySelector('[name=eventQty]').value=String(l.remaining)}else{hint.textContent='La modification sera ajoutée à l’historique sans effacer les anciennes valeurs.'}};
 type.addEventListener('change',sync);sync();
}
function saveTradeEvent(form){
 const id=editingId,t=state.trades.find(x=>x.id===id);if(!t)return;const l=tradeLedger(t),type=form.querySelector('[name=eventType]').value;
 const choice=form.querySelector('[name=eventType]').value,price=Number(String(form.querySelector('[name=eventPrice]')?.value||'').replace(',','.')),qty=Number(String(form.querySelector('[name=eventQty]')?.value||'').replace(',','.'));
 const ev={type,at:new Date().toISOString(),label:''};const tick=tradeSpecFor(t.instrument).tickSize;if(price>0&&tick&&Math.abs(price/tick-Math.round(price/tick))>1e-6){toast('Le prix ne respecte pas le tick minimal de cet instrument ('+tick+').');return}
 if(choice==='Break-even'){ev.type='be';ev.price=l.avg;ev.label='Stop déplacé au Break-even'}
 else if(choice==='Modifier Stop Loss'||choice==='Modifier Take Profit'){if(!(price>0)){toast('Renseigne un prix valide.');return}ev.type=choice==='Modifier Stop Loss'?'stop':'target';ev.price=price;ev.label=choice==='Modifier Stop Loss'?'Stop Loss modifié':'Take Profit modifié'}
 else {if(!(price>0&&qty>0)){toast('Renseigne un prix et une quantité valides.');return}if(qty>l.remaining&&choice!=='Ajout de contrats'){toast('La quantité dépasse les contrats encore ouverts.');return}if(choice==='Prise partielle'&&qty>=l.remaining){toast('Pour clôturer tous les contrats, utilise « Clôture totale ».');return}if(choice==='Ajout de contrats'){ev.type='add';ev.price=price;ev.qty=qty;ev.label='Ajout de contrats'}else if(choice==='Prise partielle'){ev.type='partial';ev.price=price;ev.qty=qty;ev.label='Prise partielle'}else if(choice==='Clôture totale'){ev.type='exit';ev.price=price;ev.qty=qty;ev.reason=form.querySelector('[name=eventReason]').value;ev.label=ev.reason}}
 t.events=[...(t.events||[]),ev];tradeLedger(t);t.updatedAt=ev.at;t.audit=[...(t.audit||[]),{field:ev.label,from:'',to:ev.price??'BE',at:ev.at}];
 save();closeModal(true);renderTrading();renderHome();openTradeDetail(id);toast('Événement enregistré · position recalculée');
}
function fileToData(f){return new Promise((res,rej)=>{let r=new FileReader();r.onload=()=>{let img=new Image();img.onload=()=>{let scale=Math.min(1,1400/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);c.getContext('2d').drawImage(img,0,0,c.width,c.height);res({name:f.name,data:c.toDataURL('image/jpeg',.78)})};img.onerror=()=>res({name:f.name,data:r.result});img.src=r.result};r.onerror=rej;r.readAsDataURL(f)})}
$('modalForm').addEventListener('submit',e=>{e.preventDefault();if(modalMode==='trade')saveTrade(e.target);else if(modalMode==='tradeEvent')saveTradeEvent(e.target);else if(modalMode==='risk')saveRisk(e.target);else if(modalMode==='tradeExport')runTradeExport(e.target);else if(modalMode==='tradeLogExport')runTradeLogExport(e.target);else if(modalMode==='btExport')runBacktestExport(e.target)});

function openTradeDetail(id){
 const t=state.trades.find(x=>x.id===id);if(!t)return;const l=tradeLedger(t);
 const account=(state.risks.find(r=>r.id===t.riskId)||{}).name||'—';
 const positive=l.realized>0,negative=l.realized<0,resultClass=positive?'positive':negative?'negative':'neutral';
 const pnl=(l.realized>0?'+':'')+fmt(l.realized)+' $';
 const resultR=t.resultR===''||t.resultR==null?'—':(Number(t.resultR)>0?'+':'')+fmt(t.resultR)+' R';
 const status=l.remaining>0?'POSITION EN COURS':'POSITION CLÔTURÉE';
 const images=(t.images||[]).map((x,i)=>`<button type="button" class="trade-detail-thumb" data-trade-image="${i}"><img src="${x.data}" alt="${esc(x.name||'Capture TradingView')}"></button>`).join('');
 const item=(label,value,isPrice=false)=>`<div class="trade-detail-data"><span>${label}</span><strong>${esc(isPrice?formatInstrumentPrice(value,t.instrument):(value??'—'))}</strong></div>`;
 const auditEvents=t.events||[],auditPv=tradeSpecFor(t.instrument).pointValue,auditDir=t.direction==='Short'?-1:1;let auditRemaining=0,auditAvg=0;const eventRows=auditEvents.map(ev=>{const q=Number(ev.qty||0),p=Number(ev.price||0);let eventPnl=null;if(ev.type==='entry'){auditRemaining=q;auditAvg=p}else if(ev.type==='add'&&q>0&&p>0){auditAvg=((auditAvg*auditRemaining)+(p*q))/(auditRemaining+q);auditRemaining+=q}else if((ev.type==='partial'||ev.type==='exit')&&q>0&&p>0&&auditRemaining>0){const closed=Math.min(q,auditRemaining);eventPnl=(p-auditAvg)*auditDir*closed*auditPv;auditRemaining-=closed;if(auditRemaining===0)auditAvg=0}const pnlLabel=eventPnl===null?'':`<em class="trade-audit-pnl ${eventPnl>=0?'positive':'negative'}">${eventPnl>0?'+':''}${fmt(eventPnl)} $</em>`;return `<div class="trade-audit-row"><span>${new Date(ev.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</span><b>${esc(ev.label||ev.type)} ${ev.qty?'· '+ev.qty+' contrat(s)':''} ${ev.price?'· '+formatInstrumentPrice(ev.price,t.instrument):''}</b>${pnlLabel}</div>`}).join('')||'<p class="trade-detail-muted">Aucun événement enregistré.</p>';
 const context=[t.bias?{label:'Biais',value:t.bias}:null,t.market?{label:'État du marché',value:t.market}:null].filter(Boolean).map(x=>`<li><b>${x.label} :</b> ${esc(x.value)}</li>`).join('');
 const confluenceList=(t.confluences||[]).map(x=>`<li>${esc(x)}</li>`).join(''),errorList=(t.errors||[]).map(x=>`<li>${esc(x)}</li>`).join('');
 const html=`<article class="trade-detail">
 <header class="trade-detail-hero"><div class="trade-detail-date">${esc(t.date||'')} · ${esc(t.time||'')}</div><div class="trade-detail-instrument"><h2>${esc(t.instrument||'—')}</h2>${directionBadge(t.direction)}</div><div class="trade-detail-subline">${esc(t.session||'Session non renseignée')}${t.timeframe?' · '+esc(t.timeframe):''}</div>
 <div class="trade-detail-results ${resultClass}"><div><span>P&amp;L réalisé</span><strong>${pnl}</strong></div><div><span>Résultat final</span><strong>${resultR}</strong></div></div></header>
 <section class="trade-detail-section"><div class="trade-detail-section-head"><h3>Exécution</h3></div><div class="trade-detail-grid">
 ${item('Entrée',t.initialEntry||t.entry,true)}${item('Stop Loss',l.stop||'—',true)}${item('Take Profit',l.target||'—',true)}${item('Contrats',t.initialQty||t.qty)}
 </div></section>
 <details class="trade-detail-history"><summary>Historique du trade · ${(t.events||[]).length}</summary><div class="trade-detail-history-list">${eventRows}</div></details>


 ${context?`<section class="trade-detail-section"><h3>Contexte de marché</h3><ul class="trade-detail-list">${context}</ul></section>`:''}
 ${confluenceList?`<section class="trade-detail-section"><h3>Confluences</h3><ul class="trade-detail-list">${confluenceList}</ul></section>`:''}
 ${errorList?`<section class="trade-detail-section"><h3>Erreurs</h3><ul class="trade-detail-list">${errorList}</ul></section>`:''}
 ${t.notes?`<section class="trade-detail-section"><h3>Note personnelle</h3><p>${esc(t.notes)}</p></section>`:''}
 ${images?`<section class="trade-detail-section"><h3>Graphiques</h3><div class="trade-detail-gallery">${images}</div></section>`:''}
 <footer class="trade-detail-actions">${l.remaining>0?'<button class="btn primary" type="button" id="updateTradeEvent">Mettre à jour la position</button>':''}<button class="btn primary" type="button" id="editTrade">Modifier les notes</button><button class="btn" type="button" id="moveToBacktest">Déplacer vers Backtest</button><button class="btn danger" type="button" id="deleteTrade" style="background-color:#c62836!important;border:1px solid #c62836!important;color:#ffffff!important">Supprimer</button></footer>
 </article>`;
 showModal('Fiche du trade',html,'detail');
 $('modalFields').querySelector('#updateTradeEvent')?.addEventListener('click',()=>openTradeEventForm(id));
 $('modalFields').querySelector('#editTrade').onclick=()=>openTradeForm(t);
 $('modalFields').querySelector('#moveToBacktest').onclick=()=>moveTradeToBacktest(id);
 $('modalFields').querySelector('#deleteTrade').onclick=()=>{if(confirm('Supprimer cette position ?')){state.trades=state.trades.filter(x=>x.id!==id);state.realRefs=state.realRefs.filter(x=>x.sourceId!==id);state.deletedTradeIds=[...new Set([...(state.deletedTradeIds||[]),id])];save();closeModal();renderTrading();renderHome();syncDeletionToCloud()}};
 $('modalFields').querySelectorAll('[data-trade-image]').forEach(btn=>btn.onclick=()=>{const im=t.images[Number(btn.dataset.tradeImage)];if(im?.data){$('tdLightboxImage').src=im.data;$('tdLightboxCaption').textContent=im.name||'Capture du trade';$('tdLightbox').classList.add('open');document.body.style.overflow='hidden'}});
}
function moveTradeToBacktest(id){const t=state.trades.find(x=>x.id===id);if(!t)return;if(!confirm('Déplacer cette fiche du journal Trading vers Backtest ? Elle sera retirée des statistiques réelles.'))return;const moved={...t,id:uid(),sourceTradeId:id,source:'Converti depuis Trading',status:'taken',resultR:t.resultR||'',images:t.images||[],audit:[...(t.audit||[]),{field:'Conversion Trading → Backtest',from:'Trading',to:'Backtest',at:new Date().toISOString()}]};state.opportunities.push(moved);state.trades=state.trades.filter(x=>x.id!==id);state.realRefs=state.realRefs.filter(x=>x.sourceId!==id);save();closeModal();renderUnifiedJournal();renderCalendar();renderHome();toast('Fiche déplacée dans Backtest')}

let selectedTradeLogMonth='all';
function getTradeLogRows(){return state.trades.filter(t=>selectedTradeLogMonth==='all'||(t.date||'').startsWith(selectedTradeLogMonth)).slice().sort((a,b)=>((b.date||'')+(b.time||'')).localeCompare((a.date||'')+(a.time||'')))}
function tradeLogExportRecords(rows){const riskName=id=>state.risks.find(r=>r.id===id)?.name||'';return rows.map(t=>({date:t.date||'',time:t.time||'',instrument:t.instrument||'',direction:t.direction||'',session:t.session||'',riskProfile:riskName(t.riskId),bias:t.bias||'',marketState:t.market||'',timeframe:t.timeframe||'',status:t.status||((t.resultR===''||t.resultR==null)?'Ouvert':'Fermé'),hasStop:t.hasStop?'Oui':'Non',entry:t.entry??'',stopLoss:t.stop??'',riskUsd:t.riskUsd??'',takeProfit:t.target??'',finalExit:t.finalExitPrice||t.earlyExitPrice||t.closePrice||'',contracts:t.qty??'',partialTakeProfit:t.hasPartial?'Oui':'Non',partialPrice:t.partialPrice??'',partialQty:t.partialQty??'',earlyClose:t.earlyClose?'Oui':'Non',earlyExitPrice:t.earlyExitPrice??'',breakEven:t.movedToBE?'Oui':'Non',breakEvenPrice:t.bePrice??'',pnlUsd:t.pnl??'',resultR:t.resultR??'',errors:(Array.isArray(t.errors)?t.errors:(t.error&&t.error!=='Aucune'?[t.error]:[])).join(' | '),confluences:(t.confluences||[]).join(' | '),notes:t.notes||'',chartUrl:t.chartUrl||'',screenshots:(t.images||[]).map(x=>x.name||'Capture').join(' | ')}))}
function xmlEscape(v){return String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')}
function openTradeLogExport(){const rows=getTradeLogRows();if(!rows.length){toast('Aucun trade à exporter');return}const period=selectedTradeLogMonth==='all'?'tout l’historique':new Date(selectedTradeLogMonth+'-01T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});showModal('Exporter le journal',`<div class="form-grid">${select('tradeLogFormat','Format d’export',['CSV','Excel (XML)','JSON','PDF'], 'CSV',true)}<p class="muted full" style="font-size:12px;margin:0">Période : <b>${esc(period)}</b> · ${rows.length} trade(s). Les exports contiennent les champs du journal ; le JSON conserve également les données détaillées et les captures enregistrées.</p></div>`,'tradeLogExport');$('modalForm').querySelector('button[type=submit]').textContent='Exporter';}
function buildReadableJournalPdf(title,period,records,base){
 const w=window.open('','_blank');if(!w){toast('Autorise les fenêtres contextuelles pour créer le PDF');return false}
 const labels={date:'Date',time:'Heure',instrument:'Instrument',direction:'Sens',session:'Session',riskProfile:'Profil de risque',bias:'Biais du marché',marketState:'État du marché',market:'État du marché',timeframe:'Timeframe',status:'Statut',hasStop:'Stop Loss utilisé',entry:'Prix d’entrée',stop:'Stop Loss',stopLoss:'Stop Loss',riskUsd:'Risque ($)',target:'Take Profit',takeProfit:'Take Profit',finalExit:'Prix de sortie finale',finalExitPrice:'Prix de sortie finale',closePrice:'Prix de clôture',earlyExitPrice:'Sortie anticipée',contracts:'Contrats',qty:'Quantité / contrats',partialTakeProfit:'TP partiel',partialPrice:'Prix TP partiel',partialQty:'Quantité TP partiel',earlyClose:'Clôture anticipée',breakEven:'Stop déplacé au break-even',breakEvenPrice:'Prix break-even',pnlUsd:'P&L réalisé ($)',pnl:'P&L réalisé ($)',resultR:'Résultat final (R)',errors:'Erreurs',error:'Erreur',confluences:'Confluences',notes:'Notes personnelles',chartUrl:'Lien graphique',screenshots:'Captures',images:'Captures',setup:'Configuration testée',reason:'Observation',riskId:'Profil de risque',marketFilter:'Filtre marché',weekdayFilter:'Jour testé',newsFilter:'Filtre actualités',period:'Période testée',versionLabel:'Version testée',rulesSnapshot:'Règles utilisées'};
 const value=function(key,raw){if(raw===undefined||raw===null||raw==='')return '';let v=raw;if((key==='images'||key==='screenshots')&&typeof v==='string'){try{const a=JSON.parse(v);v=Array.isArray(a)?a.map(x=>x&&x.name||'Capture').join(', '):v}catch(e){}}else if(typeof v==='object'){v=Array.isArray(v)?v.join(', '):JSON.stringify(v)}const str=String(v);if(/^data:image\//i.test(str))return 'Capture jointe dans le JSON';return str};
 const cards=records.map(function(r,index){const preferred=['date','time','instrument','direction','session','resultR','pnlUsd','pnl'];const keys=Object.keys(r).filter(function(k){return !['id','riskId','images','data'].includes(k)&&value(k,r[k])!==''});keys.sort(function(a,b){const ai=preferred.indexOf(a),bi=preferred.indexOf(b);return(ai<0?99:ai)-(bi<0?99:bi)});const heading=[r.instrument||'Position',r.direction||'',r.resultR!==undefined&&r.resultR!==''?(Number(r.resultR)>0?'+':'')+r.resultR+' R':''].filter(Boolean).join(' · ');return '<article class="trade"><header><div><h2>'+xmlEscape(heading||('Position '+(index+1)))+'</h2><p>'+xmlEscape([r.date,r.time].filter(Boolean).join(' · '))+'</p></div><b>#'+(index+1)+'</b></header><div class="grid">'+keys.map(function(k){const label=labels[k]||k.replace(/([A-Z])/g,' $1').replace(/^./,function(x){return x.toUpperCase()});return '<div class="field"><small>'+xmlEscape(label)+'</small><div>'+xmlEscape(value(k,r[k]))+'</div></div>'}).join('')+'</div></article>'}).join('');
 w.document.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+xmlEscape(base)+'</title><style>@page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}body{font:10pt -apple-system,BlinkMacSystemFont,Arial,sans-serif;color:#17212b;margin:0}h1{font-size:20pt;margin:0 0 5px}body>main>p{font-size:9pt;color:#586572;margin:0 0 18px}.trade{border:1px solid #cbd4da;border-radius:9px;padding:12px;margin:0 0 12px;break-inside:avoid;page-break-inside:avoid}.trade header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #dce2e6;padding-bottom:8px;margin-bottom:9px}.trade h2{font-size:13pt;margin:0 0 3px}.trade header p{font-size:9pt;color:#64727d;margin:0}.trade header b{font-size:9pt;color:#64727d}.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 14px}.field{min-width:0;overflow-wrap:anywhere}.field small{display:block;color:#64727d;font-size:7.5pt;text-transform:uppercase;letter-spacing:.04em;margin-bottom:2px}.field div{font-size:9pt;line-height:1.35;white-space:pre-wrap;overflow-wrap:anywhere}@media print{.trade{break-inside:avoid;page-break-inside:avoid}}</style></head><body><main><h1>'+xmlEscape(title)+'</h1><p>'+xmlEscape(period)+' · '+records.length+' position(s) · Généré le '+new Date().toLocaleString('fr-FR')+'</p>'+cards+'</main></body></html>');
 w.document.close();setTimeout(function(){w.focus();w.print()},450);return true
}
function runTradeLogExport(form){const rows=getTradeLogRows();if(!rows.length){toast('Aucun trade à exporter');return}const records=tradeLogExportRecords(rows),suffix=selectedTradeLogMonth==='all'?'tout':selectedTradeLogMonth,base='tradedesk-journal-'+suffix,format=new FormData(form).get('tradeLogFormat');closeModal();if(format==='CSV'){const keys=Object.keys(records[0]),csv='\uFEFF'+[keys.join(';'),...records.map(r=>keys.map(k=>{const v=String(r[k]??'');return '"'+v.replace(/"/g,'""')+'"'}).join(';'))].join('\r\n');download(csv,base+'.csv','text/csv;charset=utf-8');toast('Export CSV prêt');return}if(format==='Excel (XML)'){const keys=Object.keys(records[0]),xml='<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Journal"><Table>'+[keys,...records.map(r=>keys.map(k=>r[k]))].map(row=>'<Row>'+row.map(v=>{const n=typeof v==='number'||(String(v).trim()!==''&&Number.isFinite(Number(v))&&/^-?\d+(?:[.,]\d+)?$/.test(String(v)));return '<Cell><Data ss:Type="'+(n?'Number':'String')+'">'+xmlEscape(n?String(v).replace(',','.'):v)+'</Data></Cell>'}).join('')+'</Row>').join('')+'</Table></Worksheet></Workbook>';download(xml,base+'.xml','application/vnd.ms-excel;charset=utf-8');toast('Fichier Excel compatible prêt');return}if(format==='JSON'){download(JSON.stringify({app:'TradeDesk',version:8,exportedAt:new Date().toISOString(),period:selectedTradeLogMonth,trades:rows},null,2),base+'.json','application/json');toast('Export JSON prêt');return}if(format==='PDF'){buildReadableJournalPdf('TradeDesk — Journal de trading',selectedTradeLogMonth==='all'?'Tout l’historique':selectedTradeLogMonth,records,base);return}}
$('exportTradeLog').onclick=openTradeLogExport;
function renderTradeLog(){
 const months=[...new Set(state.trades.map(t=>(t.date||'').slice(0,7)).filter(x=>/^\d{4}-\d{2}$/.test(x)))].sort().reverse();
 if(selectedTradeLogMonth!=='all'&&!months.includes(selectedTradeLogMonth))selectedTradeLogMonth='all';
 const label=m=>{const [y,mo]=m.split('-').map(Number);return new Date(y,mo-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'})};
 const monthSelect=$('tradeLogMonthSelect');if(monthSelect){monthSelect.innerHTML='<option value="all">Tous</option>'+months.map(m=>`<option value="${m}">${esc(label(m))}</option>`).join('');monthSelect.value=selectedTradeLogMonth}
 const rows=getTradeLogRows();
 $('tradeLogMeta').textContent=rows.length+` trade${rows.length>1?'s':''} · `+(selectedTradeLogMonth==='all'?'Tout l’historique':label(selectedTradeLogMonth));
 const val=v=>v===undefined||v===null||v===''?'—':esc(String(v));const price=v=>v===undefined||v===null||v===''?'—':esc(fmt(v,2));const riskName=id=>state.risks.find(r=>r.id===id)?.name||'—';
 $('tradeLogBody').innerHTML=rows.map(t=>{const errors=Array.isArray(t.errors)?t.errors:(t.error&&t.error!=='Aucune'?[t.error]:[]),exit=t.finalExitPrice||t.earlyExitPrice||t.closePrice||'',partial=t.hasPartial?`${price(t.partialPrice)} × ${val(t.partialQty)}`:'—',be=t.movedToBE?'Oui'+(t.bePrice?' · '+price(t.bePrice):''):'Non';return `<tr data-log-trade="${t.id}"><td>${val(t.date)}</td><td>${val(t.time)}</td><td>${val(t.instrument)}</td><td>${val(t.direction)}</td><td>${val(t.session)}</td><td>${esc(riskName(t.riskId))}</td><td>${val(t.bias)}</td><td>${val(t.market)}</td><td>${val(t.timeframe)}</td><td>${val(t.status||((t.resultR===''||t.resultR==null)?'Ouvert':'Fermé'))}</td><td>${t.hasStop?'Oui':'Non'}</td><td>${price(t.entry)}</td><td>${price(t.stop)}</td><td>${price(t.riskUsd)}</td><td>${price(t.target)}</td><td>${price(exit)}</td><td>${val(t.qty)}</td><td>${partial}</td><td>${t.earlyClose?'Oui':'Non'}</td><td>${be}</td><td>${price(t.pnl)}</td><td class="${Number(t.resultR)>0?'positive':Number(t.resultR)<0?'negative':''}">${t.resultR===''||t.resultR==null?'—':(Number(t.resultR)>0?'+':'')+fmt(t.resultR,2)+'R'}</td><td>${errors.length?esc(errors.join(', ')):'—'}</td><td>${(t.confluences||[]).length?esc(t.confluences.join(', ')):'—'}</td><td class="trade-log-notes">${val(t.notes)}</td><td>${(t.images||[]).length}</td><td>${t.chartUrl?`<a href="${esc(t.chartUrl)}" target="_blank" rel="noopener">Ouvrir ↗</a>`:'—'}</td></tr>`}).join('')||'<tr><td colspan="27" class="trade-log-empty">Aucun trade pour ce mois.</td></tr>';
 $('tradeLogMonthSelect').onchange=e=>{selectedTradeLogMonth=e.target.value;renderTradeLog()};$('tradeLogBody').querySelectorAll('[data-log-trade]').forEach(row=>row.onclick=()=>openTradeDetail(row.dataset.logTrade));$('tradeLogBody').querySelectorAll('a').forEach(a=>a.addEventListener('click',e=>e.stopPropagation()));
}
$('openTradeLog').onclick=()=>nav('trade-log');$('backToTrading').onclick=()=>nav('trading');
async function resetTradingData(){
 if(!currentUser||!supabaseClient||!cloudWriteAllowed){toast('Connecte-toi au cloud et attends la synchronisation avant de réinitialiser.');return}
 if(!confirm('Réinitialiser les données de trading fictives sur cet appareil ET dans le cloud ? Les trades, backtests, campagnes, références et reviews seront supprimés. Tes paramètres, instruments et bibliothèques seront conservés. Cette action est irréversible.'))return;
 const b=$('resetTradingData');if(b){b.disabled=true;b.textContent='Réinitialisation…'}
 try{
  state.trades=[];state.opportunities=[];state.campaigns=[];state.realRefs=[];state.days={};state.risks=[];
  localDataCorrupt=false;cloudClearAuthorized=true;localStorage.setItem(CLOUD_CLEAR_PENDING_KEY,'1');
  if(!save())throw new Error('Enregistrement local impossible.');
  cloudDirty=true;await withTimeout(syncToCloud(),20000,'Envoi de la réinitialisation trop long');
  if(cloudDirty)throw new Error('Le cloud n’a pas confirmé la suppression. Les données locales restent vides et la demande sera conservée pour réessayer.');
  renderAll();renderSettings();
  const status=$('resetTradingDataStatus');if(status)status.textContent='Données de trading réinitialisées sur cet appareil et dans le cloud.';
  toast('Réinitialisation cloud confirmée');
 }catch(e){
  const status=$('resetTradingDataStatus');if(status)status.textContent='Échec : '+(e?.message||'erreur inconnue');
  setCloudStatus('Cloud : suppression non confirmée',false);toast('Suppression cloud non confirmée. Ne recharge pas la page avant de vérifier.');
 }finally{if(b){b.disabled=false;b.textContent='Réinitialiser les données de trading'}}
}
function openLegacyBacktestInUnifiedForm(o){
 const exit=o.btOutcome==='SL touché'?(o.movedToBE?o.entry:o.stop):o.btOutcome==='Sortie manuelle'?(o.btExitPrice??o.finalExitPrice):(o.target||o.btExitPrice||o.finalExitPrice);
 const mapped={...o,journalSource:'backtest',finalExitPrice:exit??'',notes:o.reason||o.notes||'',initialEntry:o.entry,qty:o.qty||1};
 openTradeForm(mapped,'backtest');
}
function renderBacktestLog(){
 const months=[...new Set(state.opportunities.filter(o=>o.status!=='refused').map(o=>(o.date||'').slice(0,7)).filter(x=>/^\d{4}-\d{2}$/.test(x)))].sort().reverse();
 if(selectedBacktestMonth!=='all'&&!months.includes(selectedBacktestMonth))selectedBacktestMonth='all';
 const label=m=>{const [y,mo]=m.split('-').map(Number);return new Date(y,mo-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'})};
 const select=$('btLogMonthSelect');if(select){select.innerHTML='<option value="all">Tous les mois</option>'+months.map(m=>'<option value="'+m+'">'+esc(label(m))+'</option>').join('');select.value=selectedBacktestMonth}
 const rows=state.opportunities.filter(o=>o.status!=='refused'&&(selectedBacktestMonth==='all'||(o.date||'').startsWith(selectedBacktestMonth))).slice().sort((a,b)=>((b.date||'')+' '+(b.time||'')).localeCompare((a.date||'')+' '+(a.time||'')));
 $('btLogMeta').textContent=rows.length+' backtest'+(rows.length>1?'s':'')+' · '+(selectedBacktestMonth==='all'?'Tout l’historique':label(selectedBacktestMonth));
 const val=v=>v===undefined||v===null||v===''?'—':esc(String(v));
 const price=v=>v===undefined||v===null||v===''?'—':esc(fmt(v,2));
 const riskName=id=>state.risks.find(r=>r.id===id)?.name||'—';
 $('btLogBody').innerHTML=rows.map(o=>{const errors=Array.isArray(o.errors)?o.errors:(o.error&&o.error!=='Aucune'?[o.error]:[]),partial=o.hasPartial?price(o.partialPrice)+' × '+val(o.partialQty):'—',be=o.movedToBE?'Oui':'Non',exit=o.btOutcome||'TP atteint';return '<tr data-bt-log="'+esc(o.id)+'"><td>'+val(o.date)+'</td><td>'+val(o.time)+'</td><td>'+val(o.instrument)+'</td><td>'+val(o.direction)+'</td><td>'+val(o.session)+'</td><td>'+esc(riskName(o.riskId))+'</td><td>'+val(o.bias)+'</td><td>'+val(o.market)+'</td><td>'+val(o.timeframe)+'</td><td>'+(o.hasStop?'Oui':'Non')+'</td><td>'+price(o.entry)+'</td><td>'+price(o.stop)+'</td><td>'+price(o.riskUsd)+'</td><td>'+price(o.target)+'</td><td>'+val(o.qty)+'</td><td>'+(o.hasPartial?'Oui':'Non')+'</td><td>'+price(o.partialPrice)+'</td><td>'+val(o.partialQty)+'</td><td>'+(o.earlyClose?'Oui':'Non')+'</td><td>'+price(o.earlyExitPrice)+'</td><td>'+be+'</td><td>'+price(o.bePrice)+'</td><td>'+esc(exit)+'</td><td>'+price(o.btExitPrice)+'</td><td class="'+(Number(o.resultR)>0?'positive':Number(o.resultR)<0?'negative':'')+'">'+(o.resultR===''||o.resultR==null?'—':(Number(o.resultR)>0?'+':'')+fmt(o.resultR,2)+'R')+'</td><td>'+(errors.length?esc(errors.join(', ')):'—')+'</td><td>'+((o.confluences||[]).length?esc(o.confluences.join(', ')):'—')+'</td><td class="trade-log-notes">'+val(o.reason)+'</td><td>'+((o.images||[]).length)+'</td><td>'+(o.chartUrl?'<a href="'+esc(o.chartUrl)+'" target="_blank" rel="noopener">Ouvrir ↗</a>':'—')+'</td></tr>'}).join('')||'<tr><td colspan="30" class="trade-log-empty">Aucun backtest pour ce mois.</td></tr>';
 $('btLogBody').querySelectorAll('[data-bt-log]').forEach(row=>row.onclick=()=>{const o=state.opportunities.find(x=>x.id===row.dataset.btLog);if(o)openBacktestDetail(o)});
 $('btLogBody').querySelectorAll('a').forEach(a=>a.addEventListener('click',e=>e.stopPropagation()));
}
$('openBacktestLog').onclick=()=>nav('backtest-log');$('backToBacktest').onclick=()=>nav('backtest');$('exportBacktestLog').onclick=openBacktestExport;
function renderBacktest(){
 const all=state.opportunities.filter(o=>o.status!=='refused');
 const months=[...new Set(all.map(o=>(o.date||'').slice(0,7)).filter(x=>/^\d{4}-\d{2}$/.test(x)))].sort().reverse();const monthEl=$('btMonthSelect');if(monthEl){if(monthEl.value!=='all'&&!months.includes(monthEl.value))monthEl.value='all';monthEl.innerHTML='<option value="all">Tous</option>'+months.map(m=>{const [y,n]=m.split('-');return `<option value="${m}">${esc(new Date(Number(y),Number(n)-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'}))}</option>`}).join('');monthEl.value=selectedBacktestMonth}
 const cut=dateCut($('btPeriod')?.value||''),inst=$('btInstrumentFilter')?.value||'',sess=$('btSessionFilter')?.value||'',q=($('btSearch')?.value||'').toLowerCase();
 const instruments=[...new Set(all.map(x=>x.instrument).filter(Boolean))].sort();
 const instEl=$('btInstrumentFilter');if(instEl){const keep=instEl.value;instEl.innerHTML='<option value="">Tous les instruments</option>'+instruments.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');instEl.value=keep}
 const rows=all.filter(o=>(selectedBacktestMonth==='all'||(o.date||'').startsWith(selectedBacktestMonth))&&(!cut||o.date>=cut)&&(!inst||o.instrument===inst)&&(!sess||o.session===sess)&&(!q||`${o.instrument} ${o.session} ${o.reason}`.toLowerCase().includes(q))).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 const z=stats(rows),totalR=closedTrades(rows).reduce((sum,o)=>sum+Number(o.resultR||0),0);$('btWinrate').textContent=z.win===null?'—':fmt(z.win,0)+'%';$('btPF').textContent=z.pf===null?'—':z.pf==='∞'?'∞':fmt(z.pf,2);$('btExpectancy').textContent=z.exp===null?'—':(z.exp>0?'+':'')+fmt(z.exp,2)+'R';$('btCumulative').textContent=closedTrades(rows).length?(totalR>0?'+':'')+fmt(totalR,2)+'R':'—';const ring=$('btWinRing')?.querySelector('.ring-progress');if(ring){const c=2*Math.PI*20;ring.style.strokeDasharray=String(c);ring.style.strokeDashoffset=z.win===null?String(c):String(c*(1-Math.max(0,Math.min(100,z.win))/100));ring.style.stroke=z.win===null?'#c9cfc8':z.win>=50?'#39865c':'#c85b5b'}
 const tone=(id,mark,v)=>{const e=$(id),m=$(mark),t=v===null?'neutral':v<0?'negative':v>0?'positive':'neutral';if(e)e.classList.toggle('negative',t==='negative');if(e)e.classList.toggle('positive',t==='positive');if(m)m.className='metric-mark '+t};tone('btPF','btPFMark',z.pf==='∞'?2:z.pf);tone('btExpectancy','btExpMark',z.exp);tone('btCumulative','btCumulativeMark',closedTrades(rows).length?totalR:null);
 const groups=new Map();rows.forEach(o=>{const k=(o.date||'').slice(0,7)||'date-inconnue';if(!groups.has(k))groups.set(k,[]);groups.get(k).push(o)});
 const label=k=>{if(k==='date-inconnue')return'Date non renseignée';const [y,m]=k.split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'})};
 const card=o=>{const cls=Number(o.resultR)>0?'positive':Number(o.resultR)<0?'negative':'';const result=o.resultR===''||o.resultR==null?'—':(Number(o.resultR)>0?'+':'')+fmt(o.resultR)+' R';const account=state.risks.find(r=>r.id===o.riskId)?.name||'Profil non précisé';const exit=o.earlyClose?o.earlyExitPrice:o.btOutcome==='Sortie manuelle'?o.btExitPrice:o.btOutcome==='SL touché'?(o.movedToBE?o.bePrice:o.stop):o.target;const price=v=>formatInstrumentPrice(v,o.instrument);const qty=o.qty!==undefined&&o.qty!==null&&o.qty!==''?' · '+esc(String(o.qty))+' contrat(s)':'';return `<button class="trade-card" type="button" data-view-opp="${o.id}"><span class="trade-card-top"><span class="trade-card-heading"><span class="trade-card-instrument">${esc(o.instrument||'—')} ${directionBadge(o.direction)}</span><span class="trade-card-date">${esc(o.date||'—')}${o.time?' · '+esc(o.time):''}</span></span><span class="trade-card-result ${cls}">${result}</span></span><span class="trade-card-levels"><span><small>Entrée</small><strong>${price(o.entry)}</strong></span><span><small>Stop</small><strong>${price(o.stop)}</strong></span><span><small>Sortie finale</small><strong>${price(exit)}</strong></span></span><span class="trade-card-bottom"><span>${esc(o.session||'Session —')}${qty} · ${esc(account)}</span><span class="trade-card-open">Détails →</span></span></button>`};
 const current=today().slice(0,7);$('opportunityTable').innerHTML=rows.length?`<div class="trade-month-list">${[...groups.entries()].sort((a,b)=>b[0].localeCompare(a[0])).map(([k,v])=>{const st=stats(v),sum=v.reduce((a,x)=>a+Number(x.resultR||0),0),cls=sum>0?'positive':sum<0?'negative':'',open=k===current||(!groups.has(current)&&k===[...groups.keys()].sort().reverse()[0]);return `<details class="trade-month" ${open?'open':''}><summary><span class="trade-month-name">${esc(label(k))}</span><span class="trade-month-meta"><span>${v.length} position${v.length>1?'s':''}</span><span>${st.win===null?'—':fmt(st.win,0)+'%'} WR</span><strong class="${cls}">${sum>0?'+':''}${fmt(sum,2)}R</strong></span></summary><div class="trade-month-content">${v.map(card).join('')}</div></details>`}).join('')}</div>`:'<div class="empty">Aucune position ne correspond à ces filtres.</div>';
 bindOppActions();
}
$('btMonthSelect')?.addEventListener('change',e=>{selectedBacktestMonth=e.target.value;renderBacktest()});$('btLogMonthSelect')?.addEventListener('change',e=>{selectedBacktestMonth=e.target.value;renderBacktestLog()});['btPeriod','btInstrumentFilter','btSessionFilter','btSearch'].forEach(id=>$(id)?.addEventListener('input',renderBacktest));
function openUnifiedBacktestEdit(o){
 if(!o)return;
 const exit=o.finalExitPrice??o.btExitPrice??(o.btOutcome==='SL touché'?(o.movedToBE?o.entry:o.stop):o.btOutcome==='Sortie manuelle'?(o.btExitPrice??o.finalExitPrice):(o.target||o.btExitPrice||o.finalExitPrice));
 const mapped={...o,journalSource:'backtest',finalExitPrice:exit??'',notes:o.reason||o.notes||'',initialEntry:o.entry,qty:o.qty||1,hasStop:o.hasStop??!!(o.stop||o.currentStop),images:o.images||[],chartUrl:o.chartUrl||''};
 openTradeForm(mapped,'backtest');
}
function openBacktestDetail(o){
 if(!o)return;
  const profile=state.risks.find(r=>r.id===o.riskId);
  const result=o.resultR===''||o.resultR==null?'—':`${Number(o.resultR)>0?'+':''}${fmt(o.resultR)} R`;
  const resultClass=Number(o.resultR)>0?'positive':Number(o.resultR)<0?'negative':'neutral';
  const images=(o.images||[]).map((x,i)=>`<button type="button" class="trade-detail-thumb" data-opp-image="${i}" aria-label="Agrandir la capture ${i+1}"><img src="${x.data}" alt="${esc(x.name||'Capture du backtest')}"></button>`).join('');
  const item=(label,value,isPrice=false)=>`<div class="trade-detail-data"><span>${label}</span><strong>${esc(isPrice?formatInstrumentPrice(value,o.instrument):(value||'—'))}</strong></div>`;
  const html=`<article class="trade-detail">
   <header class="trade-detail-hero">
    <div class="trade-detail-date">${esc(o.date||'')}${o.time?' · '+esc(o.time):''}</div>
    <div class="trade-detail-instrument"><h2>${esc(o.instrument||'—')}</h2>${directionBadge(o.direction)}</div>
    <div class="trade-detail-subline">${esc(o.session||'Session non renseignée')}</div>
    <div class="trade-detail-results ${resultClass}"><div><span>Résultat du backtest</span><strong>${result}</strong></div></div>
   </header>
   <section class="trade-detail-section"><div class="trade-detail-section-head"><h3>Exécution</h3><span>${esc(o.timeframe||'')}</span></div>
    <div class="trade-detail-grid">${item('Entrée',o.entry,true)}${item('Stop Loss',o.stop,true)}${item('Take Profit',o.target,true)}${item('Profil de backtest',profile?.name||'Profil non précisé')}</div>
   </section>
   ${(o.bias||o.market)?`<section class="trade-detail-section"><h3>Contexte de marché</h3><ul class="trade-detail-list">${o.bias?`<li><b>Biais :</b> ${esc(o.bias)}</li>`:''}${o.market?`<li><b>État :</b> ${esc(o.market)}</li>`:''}</ul></section>`:''}
   ${(o.confluences||[]).length?`<section class="trade-detail-section"><h3>Confluences sélectionnées</h3><ul class="trade-detail-list confluence-detail-list">${o.confluences.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></section>`:''}
   ${o.reason?`<section class="trade-detail-section"><h3>Observation</h3><p>${esc(o.reason)}</p></section>`:''}
   ${o.chartUrl||images?`<section class="trade-detail-section"><div class="trade-detail-section-head"><h3>Graphiques</h3><span>${(o.images||[]).length?`${o.images.length} capture(s)`:''}</span></div>${o.chartUrl?`<a class="trade-detail-link" href="${esc(o.chartUrl)}" target="_blank" rel="noopener">Ouvrir le graphique TradingView ↗</a>`:''}${images?`<div class="trade-detail-gallery">${images}</div>`:''}</section>`:''}
   <footer class="trade-detail-actions"><button class="btn primary" type="button" id="editOpp">Modifier</button><button class="btn" type="button" id="copyOppToTrade">Créer un trade réel à partir de ce backtest</button><button class="btn danger" type="button" id="deleteOpp" style="background-color:#c62836!important;border:1px solid #c62836!important;color:#ffffff!important">Supprimer</button></footer>
  </article>`;
  showModal('Fiche du backtest',html,'detail');
  $('modalFields').querySelector('#deleteOpp').onclick=()=>{if(confirm('Supprimer cette position de backtest ?')){state.opportunities=state.opportunities.filter(x=>x.id!==o.id);state.deletedOpportunityIds=[...new Set([...(state.deletedOpportunityIds||[]),o.id])];save();closeModal();renderUnifiedJournal();renderHome();syncDeletionToCloud()}};
  $('modalFields').querySelector('#editOpp').onclick=()=>openUnifiedBacktestEdit(o);
  $('modalFields').querySelector('#copyOppToTrade').onclick=()=>{if(!confirm('Créer une nouvelle fiche Trading préremplie avec les informations de ce backtest ? Le backtest original sera conservé.'))return;const copy={...o,id:null,date:today(),time:new Date().toTimeString().slice(0,5),status:'Ouvert',pnl:'',resultR:'',riskUsd:'',closePrice:'',hasPartial:false,earlyClose:false,movedToBE:false,partialPrice:'',partialQty:'',earlyExitPrice:'',bePrice:'',images:o.images||[],chartUrl:o.chartUrl||'',confluences:o.confluences||[]};closeModal(true);openTradeForm(copy)};
  $('modalFields').querySelectorAll('[data-opp-image]').forEach(btn=>btn.onclick=()=>{const im=o.images?.[Number(btn.dataset.oppImage)];if(im?.data){$('tdLightboxImage').src=im.data;$('tdLightboxCaption').textContent=im.name||'Capture du backtest';$('tdLightbox').classList.add('open');document.body.style.overflow='hidden'}});
}
function bindOppActions(){
 $('opportunityTable').querySelectorAll('[data-view-opp]').forEach(b=>b.onclick=()=>openBacktestDetail(state.opportunities.find(x=>x.id===b.dataset.viewOpp)));
}
$('newOpportunity').onclick=()=>openOpportunityForm();$('exportBT').onclick=openBacktestExport;
function getBacktestRows(){const all=state.opportunities.filter(o=>o.status!=='refused'),cut=dateCut($('btPeriod')?.value||''),inst=$('btInstrumentFilter')?.value||'',sess=$('btSessionFilter')?.value||'',q=($('btSearch')?.value||'').toLowerCase();return all.filter(o=>(selectedBacktestMonth==='all'||(o.date||'').startsWith(selectedBacktestMonth))&&(!cut||o.date>=cut)&&(!inst||o.instrument===inst)&&(!sess||o.session===sess)&&(!q||`${o.instrument} ${o.session} ${o.reason}`.toLowerCase().includes(q))).slice().sort((a,b)=>(b.date||'').localeCompare(a.date||''))}
function backtestExportRecords(rows){return rows.map(o=>{const out={};Object.keys(o).forEach(k=>{const v=o[k];out[k]=v&&typeof v==='object'?JSON.stringify(v):v??''});out.riskProfile=state.risks.find(r=>r.id===o.riskId)?.name||'';return out})}
function openBacktestExport(){const rows=getBacktestRows();if(!rows.length){toast('Aucun backtest à exporter');return}const period=selectedBacktestMonth==='all'?'Tous les mois':new Date(selectedBacktestMonth+'-01T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'});showModal('Exporter les backtests',`<div class="form-grid">${select('btExportFormat','Format d’export',['CSV','Excel (XML)','JSON','PDF'],'CSV',true)}<p class="muted full" style="font-size:12px;margin:0">Période : <b>${esc(period)}</b> · ${rows.length} backtest(s). Les données d’entraînement restent séparées du journal Trading.</p></div>`,'btExport');$('modalForm').querySelector('button[type=submit]').textContent='Exporter'}
function runBacktestExport(form){const rows=getBacktestRows();if(!rows.length){toast('Aucun backtest à exporter');return}const records=backtestExportRecords(rows),keys=[...new Set(records.flatMap(r=>Object.keys(r)))],suffix=selectedBacktestMonth==='all'?'tout':selectedBacktestMonth,base='tradedesk-backtest-'+suffix,format=new FormData(form).get('btExportFormat');closeModal();if(format==='CSV'){const csv='\\uFEFF'+[keys.join(';'),...records.map(r=>keys.map(k=>{const v=String(r[k]??'');return '"'+v.replace(/"/g,'""')+'"'}).join(';'))].join('\\r\\n');download(csv,base+'.csv','text/csv;charset=utf-8');toast('Export CSV prêt');return}if(format==='Excel (XML)'){const xml='<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Backtests"><Table>'+[keys,...records.map(r=>keys.map(k=>r[k]))].map(row=>'<Row>'+row.map(v=>{const n=typeof v==='number'||(String(v).trim()!==''&&Number.isFinite(Number(v))&&/^-?\\d+(?:[.,]\\d+)?$/.test(String(v)));return '<Cell><Data ss:Type="'+(n?'Number':'String')+'">'+xmlEscape(n?String(v).replace(',','.'):v)+'</Data></Cell>'}).join('')+'</Row>').join('')+'</Table></Worksheet></Workbook>';download(xml,base+'.xml','application/vnd.ms-excel;charset=utf-8');toast('Fichier Excel compatible prêt');return}if(format==='JSON'){download(JSON.stringify({app:'TradeDesk',version:8,type:'backtest',exportedAt:new Date().toISOString(),period:selectedBacktestMonth,backtests:rows},null,2),base+'.json','application/json');toast('Export JSON prêt');return}if(format==='PDF'){buildReadableJournalPdf('TradeDesk — Journal de backtesting',selectedBacktestMonth==='all'?'Tous les mois':new Date(selectedBacktestMonth+'-01T12:00:00').toLocaleDateString('fr-FR',{month:'long',year:'numeric'}),records,base);return}}
$('exportBT').onclick=openBacktestExport;
function openStrategyForm(s=null){let html='<div class="form-grid">'+input('name','Nom de la stratégie',s?.name||'','text',{required:true})+select('instrument','Instrument',state.settings.instruments,s?.instrument||state.settings.instruments[0])+input('version','Version',s?.version||'V1')+select('status','Statut',['En apprentissage','En backtest','Validé','En utilisation','Archivé'],s?.status||'En apprentissage')+select('contextTf','Timeframe contexte',state.settings.timeframes,s?.contextTf||'H4')+select('executionTf','Timeframe exécution',state.settings.timeframes,s?.executionTf||'M15')+textarea('entryRules','Conditions d’entrée',s?.entryRules||'',true)+textarea('exitRules','Conditions de sortie / invalidation',s?.exitRules||'',true)+textarea('description','Description et règles complémentaires',s?.description||'',true)+'</div>';showModal(s?'Modifier la stratégie':'Nouvelle stratégie',html,'strategy',s?.id||null)}
function saveStrategy(f){let o=Object.fromEntries(new FormData(f).entries()),old=state.strategies.find(s=>s.id===editingId);o.id=editingId||uid();if(old){o.versions=old.versions||[];if(old.version!==o.version||old.entryRules!==o.entryRules||old.exitRules!==o.exitRules){o.versions.push({version:old.version,entryRules:old.entryRules,exitRules:old.exitRules,archivedAt:new Date().toISOString()})}}else{o.versions=[];o.familyName=o.name}state.strategies=old?state.strategies.map(s=>s.id===o.id?o:s):[...state.strategies,o];save();closeModal();renderBacktest();toast('Stratégie enregistrée')}
function openCampaignForm(strategyId=null){
 let s=state.strategies.find(x=>x.id===strategyId);
 let html=`<div class="form-grid">
 ${input('name','Nom de la campagne','','text',{required:true})}
 ${select('strategyId','Stratégie',state.strategies.map(x=>x.id+'|'+x.name+' '+x.version),s?s.id+'|'+s.name+' '+s.version:'')}
 ${input('instrument','Instrument',s?.instrument||'MGC')}
 ${input('versionLabel','Version testée',s?.version||'V1')}
 ${input('period','Période historique testée','','text')}
 ${select('status','Statut',['En préparation','En cours','Terminé','À analyser','Validé','Archivé'],'En cours')}
 ${select('sessionFilter','Filtre session',['Toutes','Asian','London','New York'], 'Toutes')}
 ${select('marketFilter','Configuration marché',['Toutes','Tendance haussière','Tendance baissière','Range','Expansion','Compression','Retournement'], 'Toutes')}
 ${select('newsFilter','Annonces économiques',['Sans filtre','Avec annonce importante','Sans annonce importante'],'Sans filtre')}
 ${select('weekdayFilter','Jour de semaine',['Tous','Lundi','Mardi','Mercredi','Jeudi','Vendredi'],'Tous')}
 ${select('minStars','Confluence minimale',['Aucune','1 étoile','2 étoiles','3 étoiles'],'Aucune')}
 ${textarea('rulesSnapshot','Règles exactes utilisées',s?.entryRules||'',true)}
 </div>`;
 showModal('Nouvelle campagne',html,'campaign');
}
function saveCampaign(f){let o=Object.fromEntries(new FormData(f).entries());o.id=uid();o.strategyId=(o.strategyId||'').split('|')[0];o.filters=[o.sessionFilter,o.marketFilter,o.newsFilter,o.weekdayFilter,o.minStars].filter(x=>x&&!['Toutes','Sans filtre','Tous','Aucune'].includes(x)).join(' · ')||'Aucun filtre';state.campaigns.push(o);save();closeModal();renderBacktest();toast('Campagne créée')}
function openOpportunityForm(campaignId='',o=null,quick=false){
 const mapped=o?{...o,journalSource:'backtest',finalExitPrice:o.finalExitPrice??o.btExitPrice??(o.btOutcome==='SL touché'?(o.movedToBE?o.entry:o.stop):o.btOutcome==='Sortie manuelle'?(o.btExitPrice??o.finalExitPrice):(o.target||o.btExitPrice||o.finalExitPrice)),initialEntry:o.entry,closeReason:o.closeReason||o.btOutcome||'TP atteint',finalExitPrice:o.finalExitPrice??o.btExitPrice??(o.btOutcome==='SL touché'?(o.movedToBE?o.entry:o.stop):o.btOutcome==='Sortie manuelle'?(o.btExitPrice??o.finalExitPrice):(o.target||o.btExitPrice||o.finalExitPrice)),qty:o.qty||1,notes:o.reason||o.notes||'',images:o.images||[],chartUrl:o.chartUrl||''}:null;
 openTradeForm(mapped,'backtest');
}


function analyticsRows(sourceOverride=null){
 const source=sourceOverride||$('analyticsSource')?.value||'all',period=$('analyticsPeriod')?.value||'all';
 const realRows=closedTrades(state.trades),backtestRows=state.opportunities.filter(o=>o.status!=='refused'&&o.resultR!==''&&o.resultR!==null&&o.resultR!==undefined&&Number.isFinite(Number(o.resultR)));
 let rows=source==='trading'?realRows:source==='all'?[...realRows,...backtestRows]:backtestRows;
 const now=today();let cut='';if(period==='30'||period==='90'){const d=new Date();d.setDate(d.getDate()-Number(period)+1);cut=d.toLocaleDateString('en-CA')}else if(period==='year')cut=now.slice(0,4)+'-01-01';
 if(cut)rows=rows.filter(x=>(x.date||'')>=cut&&(x.date||'')<=now);
 return rows.slice().sort((a,b)=>((a.date||'')+' '+(a.time||'')).localeCompare((b.date||'')+' '+(b.time||'')));
}
function analyticsMetricRows(rows){const vals=rows.map(x=>Number(x.resultR)).filter(Number.isFinite),wins=vals.filter(x=>x>0),loss=vals.filter(x=>x<0),grossWin=wins.reduce((a,b)=>a+b,0),grossLoss=Math.abs(loss.reduce((a,b)=>a+b,0));let eq=0,peak=0,maxDD=0;vals.forEach(v=>{eq+=v;peak=Math.max(peak,eq);maxDD=Math.max(maxDD,peak-eq)});return{n:vals.length,win:vals.length?wins.length/vals.length*100:null,exp:vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:null,pf:grossLoss?grossWin/grossLoss:grossWin?'∞':null,sum:vals.reduce((a,b)=>a+b,0),maxDD};}
function analyticsGroup(rows,dimension){const groups=new Map();rows.forEach(r=>{let values=dimension==='confluences'?(Array.isArray(r.confluences)?r.confluences:[]):dimension==='error'?(Array.isArray(r.errors)?r.errors:(r.error&&r.error!=='Aucune'?[r.error]:[])):dimension==='weekday'?[r.date?new Date(r.date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long'}):'Non renseigné']:dimension==='confluenceCombo'?[(Array.isArray(r.confluences)&&r.confluences.length?r.confluences.slice().sort().join(' + '):'Aucune confluence')]:[r[dimension]||'Non renseigné'];values.forEach(v=>{const k=String(v||'Non renseigné').trim();if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)})});return [...groups.entries()].map(([name,items])=>({name,...analyticsMetricRows(items)})).sort((a,b)=>(b.exp??-Infinity)-(a.exp??-Infinity));}
function analyticsTable(title,desc,rows,dimension){const data=analyticsGroup(rows,dimension);if(!data.length)return `<section class="analytics-section"><h2>${title}</h2><p>${desc}</p><div class="empty">Pas encore de données.</div></section>`;return `<section class="analytics-section"><h2>${title}</h2><p>${desc}</p><div class="analytics-table-wrap"><table class="analytics-table"><thead><tr><th>Condition</th><th>Trades</th><th>Winrate</th><th>Expectancy</th><th>PF</th></tr></thead><tbody>${data.map(x=>`<tr><td>${esc(x.name)}${x.n<5?'<span class="analytics-sample">Faible n</span>':''}</td><td>${x.n}</td><td>${x.win===null?'—':fmt(x.win,0)+'%'}</td><td class="${x.exp>0?'best':''}">${x.exp===null?'—':(x.exp>0?'+':'')+fmt(x.exp,2)+'R'}</td><td>${x.pf===null?'—':x.pf==='∞'?'∞':fmt(x.pf,2)}</td></tr>`).join('')}</tbody></table></div></section>`}
function renderAnalytics(){
 const rows=analyticsRows(),m=analyticsMetricRows(rows),source=$('analyticsSource')?.value||'all';
 $('analyticsKpis').innerHTML=[['Trades analysés',m.n,'Positions clôturées avec R valide'],['Winrate',m.win===null?'—':fmt(m.win,1)+'%','Trades gagnants / trades clôturés'],['Expectancy',m.exp===null?'—':(m.exp>0?'+':'')+fmt(m.exp,2)+'R','R moyen par trade'],['Profit Factor',m.pf===null?'—':m.pf==='∞'?'∞':fmt(m.pf,2),'Gains bruts / pertes brutes'],['Résultat cumulé', (m.sum>0?'+':'')+fmt(m.sum,2)+'R','Somme des résultats en R'],['Drawdown max',fmt(m.maxDD,2)+'R','Baisse maximale depuis un sommet']].map(x=>`<article class="analytics-kpi"><span>${x[0]}</span><strong>${x[1]}</strong><small>${x[2]}</small></article>`).join('');
 drawCurve($('analyticsCurve'),rows,'all');
 $('analyticsQuality').innerHTML=m.n<5?`Échantillon encore trop faible : ${m.n} trade(s). Attends au moins 5 observations pour commencer à comparer, et idéalement 30 à 100 pour des conclusions plus solides.`:m.n<30?`Échantillon exploratoire : ${m.n} trades. Les tendances sont indicatives ; évite de modifier ta stratégie sur ces seuls résultats.`:`Échantillon de ${m.n} trades. Les résultats restent historiques : valide toute amélioration sur une nouvelle période non utilisée pour construire la stratégie.`;
 const dims=[['Sessions','Comparaison des horaires de marché.','session'],['Timeframes','Identifier les unités de temps les plus performantes.','timeframe'],['Instruments','Comparer les marchés testés.','instrument'],['Biais du marché','Haussier, baissier ou neutre.','bias'],['États du marché','Tendance, range, expansion, etc.','market'],['Confluences','Résultat des trades contenant chaque confluence.','confluences'],['Jour de la semaine','Comparer les résultats selon le jour de prise de position.','weekday'],['Combinaisons de confluences','Comparer les associations de confluences observées ensemble.','confluenceCombo'],['Erreurs','Résultats associés aux erreurs identifiées.','error']];
 $('analyticsBreakdowns').innerHTML=dims.map(x=>analyticsTable(x[0],x[1],rows,x[2])).join('');
 renderSetupComparator();
}
function analyticsAutoRows(){
 const real=closedTrades(state.trades);
 const bt=state.opportunities.filter(o=>o.status!=='refused'&&o.resultR!==''&&o.resultR!==null&&o.resultR!==undefined&&Number.isFinite(Number(o.resultR)));
 return [...real,...bt].filter(x=>Number.isFinite(Number(x.resultR))).sort((a,b)=>((a.date||'')+' '+(a.time||'')).localeCompare((b.date||'')+' '+(b.time||'')));
}
function analyticsHour(r){
 const raw=String(r.time||'').trim();const m=raw.match(/(\d{1,2})[:hH]/);
 if(!m)return 'Heure non renseignée';
 const h=Math.max(0,Math.min(23,Number(m[1])));return String(h).padStart(2,'0')+'h–'+String((h+1)%24).padStart(2,'0')+'h';
}
function analyticsAutoGroup(rows,key,label){
 const mapped=[];
 rows.forEach(r=>{const raw=key(r),values=Array.isArray(raw)?raw:[raw];values.forEach(v=>{const name=String(v||'').trim();if(name&&name!=='Non renseigné')mapped.push({...r,__autoKey:name})})});
 return analyticsGroup(mapped,'__autoKey').map(x=>({...x,label})).sort((a,b)=>b.exp-a.exp);
}
function analyticsAutoTable(title,rows,label){
 const shown=rows.slice(0,8);
 if(!shown.length)return '<section class="analytics-auto-section"><h3>'+esc(title)+'</h3><p class="analytics-auto-empty">Aucune donnée exploitable pour cette catégorie. Vérifie que les trades concernés ont une date, un résultat en R et les informations de contexte correspondantes.</p></section>';
 return '<section class="analytics-auto-section"><h3>'+esc(title)+'</h3><div class="analytics-table-wrap"><table class="analytics-table"><thead><tr><th>Configuration</th><th>N</th><th>Winrate</th><th>Expectancy</th><th>PF</th></tr></thead><tbody>'+shown.map(x=>'<tr><td>'+esc(x.name)+(x.n<5?'<span class="analytics-sample">Échantillon faible</span>':'')+'</td><td>'+x.n+'</td><td>'+(x.win===null?'—':fmt(x.win,0)+'%')+'</td><td class="'+(x.exp>0?'best':'')+'">'+(x.exp>0?'+':'')+fmt(x.exp,2)+'R</td><td>'+(x.pf===null?'—':x.pf==='∞'?'∞':fmt(x.pf,2))+'</td></tr>').join('')+'</tbody></table></div></section>';
}
function renderSetupComparator(){
 const rows=analyticsAutoRows(),metrics=analyticsMetricRows(rows);
 const weekday=r=>r.date?new Date(r.date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long'}):'';
 const hour=r=>r.time?analyticsHour(r):'';
 const riskName=r=>r.riskProfileNameSnapshot||state.risks.find(x=>x.id===r.riskId)?.name||'';
 const errorValues=r=>Array.isArray(r.errors)?r.errors:(r.error&&r.error!=='Aucune'?[r.error]:[]);
 const confValues=r=>Array.isArray(r.confluences)?r.confluences:[];
 const groups=[
  ['Jours de la semaine',weekday],
  ['Heures de trading',hour],
  ['Sessions',r=>r.session],
  ['Instruments',r=>r.instrument],
  ['Timeframes',r=>r.timeframe],
  ['Sens des positions',r=>r.direction],
  ['Profil de risque',riskName],
  ['Biais du marché',r=>r.bias],
  ['État du marché',r=>r.market],
  ['Confluences',confValues],
  ['Combinaisons de confluences',r=>confValues(r).length?confValues(r).slice().sort().join(' + '):''],
  ['Erreurs associées',errorValues],
  ['Jour + session',r=>weekday(r)&&r.session?weekday(r)+' · '+r.session:''],
  ['Jour + heure',r=>weekday(r)&&hour(r)?weekday(r)+' · '+hour(r):''],
  ['Jour + instrument',r=>weekday(r)&&r.instrument?weekday(r)+' · '+r.instrument:''],
  ['Jour + timeframe',r=>weekday(r)&&r.timeframe?weekday(r)+' · '+r.timeframe:''],
  ['Session + heure',r=>r.session&&hour(r)?r.session+' · '+hour(r):''],
  ['Session + instrument',r=>r.session&&r.instrument?r.session+' · '+r.instrument:''],
  ['Session + timeframe',r=>r.session&&r.timeframe?r.session+' · '+r.timeframe:''],
  ['Session + sens',r=>r.session&&r.direction?r.session+' · '+r.direction:''],
  ['Session + profil de risque',r=>r.session&&riskName(r)?r.session+' · '+riskName(r):''],
  ['Heure + instrument',r=>hour(r)&&r.instrument?hour(r)+' · '+r.instrument:''],
  ['Heure + timeframe',r=>hour(r)&&r.timeframe?hour(r)+' · '+r.timeframe:''],
  ['Instrument + timeframe',r=>r.instrument&&r.timeframe?r.instrument+' · '+r.timeframe:''],
  ['Instrument + sens',r=>r.instrument&&r.direction?r.instrument+' · '+r.direction:''],
  ['Biais + état du marché',r=>r.bias&&r.market?r.bias+' · '+r.market:''],
  ['Biais + session',r=>r.bias&&r.session?r.bias+' · '+r.session:'']
 ];
 $('analyticsComparatorResults').innerHTML=groups.map(([title,key])=>analyticsAutoTable(title,analyticsAutoGroup(rows,key,title),title)).join('');
 const missingTime=rows.filter(r=>!String(r.time||'').trim()).length;
 const missingSession=rows.filter(r=>!String(r.session||'').trim()).length;
 const missingInstrument=rows.filter(r=>!String(r.instrument||'').trim()).length;
 const validReal=closedTrades(state.trades).length;
 const validBacktest=state.opportunities.filter(o=>o.status!=='refused'&&o.resultR!==''&&o.resultR!==null&&o.resultR!==undefined&&Number.isFinite(Number(o.resultR))).length;
 $('analyticsComparatorNote').textContent=metrics.n+' trades clôturés analysés : '+validReal+' Trading et '+validBacktest+' Backtest, sur tout l’historique et sans tenir compte des filtres Analytics. Classement par expectancy en R. Données manquantes : heure '+missingTime+', session '+missingSession+', instrument '+missingInstrument+'. Les données absentes ne sont jamais devinées. Les groupes de moins de 5 trades restent exploratoires.';
}
$('openAnalyticsComparator')?.addEventListener('click',()=>{const overlay=$('analyticsComparatorOverlay');overlay.hidden=false;document.body.classList.add('modal-open');renderSetupComparator()});
$('closeAnalyticsComparator')?.addEventListener('click',()=>{const overlay=$('analyticsComparatorOverlay');overlay.hidden=true;document.body.classList.remove('modal-open')});
$('analyticsComparatorOverlay')?.addEventListener('click',e=>{if(e.target.id==='analyticsComparatorOverlay'){$('analyticsComparatorOverlay').hidden=true;document.body.classList.remove('modal-open')}});
$('analyticsSource')?.addEventListener('change',renderAnalytics);$('analyticsPeriod')?.addEventListener('change',renderAnalytics);

function renderCalendar(){let y=calDate.getFullYear(),m=calDate.getMonth();$('calMonth').textContent=calDate.toLocaleDateString('fr-FR',{month:'long',year:'numeric'});let html=['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'].map(x=>`<div class="cal-head">${x}</div>`).join(''),start=(new Date(y,m,1).getDay()+6)%7,days=new Date(y,m+1,0).getDate();for(let i=0;i<start;i++)html+='<div></div>';for(let d=1;d<=days;d++){let key=`${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`,tr=state.trades.filter(t=>t.date===key),n=tr.length,pnl=tr.reduce((a,t)=>a+Number(t.pnl||0),0),review=state.days[key]?.reviewText;html+=`<button type="button" class="cal-day ${key===today()?'today':''} ${key===selectedDay?'selected':''}" data-day="${key}">${d}${n?`<span class="cal-dot cal-count">● ${n} trade${n>1?'s':''}</span><span class="cal-pnl ${pnl>0?'positive':pnl<0?'negative':''}">${pnl>0?'+':''}${Math.round(pnl).toLocaleString('fr-FR')} $</span>`:''}${n&&review?'<span class="cal-dot">Review ✓</span>':''}</button>`}$('calendarGrid').innerHTML=html;$('calendarGrid').querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{selectedDay=b.dataset.day;renderCalendar()});renderDayDetail()}
$('calPrev').onclick=()=>{calDate.setMonth(calDate.getMonth()-1);renderCalendar()};$('calNext').onclick=()=>{calDate.setMonth(calDate.getMonth()+1);renderCalendar()};
function renderDayDetail(){let trades=state.trades.filter(t=>t.date===selectedDay),d=state.days[selectedDay]||{},review=d.reviewText||'';let title=new Date(selectedDay+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});$('dayDetail').innerHTML=`<div class="section-title" style="margin-top:0"><div><h2>${title}</h2><p>${trades.length} position(s) enregistrée(s)</p></div></div>${trades.length?`<div class="panel day-positions" style="margin-top:12px"><h3>Positions de la journée</h3><div class="day-position-list">${trades.slice().sort((a,b)=>(a.time||'').localeCompare(b.time||'')).map(t=>`<button type="button" class="day-position-row" data-view-trade="${t.id}"><span>${esc(t.date)}<small>${esc(t.time||'—')}</small></span><span>${esc(t.instrument||'—')}</span><strong class="${Number(t.pnl)>0?'positive':Number(t.pnl)<0?'negative':''}">${t.pnl===''||t.pnl==null?'—':(Number(t.pnl)>0?'+':'')+fmt(t.pnl)+' $'}</strong></button>`).join('')}</div></div><div class="panel" style="margin-top:15px"><div class="section-title" style="margin:0 0 10px"><div><h2>Review personnelle</h2><p>Ton bilan de la journée, avec tes propres mots.</p></div><span class="status ${review.trim()?'good':'warn'}">${review.trim()?'Enregistrée':'À rédiger'}</span></div><textarea id="dailyReviewText" style="min-height:170px" placeholder="Écris librement ta review de la journée…">${esc(review)}</textarea><div class="form-actions"><button type="button" class="btn primary" id="saveDailyReview">Enregistrer la review</button></div></div>`:'<div class="empty">Aucune position enregistrée ce jour-là.<br>La review sera proposée uniquement lorsqu’un trade sera documenté.</div>'}`;$('dayDetail').querySelectorAll('[data-view-trade]').forEach(b=>b.onclick=()=>openTradeDetail(b.dataset.viewTrade));if(trades.length)$('saveDailyReview').onclick=()=>{state.days[selectedDay]=Object.assign({},state.days[selectedDay]||{},{reviewText:$('dailyReviewText').value,reviewUpdatedAt:new Date().toISOString()});save();renderCalendar();toast('Review enregistrée')};}

function renderRisk(){const field=$('defaultRiskUsd');if(field)field.value=state.settings.defaultRiskUsd??150;const saveButton=$('saveDefaultRisk');if(saveButton)saveButton.onclick=()=>{const value=Number(field?.value);if(!(value>0)){toast('Entre un risque supérieur à 0 $.');return}state.settings.defaultRiskUsd=value;save();toast('Risque par défaut enregistré')};}
function openRiskHistory(id){const r=state.risks.find(x=>x.id===id);if(!r)return;const rows=state.trades.filter(t=>t.riskId===id).sort((a,b)=>(b.date+(b.time||'')).localeCompare(a.date+(a.time||'')));const html=`<div class="risk-history-head"><strong>${rows.length} trade${rows.length>1?'s':''}</strong><span>${esc(r.name)}</span></div><div class="day-position-list">${rows.length?rows.map(t=>`<button type="button" class="day-position-row" data-risk-trade="${t.id}"><span>${esc(t.date||'—')}<small>${esc(t.time||'—')}</small></span><span>${esc(t.instrument||'—')}</span><strong class="${Number(t.pnl)>0?'positive':Number(t.pnl)<0?'negative':''}">${t.pnl===''||t.pnl==null?'—':(Number(t.pnl)>0?'+':'')+fmt(t.pnl)+' $'}</strong></button>`).join(''):'<div class="empty">Aucun trade associé à ce profil.</div>'}</div>`;showModal('Historique du compte',html,'riskHistory');$('modalFields').querySelectorAll('[data-risk-trade]').forEach(b=>b.onclick=()=>{closeModal();openTradeDetail(b.dataset.riskTrade)})}
/* Les anciens profils sont conservés dans les données pour préserver l'historique des trades. La gestion active utilise désormais un seul risque par défaut. */
function renderAccountSettings(){const email=$('accountEmail');if(email)email.textContent=currentUser?'Connecté : '+(currentUser.email||'compte cloud'):'Aucun compte connecté';const login=$('accountCloudLogin'),out=$('accountSignOut');if(login)login.onclick=openCloudLogin;if(out)out.onclick=()=>$('signOutBtn')?.click();}async function renderHyperliquidFavorites(){
 const host=$('hyperliquidFavoritesList');if(!host)return;
 host.innerHTML='<div class="muted">Chargement des marchés Hyperliquid…</div>';
 try{
  const markets=await loadHyperliquidMarkets(),favorites=new Set(state.settings.cryptoFavorites||[]);
  host.innerHTML='<div class="crypto-favorites-head"><strong>'+favorites.size+' favori(s) sélectionné(s)</strong><small>Seuls ces marchés seront proposés dans tes fiches.</small></div>'+
   markets.map(m=>'<label class="crypto-favorite-row"><input type="checkbox" data-crypto-favorite="'+esc(m.ticker)+'" '+(favorites.has(m.ticker)?'checked':'')+'><span><strong>'+esc(m.coin)+'</strong><small>Perp · Hyperliquid'+(m.maxLeverage?' · x'+m.maxLeverage:'')+'</small></span><span class="crypto-favorite-check">★</span></label>').join('');
  host.querySelectorAll('[data-crypto-favorite]').forEach(input=>input.addEventListener('change',()=>{
   const set=new Set(state.settings.cryptoFavorites||[]);if(input.checked)set.add(input.dataset.cryptoFavorite);else set.delete(input.dataset.cryptoFavorite);
   state.settings.cryptoFavorites=[...set];save();
   const count=host.querySelector('.crypto-favorites-head strong');if(count)count.textContent=set.size+' favori(s) sélectionné(s)';
  }));
 }catch(error){console.warn('TradeDesk favoris Hyperliquid:',error);host.innerHTML='<div class="muted">Impossible de charger la liste Hyperliquid. Réessaie quand la connexion sera disponible. Tes favoris enregistrés sont conservés.</div>'}
}
function renderSettings(){renderAccountSettings();state.settings.strategies=state.settings.strategies||structuredClone(defaults.settings.strategies);state.settings.instrumentSpecs=state.settings.instrumentSpecs||{};state.settings.cryptoFavorites=Array.isArray(state.settings.cryptoFavorites)?state.settings.cryptoFavorites:[];renderHyperliquidFavorites();const list=(id,key)=>{$(id).innerHTML=state.settings[key].map((v,i)=>`<div class="list-row settings-sort-row" data-list-row="${key}" data-index="${i}"><button type="button" class="settings-drag-handle" aria-label="Déplacer">⠿</button><input value="${esc(v)}" data-edit-list="${key}" data-index="${i}"><div class="settings-sort-actions"><button type="button" class="btn small danger" data-remove-list="${key}" data-index="${i}" aria-label="Supprimer">×</button></div></div>`).join('')};list('instrumentList','instruments');list('timeframeList','timeframes');list('confluenceList','confluences');const tc=$('timeframeCount'),cc=$('confluenceCount');if(tc)tc.textContent=state.settings.timeframes.length+' éléments';if(cc)cc.textContent=state.settings.confluences.length+' éléments';list('errorList','errors');const ec=$('errorCount');if(ec)ec.textContent=state.settings.errors.length+' éléments';document.querySelectorAll('[data-edit-list]').forEach(i=>i.onchange=()=>{state.settings[i.dataset.editList][Number(i.dataset.index)]=i.value.trim();save()});document.querySelectorAll('[data-remove-list]').forEach(b=>b.onclick=()=>{state.settings[b.dataset.removeList].splice(Number(b.dataset.index),1);save();renderSettings()});document.querySelectorAll('[data-move-list]').forEach(b=>b.onclick=()=>{const arr=state.settings[b.dataset.moveList],i=Number(b.dataset.index),j=i+Number(b.dataset.direction);if(j<0||j>=arr.length)return;[arr[i],arr[j]]=[arr[j],arr[i]];save();renderSettings()});renderRisk()}function showSettingsIndex(){const idx=$('settingsIndex'),head=$('#page-settings .page-head');idx.hidden=false;idx.style.display='grid';if(head)head.style.display='';document.querySelectorAll('.settings-section').forEach(x=>{x.hidden=true;x.style.display='none'})}document.querySelectorAll('[data-settings-open]').forEach(b=>b.addEventListener('click',()=>{const target=$(b.dataset.settingsOpen);if(!target)return;const idx=$('settingsIndex'),head=$('#page-settings .page-head');idx.hidden=true;idx.style.display='none';if(head)head.style.display='none';document.querySelectorAll('.settings-section').forEach(x=>{const active=x===target;x.hidden=!active;x.style.display=active?'block':'none'});window.scrollTo({top:0,behavior:'instant'})}));document.querySelectorAll('[data-settings-back]').forEach(b=>b.addEventListener('click',()=>{showSettingsIndex();window.scrollTo({top:0,behavior:'smooth'})}));
$('addInstrument').onclick=()=>addSetting('instruments','addInstrumentInput');$('addTimeframe').onclick=()=>addSetting('timeframes','addTimeframeInput');$('addConfluence').onclick=()=>addSetting('confluences','addConfluenceInput');function addSetting(k,id){let v=$(id).value.trim();if(k==='instruments')v=v.toUpperCase();if(v&&!state.settings[k].some(x=>String(x).toLowerCase()===v.toLowerCase())){state.settings[k].push(v);$(id).value='';save();renderSettings();toast('Ajouté à la bibliothèque')}}$('addError').onclick=()=>addSetting('errors','addErrorInput');
let settingsDrag=null;
function finishSettingsDrag(commit){
 const d=settingsDrag;if(!d)return;settingsDrag=null;
 document.body.classList.remove('settings-is-dragging');
 d.ghost?.remove();
 if(commit&&d.placeholder?.parentElement){
  const rows=[...d.list.querySelectorAll('[data-list-row]')];
  const order=[...d.list.children].filter(x=>x.matches('[data-list-row],.settings-drop-placeholder')).map(x=>x===d.placeholder?d.row:Number(x.dataset.index));
  const arr=state.settings[d.key],from=d.index,to=order.indexOf(d.row);
  if(to>=0&&from!==to){const [item]=arr.splice(from,1);arr.splice(to,0,item);save();toast('Ordre mis à jour')}
 }
 d.placeholder?.replaceWith(d.row);d.row.classList.remove('settings-row-source');
 renderSettings();
}
document.addEventListener('pointerdown',e=>{
 const h=e.target.closest('.settings-drag-handle');if(!h||settingsDrag)return;
 const row=h.closest('[data-list-row]'),list=row?.parentElement;if(!row||!list)return;
 e.preventDefault();
 const rect=row.getBoundingClientRect(),ghost=row.cloneNode(true),placeholder=document.createElement('div');
 placeholder.className='settings-drop-placeholder';placeholder.style.height=rect.height+'px';
 ghost.classList.add('settings-drag-ghost');ghost.style.width=rect.width+'px';ghost.style.left=rect.left+'px';ghost.style.top=rect.top+'px';
 document.body.appendChild(ghost);row.classList.add('settings-row-source');row.replaceWith(placeholder);
 settingsDrag={key:row.dataset.listRow,index:Number(row.dataset.index),row,list,placeholder,ghost,offsetX:e.clientX-rect.left,offsetY:e.clientY-rect.top};
 document.body.classList.add('settings-is-dragging');
});
document.addEventListener('pointermove',e=>{
 const d=settingsDrag;if(!d)return;e.preventDefault();
 d.ghost.style.left=(e.clientX-d.offsetX)+'px';d.ghost.style.top=(e.clientY-d.offsetY)+'px';
 const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-list-row]');
 d.list.querySelectorAll('.settings-drop-target').forEach(x=>x.classList.remove('settings-drop-target'));
 if(target&&target.parentElement===d.list&&target!==d.row){
  target.classList.add('settings-drop-target');
  const r=target.getBoundingClientRect(),after=e.clientY>r.top+r.height/2;
  d.list.insertBefore(d.placeholder,after?target.nextSibling:target);
 }else if(!target){
  const rows=[...d.list.querySelectorAll('[data-list-row]')];
  if(rows.length){const last=rows[rows.length-1],r=last.getBoundingClientRect();if(e.clientY>r.bottom)d.list.appendChild(d.placeholder)}
 }
},{passive:false});
document.addEventListener('pointerup',()=>finishSettingsDrag(true));
document.addEventListener('pointercancel',()=>finishSettingsDrag(false));

function exportCSV(rows,name){if(!rows.length){toast('Aucune donnée à exporter');return}let keys=[...new Set(rows.flatMap(x=>Object.keys(x)))],csv=[keys.join(';'),...rows.map(r=>keys.map(k=>JSON.stringify(typeof r[k]==='object'?JSON.stringify(r[k]):r[k]??'')).join(';'))].join('\n');download(csv,name,'text/csv;charset=utf-8')}
function download(content,name,type){let a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}function exportJSON(){download(JSON.stringify({app:'TradeDesk',version:7,exportedAt:new Date().toISOString(),data:state},null,2),'tradedesk-sauvegarde.json','application/json');toast('Sauvegarde exportée')}$('exportAll').onclick=exportJSON;$('exportSide').onclick=exportJSON;
$('resetTradingData').addEventListener('click',resetTradingData);
$('backupCloud').onclick=async()=>{const b=$('backupCloud'),status=$('backupCloudStatus');if(!currentUser||!supabaseClient||!cloudWriteAllowed){status.textContent='Connecte-toi et attends la récupération des données cloud avant la sauvegarde.';toast('Connexion cloud requise');return}if(localDataCorrupt||!validateTradeDeskData(state)||!hasDataObject(state)){status.textContent='Sauvegarde bloquée : données locales vides ou invalides. Aucune donnée cloud ne sera remplacée.';toast('Sauvegarde bloquée pour protéger tes données');return}b.disabled=true;b.textContent='Sauvegarde…';status.textContent='Vérification et envoi des données…';try{await flushCloudSync();await writeCloudSnapshot();cloudDirty=false;clearTimeout(cloudSaveTimer);status.textContent='Dernière sauvegarde confirmée : '+new Date().toLocaleString('fr-FR');setCloudStatus('Cloud : sauvegarde confirmée',true);toast('Sauvegarde cloud confirmée')}catch(e){status.textContent='Échec : '+(e?.message||'sauvegarde impossible');setCloudStatus('Cloud : sauvegarde non confirmée');toast('Sauvegarde cloud échouée')}finally{b.disabled=false;b.textContent='☁ Sauvegarder sur le cloud'}};

function openTradeExport(){
 const months=[...new Set(state.trades.map(t=>(t.date||'').slice(0,7)).filter(x=>/^\d{4}-\d{2}$/.test(x)))].sort().reverse();
 const years=[...new Set(months.map(x=>x.slice(0,4)))].sort().reverse();
 const monthOptions=months.length?months.map(m=>{const [y,mo]=m.split('-');return `<option value="${m}">${new Date(Number(y),Number(mo)-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}</option>`}).join(''):'<option value="">Aucun mois disponible</option>';
 const yearOptions=years.length?years.map(y=>`<option value="${y}">${y}</option>`).join(''):'<option value="">Aucune année disponible</option>';
 const html=`<div class="form-grid">
 ${select('exportScope','Période à exporter',['Tout l’historique','Mois précis','Période personnalisée','Année'], 'Tout l’historique',true)}
 <div class="field full export-month-field hidden"><label>Mois</label><select name="exportMonth">${monthOptions}</select></div>
 <div class="field full export-year-field hidden"><label>Année</label><select name="exportYear">${yearOptions}</select></div>
 <div class="field export-date-field hidden"><label>Du</label><input type="date" name="exportFrom"></div>
 <div class="field export-date-field hidden"><label>Au</label><input type="date" name="exportTo"></div>
 <p class="muted full" style="font-size:12px;margin:0">L’export concerne uniquement tes trades réels. Tes données dans TradeDesk ne seront ni modifiées ni supprimées.</p>
 </div>`;
 showModal('Exporter mes trades',html,'tradeExport');
 const form=$('modalFields'),scope=form.querySelector('[name=exportScope]');
 const update=()=>{form.querySelector('.export-month-field').classList.toggle('hidden',scope.value!=='Mois précis');form.querySelector('.export-year-field').classList.toggle('hidden',scope.value!=='Année');form.querySelectorAll('.export-date-field').forEach(x=>x.classList.toggle('hidden',scope.value!=='Période personnalisée'))};
 scope.addEventListener('change',update);update();$('modalForm').querySelector('button[type=submit]').textContent='Exporter CSV';
}
function runTradeExport(form){
 const data=new FormData(form),scope=data.get('exportScope');let rows=state.trades.slice(),suffix='tout';
 if(scope==='Mois précis'){const m=data.get('exportMonth');if(!m){toast('Aucun mois disponible');return}rows=rows.filter(t=>(t.date||'').startsWith(m));suffix=m}
 else if(scope==='Année'){const y=data.get('exportYear');if(!y){toast('Aucune année disponible');return}rows=rows.filter(t=>(t.date||'').startsWith(y+'-'));suffix=y}
 else if(scope==='Période personnalisée'){const from=data.get('exportFrom'),to=data.get('exportTo');if(!from||!to){toast('Choisis les deux dates');return}if(from>to){toast('La date de début doit précéder la date de fin');return}rows=rows.filter(t=>t.date>=from&&t.date<=to);suffix=from+'_au_'+to}
 closeModal();exportCSV(rows,`journal-trading-${suffix}.csv`);
}
$('tradeExport').onclick=openTradeExport;$('importAll').onclick=()=>$('importFile').click();$('importFile').onchange=async e=>{const file=e.target.files?.[0];if(!file)return;const previousState=state,previousCorrupt=localDataCorrupt;try{const obj=JSON.parse(await file.text()),incoming=obj?.data||obj;if(!validateTradeDeskData(incoming))throw new Error('Format de sauvegarde TradeDesk invalide ou incomplet.');if(!currentUser||!supabaseClient)throw new Error('Connecte-toi au cloud avant d’importer une sauvegarde.');if(!confirm('Une copie JSON de tes données actuelles sera téléchargée avant import. Remplacer ensuite les données du compte et la sauvegarde cloud par ce fichier ?'))return;download(JSON.stringify({app:'TradeDesk',version:7,exportedAt:new Date().toISOString(),data:previousState},null,2),'tradedesk-avant-import.json','application/json');const nextState=Object.assign(structuredClone(defaults),incoming,{settings:Object.assign({},defaults.settings,incoming.settings||{})});if(!validateTradeDeskData(nextState))throw new Error('Les données du fichier ne passent pas la vérification.');try{localStorage.setItem(KEY,JSON.stringify(nextState))}catch(storageError){throw new Error('Impossible d’enregistrer l’import sur cet appareil. Aucune donnée cloud n’a été modifiée.')}state=nextState;localDataCorrupt=false;cloudDirty=true;await flushCloudSync();renderAll();toast('Sauvegarde importée et synchronisée sur le cloud');$('backupCloudStatus').textContent='Import synchronisé : '+new Date().toLocaleString('fr-FR')}catch(err){if(state!==previousState){state=previousState;localDataCorrupt=previousCorrupt;try{localStorage.setItem(KEY,JSON.stringify(previousState))}catch(restoreError){console.error('TradeDesk : restauration locale après import impossible',restoreError)}}alert('Import impossible : '+(err?.message||'erreur inconnue'))}finally{e.target.value=''}};
$('homeChartPeriod').addEventListener('change',()=>renderHome());
function calculatePosition(){
 const point=Number($('calcPoint').value),capital=Number($('calcCapital').value),pct=Number($('calcRiskPct').value),entry=Number($('calcEntry').value),stop=Number($('calcStop').value),target=$('calcTarget').value===''?null:Number($('calcTarget').value);
 if(!(point>0&&capital>0&&pct>0&&entry>0&&stop>0)||entry===stop){$('calcResult').innerHTML='<div class="empty">Vérifie le capital, le risque, la valeur du point, l’entrée et le stop.</div>';return}
 const riskBudget=capital*pct/100,dist=Math.abs(entry-stop),perContract=dist*point,contracts=Math.floor(riskBudget/perContract),actual=contracts*perContract,rr=target===null?null:Math.abs(target-entry)/dist;
 $('calcResult').innerHTML=`<div class="metric-strip" style="grid-template-columns:repeat(2,minmax(0,1fr));margin-top:0"><div class="metric"><label>Nombre de contrats</label><strong>${contracts}</strong></div><div class="metric"><label>Risque cible</label><strong>${fmt(riskBudget)} $</strong></div><div class="metric"><label>Risque estimé</label><strong>${fmt(actual)} $</strong></div><div class="metric"><label>Distance du stop</label><strong>${fmt(dist,4)}</strong></div></div><div class="muted" style="font-size:10px;line-height:1.7">${contracts>0?`Risque par contrat : ${fmt(perContract)} $.`:'Le risque cible est inférieur au risque d’un contrat.'}${rr!==null?`<br>Risk/Reward potentiel : ${fmt(rr)}R.`:''}</div>`;
}
(()=>{const specs={MGC:{code:'MGC',name:'Micro Gold',tickSize:.10,tickValue:1,pointValue:10,decimals:1,placeholders:{long:{entry:'4084,0',stop:'4073,0',tp:'4106,0'},short:{entry:'4084,0',stop:'4095,0',tp:'4055,0'}}},MES:{code:'MES',name:'Micro E-mini S&P 500',tickSize:.25,tickValue:1.25,pointValue:5,decimals:2,placeholders:{long:{entry:'6400,00',stop:'6395,00',tp:'6410,00'},short:{entry:'6400,00',stop:'6405,00',tp:'6390,00'}}}};let direction='long',last=null;const el=id=>document.getElementById(id),parse=v=>v===''?NaN:Number(String(v).replace(/\s/g,'').replace(',','.')),num=(v,d=2)=>new Intl.NumberFormat('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d}).format(v),money=v=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(v),inst=()=>specs[el('tdCalcInstrument').value],hide=()=>{el('tdCalcResults').hidden=true;el('tdCalcTableCard').hidden=true;el('tdCalcError').textContent='';last=null},placeholders=()=>{const p=inst().placeholders[direction];el('tdCalcEntry').placeholder=p.entry;el('tdCalcStop').placeholder=p.stop;el('tdCalcTP').placeholder=p.tp},update=()=>{const x=inst();el('tdCalcInstrumentShort').textContent=x.code+' · '+x.name;el('tdCalcInfo').innerHTML='<strong>'+x.code+'</strong> · Tick minimum : '+num(x.tickSize,2)+' point · 1 tick = '+money(x.tickValue)+' · 1 point = '+money(x.pointValue)+' par contrat.';placeholders();hide()},setDirection=v=>{direction=v;el('tdCalcLong').classList.toggle('active',v==='long');el('tdCalcShort').classList.toggle('active',v==='short');placeholders();hide()},error=m=>{el('tdCalcError').textContent=m;el('tdCalcResults').hidden=true;el('tdCalcTableCard').hidden=true},near=v=>Math.abs(v-Math.round(v))<1e-7;function buildTable(per,risk){const body=el('tdCalcRiskTable');body.innerHTML='';for(let n=1;n<=10;n++){const r=per*n,ratio=r/risk,zone=ratio>1?['red','Dépassement']:ratio>.8?['orange','Proche limite']:['green','Conforme'],tr=document.createElement('tr');tr.innerHTML='<td>'+n+'</td><td>'+money(r)+'</td><td><span class="tdcalc-dot '+zone[0]+'"></span>'+zone[1]+'</td>';body.appendChild(tr)}}function calculate(){const x=inst(),entry=parse(el('tdCalcEntry').value),stop=parse(el('tdCalcStop').value),tp=parse(el('tdCalcTP').value),risk=parse(el('tdCalcRisk').value);if(![entry,stop,risk].every(Number.isFinite)||entry<=0||stop<=0||risk<=0)return error('Entre une entrée, un stop et un risque maximum valides.');if(direction==='long'&&stop>=entry)return error('Pour un achat, le stop doit être sous l’entrée.');if(direction==='short'&&stop<=entry)return error('Pour une vente, le stop doit être au-dessus de l’entrée.');if(Number.isFinite(tp)&&((direction==='long'&&tp<=entry)||(direction==='short'&&tp>=entry)))return error('Le Take Profit doit être placé dans le sens du trade.');const distance=Math.abs(entry-stop),raw=distance/x.tickSize;if(!near(raw))return error('La distance du stop ne respecte pas le tick minimum de '+x.code+' ('+num(x.tickSize,2)+').');const ticks=Math.round(raw);if(ticks<1)return error('Le stop doit être distant d’au moins un tick.');const per=ticks*x.tickValue,count=Math.floor((risk+1e-9)/per),actual=count*per;let tpTicks=null,gain=null,rr=null;if(Number.isFinite(tp)){const rawTP=Math.abs(tp-entry)/x.tickSize;if(!near(rawTP))return error('La distance du TP ne respecte pas le tick minimum de '+x.code+'.');tpTicks=Math.round(rawTP);gain=tpTicks*x.tickValue*count;rr=tpTicks/ticks}el('tdCalcError').textContent='';el('tdCalcDirection').textContent=x.code+' · '+(direction==='long'?'ACHAT':'VENTE');el('tdCalcPoints').textContent=num(distance,x.decimals);el('tdCalcTicks').textContent=num(ticks,0);el('tdCalcRiskOne').textContent=money(per);el('tdCalcRecommended').textContent=count+' contrat'+(count>1?'s':'');el('tdCalcRecommendedRisk').textContent=count?'Risque réel : '+money(actual)+' sur '+money(risk)+' maximum':'1 contrat risque '+money(per)+', au-dessus de ta limite';el('tdCalcStatus').textContent=count?'CONFORME':'TROP RISQUÉ';el('tdCalcStatus').className='tdcalc-status '+(count?'green':'red');el('tdCalcTPTicks').textContent=tpTicks===null?'—':num(tpTicks,0);el('tdCalcGain').textContent=gain===null?'—':money(gain);el('tdCalcRR').textContent=rr===null?'—':'1:'+num(rr,2);el('tdCalcFormula').innerHTML='<strong>Formule '+x.code+' :</strong> ticks × '+money(x.tickValue)+' × contrats = risque en dollars.';buildTable(per,risk);el('tdCalcResults').hidden=false;el('tdCalcTableCard').hidden=false;last={x,direction,entry,stop,tp,risk,distance,ticks,per,count,actual,tpTicks,gain,rr};el('tdCalcResults').scrollIntoView({behavior:'smooth',block:'start'})}async function copy(){if(!last)return;const r=last,lines=['TradeDesk — '+r.x.code,'Direction : '+(r.direction==='long'?'Achat / Long':'Vente / Short'),'Entrée : '+num(r.entry,r.x.decimals),'Stop : '+num(r.stop,r.x.decimals),'Distance SL : '+num(r.distance,r.x.decimals)+' points / '+num(r.ticks,0)+' ticks','Risque 1 contrat : '+money(r.per),'Taille conseillée : '+r.count+' contrat(s)','Risque réel : '+money(r.actual)+' / '+money(r.risk),Number.isFinite(r.tp)?'TP : '+num(r.tp,r.x.decimals):null,r.gain!==null?'Gain potentiel : '+money(r.gain):null,r.rr!==null?'R:R : 1:'+num(r.rr,2):null].filter(Boolean).join('\n');try{await navigator.clipboard.writeText(lines);const b=el('tdCalcCopy'),old=b.textContent;b.textContent='Résultat copié ✓';setTimeout(()=>b.textContent=old,1500)}catch{error('La copie automatique est indisponible sur ce navigateur.')}}function reset(){['tdCalcEntry','tdCalcStop','tdCalcTP'].forEach(id=>el(id).value='');el('tdCalcRisk').value='150';setDirection('long');window.scrollTo({top:0,behavior:'smooth'})}el('tdCalcInstrument').addEventListener('change',update);el('tdCalcLong').addEventListener('click',()=>setDirection('long'));el('tdCalcShort').addEventListener('click',()=>setDirection('short'));el('tdCalcRun').addEventListener('click',calculate);el('tdCalcCopy').addEventListener('click',copy);el('tdCalcReset').addEventListener('click',reset);['tdCalcEntry','tdCalcStop','tdCalcTP','tdCalcRisk'].forEach(id=>el(id).addEventListener('keydown',e=>{if(e.key==='Enter')calculate()}));update()})();
function closeTradeLightbox(){const box=$('tdLightbox');if(!box)return;box.classList.remove('open');$('tdLightboxImage').removeAttribute('src');document.body.style.overflow=''}
$('tdLightboxClose').addEventListener('click',closeTradeLightbox);
$('tdLightbox').addEventListener('click',e=>{if(e.target===$('tdLightbox'))closeTradeLightbox()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeTradeLightbox()});
let tdTouchStart=0;$('tdLightbox').addEventListener('touchstart',e=>{tdTouchStart=e.changedTouches[0].clientY},{passive:true});$('tdLightbox').addEventListener('touchend',e=>{if(Math.abs(e.changedTouches[0].clientY-tdTouchStart)>90)closeTradeLightbox()},{passive:true});
function renderAll(){renderHome();renderTrading();renderAnalytics();renderCalendar();renderRisk();renderSettings()}
// Raccourcis de création

try{renderEconomicHome()}catch(e){console.warn('Affichage immédiat du calendrier:',e)}loadEconomicCalendar();try{renderAll();nav('home');}catch(startError){console.error('TradeDesk affichage initial:',startError);const home=$('page-home');if(home)home.insertAdjacentHTML('afterbegin','<div class="empty" style="margin:12px 0">Un élément de l’interface n’a pas pu se charger. Recharge TradeDesk ; si le problème revient, envoie-moi cette capture.</div>')}const refreshEconomicSources=()=>{if(document.hidden)return;const now=Date.now();if(!economicLoading&&now-economicLastLoaded>=15*60*1000)loadEconomicCalendar(true);else refreshBiquoteActuals()};
setInterval(refreshEconomicSources,30*1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshEconomicSources()});
window.addEventListener('focus',refreshEconomicSources);
initCloudAuth();
})();
