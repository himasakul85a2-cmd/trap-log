import {firebaseConfig} from './firebase-config.js?v=6.0.1';
import {encode,decode,merge,partialBase} from './sync-core.js?v=6.0.1';
const $=id=>document.getElementById(id);
const SDK='https://www.gstatic.com/firebasejs/12.11.0/';
export function setupCloud(adapter){
 let sdk,auth,db,user=null,checkpoint=null,loading=false,busy=false,timer,conflict=null,ready=false,subscribed=false,consenting=false;
 const show=(text)=>{$('cloudStatus').textContent=text};
 const configured=!!(firebaseConfig?.apiKey&&firebaseConfig?.projectId&&firebaseConfig?.authDomain&&firebaseConfig?.appId);
 const syncKey='cloud-v60:'+String(firebaseConfig?.projectId||'none');
 const controls=()=>{const pending=!!user&&!checkpoint;$('cloudConsent').hidden=!pending;$('cloudConsentStart').disabled=!pending||consenting||busy;$('cloudConsentCancel').disabled=!pending||consenting||busy; $('cloudGoogle').disabled=!ready||!!user||busy;$('cloudEmailLogin').disabled=!ready||!!user||busy;$('cloudLogout').disabled=!user||busy||consenting;$('cloudNow').disabled=!user||!checkpoint||checkpoint.uid!==user.uid||busy;$('cloudLocal').disabled=!conflict||busy;$('cloudRemote').disabled=!conflict||busy;$('cloudConflicts').hidden=!conflict;$('cloudAccount').textContent=user?.email||'未ログイン';};
 const setConflict=c=>{conflict=c;$('cloudConflictCount').textContent=c?`${c.conflicts.length}件の競合があります。選んだ側を競合項目にのみ適用します。` :'';const list=$('cloudConflictList');list.replaceChildren();if(c)for(const item of c.conflicts.slice(0,20)){const p=document.createElement('li');p.textContent=adapter.describe(item);list.append(p);}controls();};
 const schedule=(delay=2500)=>{clearTimeout(timer);if(user&&checkpoint?.uid===user.uid&&navigator.onLine&&!conflict)timer=setTimeout(()=>run(),delay);};
 const failure=e=>{console.error('Cloud sync',e?.code||e?.message);show('同期できません：'+(e?.code||e?.message||'不明なエラー')+'。端末内の記録は保持されます。');};
 async function connect(){
  if(!configured||loading||ready||!navigator.onLine)return;loading=true;show('クラウド接続準備中…');
  try{
   const [app,a,f]=await Promise.all([import(SDK+'firebase-app.js'),import(SDK+'firebase-auth.js'),import(SDK+'firebase-firestore.js')]);sdk={...a,...f};const instance=app.initializeApp(firebaseConfig);auth=a.getAuth(instance);db=f.getFirestore(instance);checkpoint=await adapter.readCheckpoint(syncKey)||null;ready=true;controls();
   if(!subscribed){subscribed=true;a.onAuthStateChanged(auth,current=>{
    clearTimeout(timer);user=current;setConflict(null);controls();
    $('cloudLast').textContent=current&&checkpoint?.uid===current.uid&&checkpoint.lastAt?new Date(checkpoint.lastAt).toLocaleString('ja-JP'):'—';
    if(!current){show('未ログイン・端末内保存のみ');return;}
    if(checkpoint&&checkpoint.uid!==current.uid){show('別アカウントです。データを送信しません。元のアカウントでログインしてください。');return;}
    if(!checkpoint){show('ログイン済み・初回同期の確認待ち');return;}
    show('ログイン済み・同期待ち');schedule(0);
   },failure);}

  }catch(e){failure(e);}finally{loading=false;controls();}
 }
 async function run(preference=null,expected=null){
  if(busy||!ready||!user||!checkpoint||checkpoint.uid!==user.uid)return;if(!navigator.onLine){show('オフライン・端末内保存済み／同期待ち');return;}
  busy=true;controls();show('同期中…');const uid=user.uid;let deferred=false;
  try{
   const capture=await adapter.capture();const local=capture.map;encode(local);const base=decode(checkpoint.base);const ref=sdk.doc(db,'users',uid,'sync','snapshot');
   const response=await sdk.runTransaction(db,async tx=>{
    const snap=await tx.get(ref);const data=snap.exists()?snap.data():{revision:0,payload:'[]',format:1};if(data.format!==1||!Number.isSafeInteger(data.revision)||data.revision<checkpoint.revision)throw Error('クラウドの世代が不正です。');
    const remote=decode(data.payload);adapter.validate(remote);const m=merge(base,local,remote,preference,expected);if(m.blocked)return {conflict:m};adapter.validate(m.result);const payload=encode(m.result);const changed=payload!==encode(remote);const revision=data.revision+(changed?1:0);if(changed)tx.set(ref,{format:1,revision,payload,updatedAt:sdk.serverTimestamp()});return {payload,revision};
   });
   if(auth.currentUser?.uid!==uid)throw Error('アカウントが変更されました。');
   if(response.conflict){setConflict(response.conflict);show('競合の確認が必要です。端末内データは保持されています。');return;}
   const result=decode(response.payload);let next={uid,revision:response.revision,base:response.payload,lastAt:new Date().toISOString()};
   const applied=await adapter.apply(capture,result,syncKey,next);
   if(!applied){next={...next,base:encode(partialBase(base,local,result)),lastAt:checkpoint.lastAt};await adapter.writeCheckpoint(syncKey,next);deferred=true;}
   checkpoint=next;setConflict(null);$('cloudLast').textContent=checkpoint.lastAt?new Date(checkpoint.lastAt).toLocaleString('ja-JP'):'—';show(deferred?'端末に新しい変更があります・同期待ち':'同期済み');
  }catch(e){failure(e);}finally{busy=false;controls();if(deferred)schedule(4000);}
 }
 // Consent must be a direct in-page action, not a browser dialog from an auth callback.
 $('cloudConsentStart').onclick=async()=>{
  if(!ready||!user||checkpoint||consenting||busy)return;
  const uid=user.uid;consenting=true;controls();show('初回同期の準備中…');
  try{
   const first={uid,revision:0,base:'[]',lastAt:null};
   await adapter.writeCheckpoint(syncKey,first);checkpoint=first;
   if(auth.currentUser?.uid!==uid){show('アカウントが変更されました。再ログインしてください。');return;}
   show('ログイン済み・同期待ち');schedule(0);
  }catch(e){failure(e);}finally{consenting=false;controls();}
 };
 $('cloudConsentCancel').onclick=()=>{if(user&&!checkpoint&&!consenting&&!busy)sdk.signOut(auth).catch(failure);};
 $('cloudGoogle').onclick=()=>{if(ready)sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider()).catch(failure);};
 $('cloudEmailLogin').onclick=async()=>{try{const email=$('cloudEmail').value.trim(),password=$('cloudPassword').value;if(!email||!password){show('メールアドレスとパスワードを入力してください。');return;}await sdk.signInWithEmailAndPassword(auth,email,password);}catch(e){failure(e);}finally{$('cloudPassword').value='';}};
 $('cloudLogout').onclick=()=>{if(!busy&&!consenting&&auth)sdk.signOut(auth).catch(failure);};$('cloudNow').onclick=()=>run();$('cloudConnect').onclick=()=>connect();
 for(const [id,preference] of [['cloudLocal','local'],['cloudRemote','remote']])$(id).onclick=()=>{if(conflict&&confirm('競合している項目について、選んだ側を採用しますか？ 事前にJSONバックアップを推奨します。'))run(preference,conflict.signature);};
 window.addEventListener('online',()=>{connect();schedule(0);});window.addEventListener('offline',()=>{show('オフライン・端末内保存を継続');});document.addEventListener('visibilitychange',()=>{if(!document.hidden){connect();schedule(0);}});
 setInterval(()=>{if(!document.hidden&&navigator.onLine){connect();if(!busy&&!conflict)run();}},30000);
 controls();if(!configured){show('Firebase未設定・端末内保存のみ');$('cloudConnect').disabled=true;}else if(navigator.onLine)connect();else show('オフライン・端末内保存のみ');
 return {notify:()=>{if(user&&checkpoint?.uid===user.uid){if(!navigator.onLine)show('オフライン・端末内保存済み／同期待ち');else if(!busy&&!conflict)show('端末内保存済み・同期待ち');schedule();}}};
}
