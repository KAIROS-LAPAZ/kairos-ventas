import {it,expect} from 'vitest';
import {createServer} from 'node:http';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scryptSync,randomUUID} from 'node:crypto';
import {localApi} from '../scripts/local-api.mjs';
it('acceso, venta, precio histórico, corrección y persistencia local',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'kv-test-'));mkdirSync(join(dir,'.local'));const salt=Buffer.alloc(16,1);writeFileSync(join(dir,'.local/acceso.json'),JSON.stringify({salt:salt.toString('hex'),hash:scryptSync('246810',salt,32).toString('hex')}));
 const server=createServer(localApi(dir));await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}/api`;let cookie='';
 const req=async(p,method='GET',body)=>{const r=await fetch(base+p,{method,headers:{cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,data:await r.json()}};
 try{
 expect((await req('/jornadas')).status).toBe(401);expect((await req('/session','POST',{pin:'wrong'})).status).toBe(401);expect((await req('/session','POST',{pin:'246810'})).status).toBe(200);
 const j=(await req('/jornadas','POST',{nombre:'Prueba',fecha:'2026-12-05',productos:[{nombre:'Agua',precio:'10'}]})).data;
 const p=(await req('/jornadas/'+j.id)).data.productos[0];const sale={id:randomUUID(),productoId:p.id,tipo:'venta',cantidad:5,metodo:'efectivo'};
 await req(`/jornadas/${j.id}/movimientos`,'POST',sale);await req(`/jornadas/${j.id}/movimientos`,'POST',sale);
 await req(`/jornadas/${j.id}/productos/${p.id}`,'PATCH',{nombre:'Agua',precio:'15'});
 await req(`/jornadas/${j.id}/movimientos`,'POST',{...sale,id:randomUUID()});
 expect((await req('/jornadas')).data[0].ingresos_centavos).toBe(12500);
 await req(`/jornadas/${j.id}/movimientos`,'POST',{...sale,id:randomUUID(),tipo:'correccion',cantidad:1,ventaId:sale.id});
 expect((await req('/jornadas')).data[0].ingresos_centavos).toBe(11500);
 await req(`/jornadas/${j.id}`,'PATCH',{estado:'finalizada'});
 expect((await req(`/jornadas/${j.id}/movimientos`,'POST',{...sale,id:randomUUID()})).status).toBe(400);
 }finally{await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true})}
});
