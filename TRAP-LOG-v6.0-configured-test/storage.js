/* TRAP LOG v6.0 — IndexedDB storage and ordered save queue. */
export function openStorage() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('TrapLogDB',1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('records'))request.result.createObjectStore('records');};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Database blocked'));
  });
}
export function readStorage(db,key){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('records','readonly');
    const request=tx.objectStore('records').get(key);
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=tx.onerror=()=>reject(tx.error||new Error('Read failed'));
  });
}
export function writeStorage(db,key,value){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('records','readwrite');
    tx.objectStore('records').put(value,key);
    tx.oncomplete=()=>resolve();
    tx.onabort=tx.onerror=()=>reject(tx.error||new Error('Write failed'));
  });
}
export function createSaveQueue(write,onStatus=()=>{}){
  let tail=Promise.resolve(),revision=0,latest=null;
  function save(value){
    const snapshot=structuredClone(value),id=++revision;
    latest=snapshot;
    onStatus({state:'saving'});
    const job=tail.then(async()=>{
      try{
        await write(snapshot);
        if(id===revision)onStatus({state:'saved',at:new Date().toISOString()});
      }catch(error){
        if(id===revision)onStatus({state:'failed',error});
        throw error;
      }
    });
    tail=job.catch(()=>{});
    return job;
  }
  return {save,retry:()=>latest===null?Promise.resolve():save(latest),flush:()=>tail};
}

// Commit local state and synchronization checkpoint in the same transaction.
export function writeStorageBatch(db,entries){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('records','readwrite'),store=tx.objectStore('records');
  for(const [key,value] of entries)store.put(value,key);
  tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error||new Error('Write failed'));
 });
}
