export async function api(path, options={}) {
  const response=await fetch('/api'+path,{credentials:'same-origin',headers:{'Content-Type':'application/json'},cache:'no-store',...options,body:options.body===undefined?undefined:JSON.stringify(options.body)});
  const data=await response.json().catch(()=>({error:'Respuesta inválida del servidor'}));
  if (!response.ok) { const error=new Error(data.error||'Error de conexión'); error.status=response.status; throw error; }
  return data;
}

const DB='kairos-ventas-pendientes';
function database() { return new Promise((resolve,reject)=>{ const request=indexedDB.open(DB,1); request.onupgradeneeded=()=>request.result.createObjectStore('operaciones',{keyPath:'id'}); request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error); }); }
async function store(mode,action) { const db=await database(); return new Promise((resolve,reject)=>{ const tx=db.transaction('operaciones',mode), os=tx.objectStore('operaciones'); const result=action(os); tx.oncomplete=()=>{db.close();resolve(result.result)}; tx.onerror=()=>{db.close();reject(tx.error)}; }); }
export async function pending() { const db=await database(); return new Promise((resolve,reject)=>{ const tx=db.transaction('operaciones','readonly'); const req=tx.objectStore('operaciones').getAll(); req.onsuccess=()=>{db.close();resolve(req.result.sort((a,b)=>a.created-b.created))};req.onerror=()=>{db.close();reject(req.error)}; }); }
export const enqueue=op=>store('readwrite',os=>os.put(op));
export const dequeue=id=>store('readwrite',os=>os.delete(id));
let flushing=false;
export async function flush(onChange=()=>{}) {
  if(flushing)return;
  flushing=true;
  try {
  for (const op of await pending()) {
    try { await api(`/jornadas/${op.jornadaId}/movimientos`,{method:'POST',body:op.body}); await dequeue(op.id); onChange(); }
    catch (error) { if (!navigator.onLine || !error.status || error.status>=500 || error.status===401) break; op.error=error.message; await enqueue(op); onChange(); break; }
  }
  } finally { flushing=false; }
}
