import {openStorage,readStorage,writeStorage,createSaveQueue,writeStorageBatch} from './storage.js?v=6.0.1';
import {setupCloud} from './cloud-sync.js?v=6.0.1';
import {pack,unpack,validatePacked,describeConflict} from './sync-state.js?v=6.0.1';
import {encode} from './sync-core.js?v=6.0.1';
'use strict';
const $=id=>document.getElementById(id), names=['好調感','技術面の自己評価','集中度','緊張度','満射への期待感','身体的疲労','精神的疲労'], types={f:'初矢命中',s:'二の矢命中',l:'左失中',c:'中央失中',r:'右失中'};
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const fresh=(old={})=>({id:crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random(),date:old.date||today(),place:old.place||'',rule:old.rule||'ISSF',entries:[],ratings:Array(7).fill(null),memo:'',finished:false});
let db,state,saver,activeEditor=null,cloud=null,cloudApplying=false,localRestoring=false;
const read=key=>readStorage(db,key);
const write=value=>writeStorage(db,'v55',value);
function status(t){$('status').textContent=t}
function change(fn,inline=false){if(!state||!saver||cloudApplying||localRestoring)return Promise.resolve(false);const next=structuredClone(state);fn(next);const before=new Map([state.draft,...state.rounds,...state.pending,...state.trash].map(r=>[r.id,JSON.stringify(r)]));for(const r of [next.draft,...next.rounds,...next.pending,...next.trash])if(before.get(r.id)!==JSON.stringify(r))r.updatedAt=new Date().toISOString();repair(next);state=next;render(inline);return saver.save(next).then(()=>true).catch(()=>false)}
function normalize(s){const n=structuredClone(s);n.schemaVersion=55;n.pending??=[];n.customPlaces??=[];n.trash??=[];repair(n);return n}
function repair(n){
 const unique=new Map();
 for(const r of [...n.rounds,...n.pending])if(r.id!==n.draft.id&&!unique.has(r.id))unique.set(r.id,r);
 n.pending=[];n.rounds=[];
 for(const r of unique.values()){r.finished=r.entries.length===25;(r.finished?n.rounds:n.pending).push(r)}
 n.draft.finished=n.draft.entries.length===25;
 if(n.draft.finished)n.rounds.push(structuredClone(n.draft));
}
function expire(s){s.trash=s.trash.filter(r=>Date.now()-r.deletedAt<30*86400000)}
function mergeState(current,incoming){const n=structuredClone(current);const map=new Map();for(const [key,items] of [['rounds',n.rounds],['pending',n.pending],['trash',n.trash],['draft',[n.draft]]])for(const r of items)map.set(r.id,{key,r});for(const [key,items] of [['rounds',incoming.rounds],['pending',[...incoming.pending,incoming.draft]],['trash',incoming.trash]])for(const r of items){if(key==='pending'&&(!hasDraft(r)||r.finished&&incoming.rounds.some(x=>x.id===r.id)))continue;const old=map.get(r.id);if(!old||(Number.isFinite(Date.parse(r.updatedAt))&&Number.isFinite(Date.parse(old.r.updatedAt))&&Date.parse(r.updatedAt)>Date.parse(old.r.updatedAt)))map.set(r.id,{key,r})}for(const k of ['rounds','pending','trash'])n[k]=[];for(const {key,r} of map.values()){if(key==='draft')n.draft=r;else n[key].push(r)}if(map.get(n.draft.id)?.key!=='draft')n.draft=fresh(n.draft);n.customPlaces=[...new Set([...n.customPlaces,...incoming.customPlaces])];for(const r of incoming.legacy)if(!n.legacy.some(x=>x.date===r.date&&x.note===r.note))n.legacy.push(r);repair(n);expire(n);return n}
function symbol(t,button=false){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 40 40');svg.setAttribute('aria-hidden','true');const color=button?'currentColor':t==='f'?'#86efac':t==='s'?'#93c5fd':t?'#fca5a5':'#75877e';function shape(tag,attrs){const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries({...attrs,stroke:color,'stroke-width':button?2.8:3.5,'stroke-linecap':'round',fill:'none'}))e.setAttribute(k,v);svg.append(e)}if(t==='f'||t==='s'){shape('path',{d:'M10 31 L30 9'});if(t==='s')shape('path',{d:'M10 9 L30 31'})}else if(t){shape('circle',{cx:20,cy:24,r:10});shape('path',{d:{l:'M20 24 L6 6',c:'M20 24 L20 3',r:'M20 24 L34 6'}[t]})}else shape('path',{d:'M12 20 H28'});return svg}
function grid(el,entries,active=false,onSelect=null,selected=null){
 el.replaceChildren();for(let i=0;i<25;i++){
  const t=entries[i],cell=document.createElement(onSelect?'button':'div');
  cell.className='cell '+(t||'')+(active&&i===entries.length?' next':'')+(selected===i?' chosen':'');
  cell.setAttribute('aria-label',`${i+1}：${types[t]||'未入力'}`);
  if(onSelect){cell.type='button';cell.disabled=i>entries.length;cell.onclick=()=>onSelect(i);cell.setAttribute('aria-pressed',String(selected===i));}
  const number=document.createElement('span');number.className='cellNumber';number.textContent=i+1;cell.append(number,symbol(t));el.append(cell)
 }
}
const score=r=>r.entries.filter(t=>t==='f'||t==='s').length;
function counts(r){return Object.keys(types).map(t=>`${types[t]}：${r.entries.filter(x=>x===t).length}`).join('　')}
function renderRule(value){const standard=['ISSF','国内'];const other=!standard.includes(value);$('rule').value=other?'その他':value;$('ruleOther').hidden=!other;if(document.activeElement!==$('ruleOther'))$('ruleOther').value=other&&value!=='その他'?value:'';}
function render(inline=false){
 const r=state.draft;renderPlaces();for(const k of ['date','memo'])if(document.activeElement!==$(k))$(k).value=r[k];renderRule(r.rule);
 $('round').textContent=String(roundNumber(r)).padStart(2,'0');$('score').textContent=r.finished?`${score(r)} / 25`:'– / 25';
 $('entryCount').textContent=`入力済み ${r.entries.length} / 25`;$('recordCompletion').textContent=completionText(r);$('recordCompletion').className=isComplete(r)?'complete':'incomplete';
 grid($('grid'),r.entries,!r.finished);$('entry').hidden=r.finished;$('review').hidden=!r.finished;$('finish').hidden=true;$('undo').disabled=!r.entries.length;
 $('hits').querySelectorAll('button').forEach(b=>b.disabled=r.finished);$('misses').querySelectorAll('button').forEach(b=>b.disabled=r.finished);
 $('summary').textContent=counts(r);$('ratingCount').textContent=`${ratingCount(r)}/7`;
 const nextLabel=isComplete(r)?'次のラウンドへ':'下書きを残して新規ラウンド';$('park').textContent=nextLabel;$('save').textContent=nextLabel;
 $('ratings').querySelectorAll('button').forEach(b=>{const on=r.ratings[+b.dataset.i]===+b.dataset.v;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on))});
 if(inline&&activeEditor&&activeEditor.panel?.isConnected){refreshEditor();renderStats()}else renderHistory();renderAnalysis()
}
function para(parent,t){const p=document.createElement('p');p.textContent=t;parent.append(p)}
function make(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el}
function btn(label,fn,cls=''){const b=make('button',cls,label);b.type='button';b.onclick=fn;return b}
function ratingCount(r){return r.ratings.filter(v=>v!==null).length}
function isComplete(r){return r.entries.length===25&&ratingCount(r)===7}
function completionText(r){if(isComplete(r))return '完了';const parts=[];if(r.entries.length<25)parts.push(`記録入力 ${r.entries.length}/25`);if(ratingCount(r)<7)parts.push(`主観評価 ${ratingCount(r)}/7`);return '未完了：'+parts.join('・')}
function allRecords(s=state){const map=new Map();for(const r of [...s.rounds,...s.pending])map.set(r.id,r);if(hasDraft(s.draft))map.set(s.draft.id,s.draft);return [...map.values()]}
function findRecord(id,s=state){return s.draft.id===id?s.draft:s.rounds.find(r=>r.id===id)||s.pending.find(r=>r.id===id)}
function roundNumber(r){const rs=allRecords().filter(x=>x.date===r.date);const i=rs.findIndex(x=>x.id===r.id);return i<0?rs.length+1:i+1}
function renderStats(){const rs=allRecords(),scored=state.rounds;const out=$('stats');out.replaceChildren();const group=make('div','statGrid');for(const [label,n,cls] of [['完了記録',rs.filter(isComplete).length,'complete'],['未完了記録',rs.filter(r=>!isComplete(r)).length,'incomplete']]){const card=make('div','statCard');card.append(make('small','',label),make('strong',cls,`${n} 件`));group.append(card)}out.append(group);para(out,scored.length?`${scored.length}ラウンド　平均 ${(scored.reduce((a,r)=>a+score(r),0)/scored.length).toFixed(2)}　最高 ${Math.max(...scored.map(score))}`:'保存済みラウンドなし')}
function renderHistory(){
 const list=$('historyList');list.replaceChildren();renderStats();const records=allRecords().sort((a,b)=>b.date.localeCompare(a.date)||roundNumber(b)-roundNumber(a));
 for(const done of [false,true]){
  const group=records.filter(r=>isComplete(r)===done);list.append(make('h3','historyHeading',`${done?'完了済み履歴':'未完了ラウンド'}（${group.length}件）`));
  if(!group.length)para(list,'該当する記録はありません。');
  for(const r of group){
   const card=make('article','historyCard');card.dataset.recordId=r.id;
   const head=make('div','historyHead'),meta=make('div','historyMeta'),right=make('div','historyRight');
   meta.append(make('strong','',r.date),make('small','',`${r.place||'施設未選択'}　${r.rule}`),make('small','',`ROUND ${String(roundNumber(r)).padStart(2,'0')}`));
   right.append(make('span',done?'complete':'incomplete',done?'完了':'未完了'),make('strong','historyScore',r.entries.length===25?`${score(r)} / 25`:'– / 25'));head.append(meta,right);card.append(head);
   const reason=make('p','incomplete reason',completionText(r));reason.hidden=done;card.append(reason);
   const details=make('details','historyDetail'),sum=make('summary','','記録の詳細');details.append(sum);const g=make('div','miniGrid');grid(g,r.entries);details.append(g);para(details,counts(r));para(details,names.map((n,i)=>`${n}：${r.ratings[i]??'未入力'}`).join('\n'));para(details,'メモ：'+(r.memo||'なし（任意）'));card.append(details);
   const actions=make('div','actionRow');if(!done)actions.append(btn('再開',()=>openEditor(r.id,'resume')));actions.append(btn('編集',()=>openEditor(r.id,'edit')),btn('削除',()=>{if(confirm('ゴミ箱へ移動しますか？')){activeEditor=null;change(s=>{const target=findRecord(r.id,s);if(!target)return;s.trash.push({...target,deletedAt:Date.now(),wasPending:target.entries.length<25});s.rounds=s.rounds.filter(x=>x.id!==r.id);s.pending=s.pending.filter(x=>x.id!==r.id);if(s.draft.id===r.id)s.draft=fresh(s.draft)})}},'dangerOutline'));card.append(actions);list.append(card);
   if(activeEditor?.id===r.id)mountEditor(card,r);
  }
 }
 for(const r of [...state.legacy].reverse())para(list,`旧記録 ${r.date}\n${r.note}`);
 renderTrash();
}
function renderTrash(){const trash=$('trashList');trash.replaceChildren();$('trashCount').textContent=`ゴミ箱（${state.trash.length}件）`;para(trash,'削除から30日間は復元できます。');if(!state.trash.length)para(trash,'ゴミ箱は空です。');
 for(const r of state.trash){const row=make('div','trashCard');para(row,`${r.date} ${r.place} 残り${Math.max(0,Math.ceil((r.deletedAt+30*86400000-Date.now())/86400000))}日`);const actions=make('div','actionRow');actions.append(btn('復元',()=>change(s=>{s.trash=s.trash.filter(x=>x.id!==r.id);const {deletedAt,wasPending,...record}=r;(record.entries.length<25?s.pending:s.rounds).push(record)})),btn('完全削除',()=>{if(confirm('完全削除しますか？ この操作は取り消せません。'))change(s=>{s.trash=s.trash.filter(x=>x.id!==r.id)})},'dangerOutline'));row.append(actions);trash.append(row)}
 const all=btn(`ゴミ箱を空にする（${state.trash.length}件）`,()=>{if(state.trash.length&&confirm(`${state.trash.length}件すべてを完全削除しますか？ この操作は取り消せません。`))change(s=>{s.trash=[]})},'dangerOutline wide');all.disabled=!state.trash.length;trash.append(all)
}
function download(name,content,mime){const url=URL.createObjectURL(new Blob([content],{type:mime}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function validRound(r,complete=false){return r&&['id','date','place','rule','memo'].every(k=>typeof r[k]==='string')&&Array.isArray(r.entries)&&r.entries.length<=25&&r.entries.every(t=>Object.hasOwn(types,t))&&typeof r.finished==='boolean'&&(!r.finished||r.entries.length===25)&&(!complete||r.finished)&&Array.isArray(r.ratings)&&r.ratings.length===7&&r.ratings.every(v=>v===null||[1,2,3,4,5].includes(v))}
const validLegacy=a=>Array.isArray(a)&&a.every(r=>r&&typeof r.date==='string'&&typeof r.note==='string');
function validState(s){return s&&validRound(s.draft)&&Array.isArray(s.rounds)&&s.rounds.every(r=>validRound(r,true))&&validLegacy(s.legacy)&&(!s.pending||Array.isArray(s.pending)&&s.pending.every(r=>validRound(r)))&&(!s.trash||Array.isArray(s.trash)&&s.trash.every(r=>validRound(r)&&Number.isFinite(r.deletedAt)))&&(!s.customPlaces||Array.isArray(s.customPlaces)&&s.customPlaces.every(v=>typeof v==='string'))}
function csvCell(v){let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
function exportCSV(){const rows=[['ID','日付','射撃場','ルール','得点',...Array.from({length:25},(_,i)=>i+1),...names,'メモ']];for(const r of state.rounds)rows.push([r.id,r.date,r.place,r.rule,score(r),...r.entries.map(t=>types[t]),...r.ratings,r.memo]);for(const r of state.legacy)rows.push(['旧記録',r.date,...Array(35).fill(''),r.note]);download('trap-log.csv','\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8')}
async function init(){try{try{await loadRanges();$('rangeNotice').textContent='原本掲載の施設一覧（営業状況は未確認）';}catch(e){$('rangeNotice').textContent='施設マスターを読み込めません。既存施設・手動登録は利用できます。';console.error(e)}db=await openStorage();state=await read('v55');if(!state){state=await read('v5');}if(!state){const old=await read('history');state={draft:fresh(),rounds:[],legacy:validLegacy(old)?old:[]};}if(!validState(state))throw Error('保存形式が不正');state=normalize(state);expire(state);await write(state);saver=createSaveQueue(async snapshot=>{snapshot.lastSavedAt=new Date().toISOString();await write(snapshot);cloud?.notify()},s=>{status(s.state==='saving'?'保存中…':s.state==='saved'?'保存済み '+new Date(s.at).toLocaleTimeString('ja-JP'):'保存失敗：再試行してください');$('retry').hidden=s.state!=='failed'});$('retry').onclick=()=>saver.retry().catch(()=>{});for(const [t,n] of Object.entries(types)){const b=document.createElement('button');b.className=t;b.append(symbol(t,true),n);b.onclick=()=>change(s=>{if(!s.draft.finished&&s.draft.entries.length<25)s.draft.entries.push(t)});$(t==='f'||t==='s'?'hits':'misses').append(b)}names.forEach((n,i)=>{const wrap=document.createElement('div');wrap.className='rating';wrap.append(n);const row=document.createElement('div');for(let v=1;v<=5;v++){const b=document.createElement('button');b.textContent=v;b.dataset.i=i;b.dataset.v=v;b.onclick=()=>change(s=>s.draft.ratings[i]=s.draft.ratings[i]===v?null:v);row.append(b)}wrap.append(row);$('ratings').append(wrap)});for(const k of ['date','place','memo'])$(k).addEventListener(k==='memo'?'input':'change',()=>{const v=$(k).value;change(s=>s.draft[k]=v)});$('rule').onchange=()=>{const v=$('rule').value;change(s=>s.draft.rule=v)};$('ruleOther').onchange=()=>{const v=$('ruleOther').value.trim();change(s=>s.draft.rule=v||'その他')};$('undo').onclick=()=>change(s=>s.draft.entries.pop());$('finish').onclick=()=>change(s=>{if(s.draft.entries.length===25)s.draft.finished=true});$('back').onclick=()=>change(s=>{s.draft.entries.pop();s.draft.finished=false});$('save').onclick=()=>change(s=>{if(!s.draft.finished)return;s.draft=fresh(s.draft)});for(const t of ['record','history','analysis'])$(t+'Tab').onclick=()=>showTab(t);$('addPlace').onclick=()=>{const v=prompt('射撃場名')?.trim();if(v)change(s=>{s.customPlaces??=[];const value=canonicalPlace(v);if(!matchingMaster(value)&&!s.customPlaces.includes(value))s.customPlaces.push(value);s.draft.place=value})};$('park').onclick=()=>change(s=>{if(hasDraft(s.draft)){if(!s.draft.finished)s.pending.push(s.draft);s.draft=fresh(s.draft)}});for(const k of ['period','filterPlace','filterRule'])$(k).onchange=()=>{renderAnalysis()};$('backup').onclick=()=>download('trap-log.json',JSON.stringify({version:55,exportedAt:new Date().toISOString(),state},null,2),'application/json');$('csv').onclick=exportCSV;$('restore').onclick=()=>$('file').click();$('file').onchange=async()=>{try{const f=$('file').files[0];if(!f)return;const data=JSON.parse(await f.text());let incoming;if([5,55].includes(data.version)&&validState(data.state))incoming=data.state;else if(data.version===1&&validLegacy(data.records))incoming={draft:fresh(),rounds:[],legacy:data.records};else throw Error('非対応の形式');incoming=normalize(incoming);expire(incoming);const mode=prompt('復元方法：1＝統合、2＝上書き（取消で中止）','1');if(mode==='1'||mode==='2'&&confirm('全データを上書きしますか？')){if(cloudApplying)throw Error('同期反映中です。再度お試しください。');localRestoring=true;const next=mode==='1'?mergeState(state,incoming):incoming;await saver.flush();await write(next);state=next;activeEditor=null;saver=createSaveQueue(async snapshot=>{snapshot.lastSavedAt=new Date().toISOString();await write(snapshot);cloud?.notify()},s=>{status(s.state==='saving'?'保存中…':s.state==='saved'?'保存済み '+new Date(s.at).toLocaleTimeString('ja-JP'):'保存失敗：再試行してください');$('retry').hidden=s.state!=='failed'});$('retry').hidden=true;render();status('復元完了');cloud?.notify()}}catch(e){alert('復元できません：'+e.message)}finally{localRestoring=false;$('file').value=''}};render();status(state.lastSavedAt?'保存済み '+new Date(state.lastSavedAt).toLocaleTimeString('ja-JP'):'読み込み完了');initCloud()}catch(e){status('読み込み失敗：'+e.message);console.error(e)}}

function hasDraft(r){return r.entries.length||r.memo.trim()||r.ratings.some(v=>v!==null)}
function showTab(t){if(t!=='history'&&activeEditor){activeEditor=null;renderHistory()}for(const k of ['record','history','analysis'])$(k).hidden=k!==t;if(t==='analysis')renderAnalysis();if(t==='history'&&state.trash.some(r=>Date.now()-r.deletedAt>=30*86400000))change(expire)}
let rangeMaster=[], rangeNames=new Map(), rangeLookup=new Map();
const rangeLabel=r=>`${r.name}（${r.prefecture}）`;
async function loadRanges(){
 const res=await fetch('./ranges.json?v=6.0.1');
 if(!res.ok)throw Error('施設マスター HTTP '+res.status);
 const data=await res.json();
 if(!Array.isArray(data.ranges)||data.ranges.some(r=>typeof r.id!=='string'||typeof r.name!=='string'||typeof r.prefecture!=='string'||!['listed','closed','uncertain'].includes(r.status)||!Number.isInteger(r.prefectureOrder)))throw Error('施設マスター形式不正');
 rangeMaster=data.ranges;
 rangeNames=new Map();rangeLookup=new Map();
 for(const r of rangeMaster)rangeNames.set(r.name,(rangeNames.get(r.name)||0)+1);
 for(const r of rangeMaster){rangeLookup.set(masterValue(r),r);rangeLookup.set(rangeLabel(r),r)}
}
function masterValue(r){return rangeNames.get(r.name)===1?r.name:rangeLabel(r)}
function matchingMaster(value){return rangeLookup.get(value)}
function canonicalPlace(value){const r=matchingMaster(value);return r?masterValue(r):value}
function placeChoices(extra=[]){
 const used=[...state.rounds,...state.pending,state.draft,...state.trash];
 const known=[...new Set([...state.customPlaces,...used.map(r=>r.place),...extra].filter(Boolean))];
 const choices=new Map();
 for(const r of rangeMaster){
  const value=masterValue(r);
  if(r.status==='closed'&&!known.some(k=>canonicalPlace(k)===value))continue;
  choices.set(value,{value,label:rangeLabel(r)+(r.status==='uncertain'?' ［閉場？］':r.status==='closed'?' ［閉場・既存記録］':''),order:r.prefectureOrder,sortName:r.name});
 }
 for(const v of known){const value=canonicalPlace(v);if(!choices.has(value))choices.set(value,{value,label:value+((rangeNames.get(value)||0)>1?' ［都道府県未設定］':''),order:999,sortName:value})}
 const counts=new Map(),recents=new Map();
 for(const r of state.rounds){const key=canonicalPlace(r.place);counts.set(key,(counts.get(key)||0)+1);if(r.date>(recents.get(key)||''))recents.set(key,r.date)}
 return [...choices.values()].sort((a,b)=>(counts.get(b.value)||0)-(counts.get(a.value)||0)||(recents.get(b.value)||'').localeCompare(recents.get(a.value)||'')||a.order-b.order||a.sortName.localeCompare(b.sortName,'ja')||a.value.localeCompare(b.value,'ja'));
}
function options(el,values,selected,first){el.replaceChildren();if(first!==undefined)el.add(new Option(first,''));for(const v of values)el.add(new Option(v,v));el.value=selected||''}
function placeOptions(el,selected,first,extra=[]){
 el.replaceChildren();el.add(new Option(first,''));
 for(const r of placeChoices([...extra,selected]))el.add(new Option(r.label,r.value));
 el.value=canonicalPlace(selected)||'';
}
function renderPlaces(){if(document.activeElement!==$('place'))placeOptions($('place'),state.draft.place,'選択してください')}
function openEditor(id,mode){
 const r=findRecord(id);if(!r)return;
 activeEditor={id,mode,selected:null,memoOpen:mode==='edit'||r.entries.length===25};renderHistory();
 activeEditor.panel.scrollIntoView({behavior:'smooth',block:'start'});
}
function closeEditor(){activeEditor=null;renderHistory()}
function editChange(fn){if(!activeEditor)return;const id=activeEditor.id;return change(s=>{const r=findRecord(id,s);if(r)fn(r,s)},true)}
function mountEditor(card,r){
 const ed=activeEditor,panel=make('div','inlineEditor');ed.panel=panel;ed.card=card;
 const top=make('div','editorTop');top.append(make('strong','',ed.mode==='resume'?'記録を再開':'記録を編集'),btn('閉じる',closeEditor));panel.append(top);
 const meta=make('div','editorMeta');function field(label,control){const l=make('label','',label);l.append(control);meta.append(l)}
 const date=make('input');date.type='date';date.value=r.date;date.onchange=()=>{if(date.value)editChange(x=>{x.date=date.value})};field('日付',date);
 const place=make('select');placeOptions(place,r.place,'選択してください');place.onchange=()=>editChange(x=>{x.place=place.value});field('射撃場',place);
 const rule=make('select');for(const v of ['ISSF','国内','その他'])rule.add(new Option(v,v));const other=make('input');other.placeholder='ルール名';other.setAttribute('aria-label','その他のルール名');rule.value=['ISSF','国内'].includes(r.rule)?r.rule:'その他';other.hidden=rule.value!=='その他';other.value=other.hidden||r.rule==='その他'?'':r.rule;
 rule.onchange=()=>{other.hidden=rule.value!=='その他';if(other.hidden)other.value='';editChange(x=>{x.rule=rule.value==='その他'?other.value.trim()||'その他':rule.value})};other.oninput=()=>editChange(x=>{x.rule=other.value.trim()||'その他'});field('ルール',rule);meta.append(other);panel.append(meta);
 const overview=make('div','roundOverview');const rb=make('div'),sb=make('div');ed.round=make('strong','roundValue');ed.score=make('strong','scoreValue');rb.append(make('small','','ROUND'),ed.round);sb.append(make('small','','SCORE'),ed.score);overview.append(rb,sb);panel.append(overview);
 ed.grid=make('div','miniGrid editorGrid');panel.append(ed.grid);ed.entryCount=make('p','entryCount');panel.append(ed.entryCount);
 ed.selection=make('div','selectionBox');ed.selectionLabel=make('span');ed.selection.append(ed.selectionLabel,btn('取消',()=>{ed.selected=null;refreshEditor()}));panel.append(ed.selection);
 const hit=make('div','buttons'),miss=make('div','buttons');ed.buttons=[];
 for(const [t,label] of Object.entries(types)){const b=btn('',()=>{const i=ed.selected;ed.selected=null;editChange(x=>{if(i!==null&&i<x.entries.length)x.entries[i]=t;else if(x.entries.length<25)x.entries.push(t)});},t);b.append(symbol(t,true),label);ed.buttons.push(b);(t==='f'||t==='s'?hit:miss).append(b)}panel.append(hit,miss);
 ed.undo=btn('直前の入力を取り消す',()=>{ed.selected=null;editChange(x=>{x.entries.pop()})},'wide');panel.append(ed.undo);
 const details=make('details','editorRatings');details.open=ed.memoOpen;details.ontoggle=()=>{ed.memoOpen=details.open};ed.ratingTitle=make('summary','','主観評価・メモ');details.append(ed.ratingTitle);ed.ratings=[];
 names.forEach((name,i)=>{const wrap=make('div','rating'),row=make('div');wrap.append(name,row);for(let v=1;v<=5;v++){const b=btn(String(v),()=>editChange(x=>{x.ratings[i]=x.ratings[i]===v?null:v}));ed.ratings.push({b,i,v});row.append(b)}details.append(wrap)});
 const label=make('label','','自由記述メモ（任意）'),memo=make('textarea');memo.rows=4;memo.value=r.memo;memo.oninput=()=>editChange(x=>{x.memo=memo.value});label.append(memo);details.append(label);panel.append(details);
 ed.completion=make('p','completionBox');panel.append(ed.completion,btn('保存して閉じる',async()=>{await saver.flush();if(!$('retry').hidden){alert('保存できていません。保存を再試行してください。');return}closeEditor()},'wide primary'));
 card.append(panel);card.querySelector('.historyDetail').open=false;refreshEditor();
}
function refreshEditor(){const ed=activeEditor;if(!ed)return;const r=findRecord(ed.id);if(!r)return;
 if(ed.selected!==null&&ed.selected>=r.entries.length)ed.selected=null;
 ed.round.textContent=String(roundNumber(r)).padStart(2,'0');ed.score.textContent=r.entries.length===25?`${score(r)} / 25`:'– / 25';
 grid(ed.grid,r.entries,true,i=>{ed.selected=i<r.entries.length?i:null;refreshEditor()},ed.selected);ed.entryCount.textContent=`入力済み ${r.entries.length} / 25`;
 ed.selection.hidden=ed.selected===null;ed.selectionLabel.textContent=ed.selected===null?'':`${ed.selected+1}番の記録を修正：入力ボタンを選択`;
 ed.buttons.forEach(b=>b.disabled=r.entries.length===25&&ed.selected===null);ed.undo.disabled=!r.entries.length;
 ed.ratingTitle.textContent=`主観評価・メモ（${ratingCount(r)}/7）`;for(const {b,i,v} of ed.ratings){const on=r.ratings[i]===v;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on))}
 ed.completion.textContent=completionText(r);ed.completion.className='completionBox '+(isComplete(r)?'complete':'incomplete');
 const meta=ed.card.querySelector('.historyMeta');meta.children[0].textContent=r.date;meta.children[1].textContent=`${r.place||'施設未選択'}　${r.rule}`;meta.children[2].textContent=`ROUND ${String(roundNumber(r)).padStart(2,'0')}`;
 const right=ed.card.querySelector('.historyRight');right.children[0].textContent=isComplete(r)?'完了':'未完了';right.children[0].className=isComplete(r)?'complete':'incomplete';right.children[1].textContent=r.entries.length===25?`${score(r)} / 25`:'– / 25';const reason=ed.card.querySelector('.reason');reason.hidden=isComplete(r);reason.textContent=completionText(r);const detail=ed.card.querySelector('.historyDetail');grid(detail.querySelector('.miniGrid'),r.entries);const ps=detail.querySelectorAll('p');ps[0].textContent=counts(r);ps[1].textContent=names.map((n,i)=>`${n}：${r.ratings[i]??'未入力'}`).join('\n');ps[2].textContent='メモ：'+(r.memo||'なし（任意）');
}
function periodStart(value,now=new Date()){
 const d=new Date(now.getFullYear(),now.getMonth(),now.getDate());if(value==='7d')d.setDate(d.getDate()-6);else{const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()-(value==='1y'?12:parseInt(value)));d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()))}return dateKey(d)
}
function dateKey(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function dateRange(start,end){if(!start||!end)return '対象データなし';const year=start.slice(0,4)!==end.slice(0,4)||end.slice(0,4)!==today().slice(0,4);const fmt=d=>`${year?d.slice(0,4)+'年':''}${Number(d.slice(5,7))}月${Number(d.slice(8,10))}日`;return `${fmt(start)} ～ ${fmt(end)}`}
function renderAnalysis(){
 const p=$('period'),fp=$('filterPlace'),fr=$('filterRule');placeOptions(fp,fp.value,'すべて');options(fr,[...new Set(state.rounds.map(r=>r.rule))],fr.value,'すべて');
 let rs=state.rounds.filter(r=>(!fp.value||canonicalPlace(r.place)===fp.value)&&(!fr.value||r.rule===fr.value)).sort((a,b)=>a.date.localeCompare(b.date));let start,end;
 if(['4','8'].includes(p.value))rs=rs.slice(-Number(p.value));else if(p.value!=='all'){start=periodStart(p.value);end=today();rs=rs.filter(r=>r.date>=start&&r.date<=end)}
 $('periodDates').textContent=dateRange(start||rs[0]?.date,end||rs[rs.length-1]?.date);$('periodCount').textContent=`${rs.length}ラウンド`;
 const out=$('analysisBody');out.replaceChildren();if(!rs.length){para(out,'対象データなし');return}
 const sum=rs.reduce((a,r)=>a+score(r),0);const group=make('div','statGrid');for(const [label,v] of [['平均スコア',(sum/rs.length).toFixed(2)+' 点'],['最高スコア',Math.max(...rs.map(score))+' 点'],['命中率',(sum/(25*rs.length)*100).toFixed(1)+'%'],['ラウンド数',rs.length+' R']]){const c=make('div','statCard');c.append(make('small','',label),make('strong','',v));group.append(c)}out.append(group,make('h3','','スコア推移'));renderScoreChart(out,rs);
 out.append(make('h3','','方向別失中数'));const graph=make('div','missChart');const vals=['l','c','r'].map(t=>rs.reduce((a,r)=>a+r.entries.filter(x=>x===t).length,0));const max=Math.max(1,...vals);for(const [i,t] of ['l','c','r'].entries()){const row=make('div','missRow'),label=make('div','missLabel');label.append(symbol(t),make('small','',['左','中央','右'][i]));const track=make('div','missTrack'),bar=make('div','missBar');bar.style.width=`${100*vals[i]/max}%`;track.append(bar);row.append(label,track,make('strong','',`${vals[i]} 枚`));graph.append(row)}graph.append(make('p','missTotal',`合計失中数　${vals.reduce((a,b)=>a+b,0)} 枚`));out.append(graph);
 out.append(make('h3','','主観評価平均'));names.forEach((n,i)=>{const vs=rs.map(r=>r.ratings[i]).filter(v=>v!==null);para(out,n+'：'+(vs.length?(vs.reduce((a,b)=>a+b,0)/vs.length).toFixed(1):'—'))});para(out,'25枚入力済みの記録を集計。主観評価の未入力項目は平均から除外します。')
}

function renderScoreChart(out,rs){
 const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
 const w=Math.max(300,rs.length*28+64), h=190, left=38,right=w-20,top=14,bottom=156;
 const x=i=>rs.length===1?(left+right)/2:left+i*(right-left)/(rs.length-1), y=v=>bottom-v*(bottom-top)/25;
 svg.setAttribute('viewBox',`0 0 ${w} ${h}`);svg.setAttribute('width',String(w));svg.setAttribute('height',String(h));svg.setAttribute('role','img');svg.setAttribute('aria-label','保存済みスコアの時系列グラフ');
 const draw=(tag,attrs,text)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;svg.append(e);return e};
 for(let v=0;v<=25;v+=5){draw('line',{x1:left,y1:y(v),x2:right,y2:y(v),stroke:'#60786a','stroke-width':.7});draw('text',{x:left-8,y:y(v)+4,'text-anchor':'end',fill:'#eef5ef','font-size':11},v)}
 if(rs.length>1)draw('polyline',{points:rs.map((r,i)=>`${x(i)},${y(score(r))}`).join(' '),fill:'none',stroke:'#93c5fd','stroke-width':2,'stroke-linejoin':'round'});
 rs.forEach((r,i)=>{const point=draw('circle',{cx:x(i),cy:y(score(r)),r:3.6,fill:'#93c5fd'});const title=document.createElementNS(ns,'title');title.textContent=`${r.date}：${score(r)}/25`;point.append(title);if(rs.length<=12||i===0||i===rs.length-1||i%Math.ceil(rs.length/10)===0)draw('text',{x:x(i),y:bottom+16,'text-anchor':'middle',fill:'#eef5ef','font-size':10},`${i+1}`);});
 const wrap=document.createElement('div');wrap.className='scoreChart';wrap.append(svg);out.append(wrap);const detail=document.createElement('details');const summary=document.createElement('summary');summary.textContent='グラフの元データ（古い順）';detail.append(summary);rs.forEach((r,i)=>para(detail,`${i+1}. ${r.date}　${score(r)}/25`));out.append(detail);
}

function initCloud(){
 try{cloud=setupCloud({
  readCheckpoint:key=>read(key),writeCheckpoint:(key,value)=>writeStorage(db,key,value),
  validate:map=>validatePacked(map,validRound,validLegacy),describe:describeConflict,
  capture:async()=>{await saver.flush();if(!$('retry').hidden||localRestoring)throw Error('端末内保存の完了を待ってください。');const map=pack(state);validatePacked(map,validRound,validLegacy);return {map}},
  apply:async(capture,result,key,checkpoint)=>{
   await saver.flush();if(!$('retry').hidden)throw Error('端末内保存の再試行が必要です。');
   if(localRestoring||encode(pack(state))!==encode(capture.map))return false;
   if(encode(result)===encode(capture.map)){await writeStorage(db,key,checkpoint);return true;}
   const focused=document.activeElement;if(activeEditor||focused?.matches('input,textarea,select'))return false;
   const next=unpack(result,state,fresh);repair(next);if(!validState(next))throw Error('統合データの形式が不正です。');
   cloudApplying=true;document.querySelector('main').inert=true;
   try{next.lastSavedAt=new Date().toISOString();await writeStorageBatch(db,[['v55',next],[key,checkpoint]]);state=next;render();status('保存済み '+new Date(next.lastSavedAt).toLocaleTimeString('ja-JP'));return true;}
   finally{cloudApplying=false;document.querySelector('main').inert=false;}
  }
 });}catch(e){console.error(e);$('cloudStatus').textContent='同期初期化に失敗しました。端末内保存は利用できます。';}
}

init();if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(console.error));
