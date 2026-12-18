export interface LocalStore<T> {
  get(key:string):Promise<T|undefined>;
  put(key:string,value:T):Promise<void>;
  list():Promise<{key:string;value:T}[]>;
  remove(key:string):Promise<void>;
}
/** Host-specific database, structured-clone data only. Never creates a remote service. */
export function createLocalStore<T>(name:string,validate:(value:unknown)=>T):LocalStore<T> {
  const open=()=>new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(name,1);
    request.onupgradeneeded=()=>{request.result.createObjectStore('documents');};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(new Error('Stockage local indisponible : '+request.error?.message));
    request.onblocked=()=>reject(new Error('Fermez les autres onglets de cet atelier pour ouvrir le stockage.'));
  });
  async function transaction<R>(mode:IDBTransactionMode,work:(store:IDBObjectStore,done:(value:R)=>void)=>void):Promise<R> {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('documents',mode);let result:R;
      tx.oncomplete=()=>{db.close();resolve(result);};
      tx.onerror=tx.onabort=()=>{db.close();reject(new Error('Sauvegarde locale impossible : '+(tx.error?.message??'données invalides ou quota dépassé.')));};
      try{work(tx.objectStore('documents'),value=>{result=value;});}catch(error){tx.abort();reject(error);}
    });
  }
  return {
    get(key){return transaction<T|undefined>('readonly',(store,done)=>{const r=store.get(key);r.onsuccess=()=>{try{done(r.result===undefined?undefined:validate(r.result));}catch{r.transaction?.abort();}};});},
    put(key,value){
      const valid=validate(value);if(JSON.stringify(valid).length>25_000_000)return Promise.reject(new Error('Sauvegarde trop volumineuse (25 Mo maximum).'));
      return transaction<void>('readwrite',(store,done)=>{store.put(valid,key);done(undefined);});
    },
    list(){return transaction<{key:string;value:T}[]>('readonly',(store,done)=>{
      const values:{key:string;value:T}[]=[];const request=store.openCursor();
      request.onsuccess=()=>{const cursor=request.result;if(!cursor){done(values);return;}try{values.push({key:String(cursor.key),value:validate(cursor.value)});cursor.continue();}catch{request.transaction?.abort();}};
    });},
    remove(key){return transaction<void>('readwrite',(store,done)=>{store.delete(key);done(undefined);});},
  };
}
