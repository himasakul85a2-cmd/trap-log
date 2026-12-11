/* Adapter for the existing local record store. No network access here. */
import {stable} from './sync-core.js?v=6.0.1';
const hasContent=r=>r.entries.length>0||r.memo.trim()!==''||r.ratings.some(v=>v!==null);
const legacyKey=r=>'legacy:'+stable([r.date,r.note]);
const recordKey=r=>'record:'+r.id;
export function pack(state){
 const out=new Map();
 for(const r of [...state.rounds,...state.pending,...(hasContent(state.draft)?[state.draft]:[])])out.set(recordKey(r),{type:'record',location:'live',record:structuredClone(r)});
 for(const r of state.trash){const key=recordKey(r);if(out.has(key))throw Error('端末内に重複した削除状態があります。');out.set(key,{type:'record',location:'trash',record:structuredClone(r)});}
 for(const name of state.customPlaces)out.set('place:'+name,{type:'place',name});
 for(const r of state.legacy)out.set(legacyKey(r),{type:'legacy',record:structuredClone(r)});
 return out;
}
export function validatePacked(map,validRound,validLegacy){
 for(const [key,v] of map){
  if(v.type==='record'){
   const r=v.record;if(!validRound(r)||key!==recordKey(r)||!['live','trash'].includes(v.location)||r.finished!==(r.entries.length===25)||v.location==='trash'&&!Number.isFinite(r.deletedAt)||v.location==='live'&&Object.hasOwn(r,'deletedAt'))throw Error('クラウド記録の形式が不正です。');
  }else if(v.type==='place'){if(typeof v.name!=='string'||key!=='place:'+v.name)throw Error('クラウド登録データが不正です。');}
  else if(v.type==='legacy'){if(!validLegacy([v.record])||key!==legacyKey(v.record))throw Error('クラウド旧記録が不正です。');}
  else throw Error('未対応のクラウドデータ形式です。');
 }
}
export function unpack(map,current,fresh){
 const n=structuredClone(current);n.rounds=[];n.pending=[];n.trash=[];n.customPlaces=[];n.legacy=[];
 const key=recordKey(current.draft),active=map.get(key);n.draft=active?.location==='live'?structuredClone(active.record):hasContent(current.draft)?fresh(current.draft):structuredClone(current.draft);
 // Preserve the relative order of existing records; newly received records are appended in date order.
 const existing=[...current.rounds,...current.pending,...current.trash].map(recordKey);const order=new Map(existing.map((k,i)=>[k,i]));
 const items=[...map].sort(([a,v],[b,w])=>(order.get(a)??Infinity)-(order.get(b)??Infinity)||String(v.record?.date||'').localeCompare(String(w.record?.date||''))||String(v.record?.updatedAt||'').localeCompare(String(w.record?.updatedAt||''))||a.localeCompare(b));
 for(const [k,v] of items){
  if(v.type==='place')n.customPlaces.push(v.name);else if(v.type==='legacy')n.legacy.push(structuredClone(v.record));else{
   const r=structuredClone(v.record);if(v.location==='trash')n.trash.push(r);else if(k!==key||active?.location!=='live')(r.finished?n.rounds:n.pending).push(r);
  }
 }
 if(n.draft.finished)n.rounds.push(structuredClone(n.draft));return n;
}
export function describeConflict(c){const a=c.local?.record,b=c.remote?.record;const one=a||b;return one?`${one.date||'日付なし'}｜${c.local===null?'端末：削除':c.local?.location==='trash'?'端末：ゴミ箱':'端末：記録あり'}／${c.remote===null?'クラウド：削除':c.remote?.location==='trash'?'クラウド：ゴミ箱':'クラウド：記録あり'}`:'登録データの競合';}
