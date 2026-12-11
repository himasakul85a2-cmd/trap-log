/* Generic three-way synchronization for JSON-compatible records. */
export const MAX_BYTES=750000;
const clone=x=>x===undefined?undefined:structuredClone(x);
export function stable(x){
 if(x===undefined)return undefined;
 if(x===null||typeof x!=='object')return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(stable).join(',')+']';
 return '{'+Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';
}
export const equal=(a,b)=>stable(a)===stable(b);
export function encode(map){const payload=stable([...map].sort(([a],[b])=>a<b?-1:a>b?1:0));if(new TextEncoder().encode(payload).length>MAX_BYTES)throw Error('クラウド同期容量の上限に達しました。端末内データは保持されています。');return payload;}
export function decode(payload){if(typeof payload!=='string'||new TextEncoder().encode(payload).length>MAX_BYTES)throw Error('クラウドデータの形式または容量が不正です。');const items=JSON.parse(payload);if(!Array.isArray(items)||items.some(x=>!Array.isArray(x)||x.length!==2||typeof x[0]!=='string'||x[1]===null||typeof x[1]!=='object'||Array.isArray(x[1])))throw Error('クラウドデータの形式が不正です。');const map=new Map(items);if(map.size!==items.length)throw Error('クラウドデータに重複IDがあります。');return map;}
export function merge(base,local,remote,preference=null,expected=null){
 const result=new Map(),conflicts=[];const keys=[...new Set([...base.keys(),...local.keys(),...remote.keys()])].sort();
 for(const key of keys){const b=base.get(key),l=local.get(key),r=remote.get(key);let value;
  if(equal(l,r))value=l;else if(equal(l,b))value=r;else if(equal(r,b))value=l;else{conflicts.push({key,local:clone(l)??null,remote:clone(r)??null,base:clone(b)??null});value=preference==='remote'?r:l;}
  if(value!==undefined)result.set(key,clone(value));
 }
 const signature=stable(conflicts);return {result,conflicts,signature,blocked:conflicts.length>0&&(!['local','remote'].includes(preference)||signature!==expected)};
}
// If local data changed while a request was running, acknowledge only values
// known to have been uploaded from the captured local snapshot. Remote-only
// changes remain pending for the next merge, including remote deletions.
export function partialBase(base,captured,result){const out=new Map(base);for(const k of new Set([...base.keys(),...captured.keys(),...result.keys()]))if(equal(captured.get(k),result.get(k))){if(result.has(k))out.set(k,clone(result.get(k)));else out.delete(k);}return out;}
