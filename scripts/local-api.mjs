import fs from 'node:fs';
import path from 'node:path';
import {randomUUID,randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';

export function localApi(root) {
 const dir=path.join(root,'.local'), file=path.join(dir,'ventas.json'), configFile=path.join(dir,'acceso.json');
 const sessions=new Map(), attempts=new Map();
 const read=()=>fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{jornadas:[],productos:[],movimientos:[]};
 const save=data=>{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(data));fs.renameSync(file+'.tmp',file)};
 const amount=v=>{if(v===''||v==null)return null;if(!/^\d{1,6}(\.\d{1,2})?$/.test(String(v)))throw Error('Importe inválido');return Math.round(Number(v)*100)};
 const name=v=>{if(typeof v!=='string'||!v.trim()||v.length>120)throw Error('Nombre inválido');return v.trim()};
 const product=(b,j)=>({id:randomUUID(),jornada_id:j,nombre:name(b.nombre),precio_centavos:amount(b.precio),costo_centavos:amount(b.costo),existencias_iniciales:b.existencias===''||b.existencias==null?null:Number(b.existencias),categoria:b.categoria||'',imagen:b.imagen||'',retirado:false,creado:new Date().toISOString()});
 const validate=p=>{if(p.precio_centavos===null)throw Error('Precio obligatorio');if(p.existencias_iniciales!==null&&(!Number.isInteger(p.existencias_iniciales)||p.existencias_iniciales<0))throw Error('Existencias inválidas');return p};
 return async(req,res,next)=>{
  if(!req.url.startsWith('/api/'))return next();
  const send=(status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data))};
  try{
   if(!fs.existsSync(configFile))return send(503,{error:'Falta configuración local de acceso'});
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1000000)return send(413,{error:'Solicitud demasiado grande'})}
   const b=raw?JSON.parse(raw):{}, parts=req.url.split('?')[0].split('/').filter(Boolean).slice(1), method=req.method;
   const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('kv_local='))?.slice(9);
   const authorized=sessions.has(token)&&sessions.get(token)>Date.now();
   if(parts[0]==='session'){
    if(method==='GET')return send(200,{authorized,configured:true});
    if(method==='DELETE'){sessions.delete(token);return send(200,{ok:true},{'Set-Cookie':'kv_local=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'})}
    if(method==='POST'){
     const ip=req.socket.remoteAddress, a=attempts.get(ip)||{n:0,start:Date.now()};if(Date.now()-a.start>900000){a.n=0;a.start=Date.now()}a.n++;attempts.set(ip,a);if(a.n>10)return send(429,{error:'Demasiados intentos. Espera 15 minutos.'});
     const c=JSON.parse(fs.readFileSync(configFile,'utf8')), hash=scryptSync(String(b.pin||''),Buffer.from(c.salt,'hex'),32);
     if(!timingSafeEqual(hash,Buffer.from(c.hash,'hex')))return send(401,{error:'PIN incorrecto'});
     attempts.delete(ip);const t=randomBytes(32).toString('hex');sessions.set(t,Date.now()+2592000000);return send(200,{authorized:true},{'Set-Cookie':`kv_local=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`});
    }
   }
   if(!authorized)return send(401,{error:'Acceso no autorizado'});
   // All read/modify/write work below is synchronous: requests cannot interleave writes.
   const db=read();let result;
   if(parts[0]!=='jornadas')return send(404,{error:'Ruta no encontrada'});
   if(parts.length===1){
    if(method==='GET')return send(200,db.jornadas.map(j=>{const ms=db.movimientos.filter(m=>m.jornada_id===j.id);return {...j,ingresos_centavos:ms.reduce((n,m)=>n+(m.tipo==='venta'?1:-1)*m.importe_centavos,0),unidades:ms.reduce((n,m)=>n+(m.tipo==='venta'?1:-1)*m.cantidad,0)}}).reverse());
    if(method!=='POST')throw Error('Operación inválida');
    const j={id:randomUUID(),nombre:name(b.nombre),fecha:b.fecha,descripcion:b.descripcion||'',ubicacion:b.ubicacion||'',estado:'activa',inicio:new Date().toISOString(),fin:null};
    if(!/^\d{4}-\d{2}-\d{2}$/.test(j.fecha))throw Error('Fecha inválida');
    let ps=(b.productos||[]).map(p=>validate(product(p,j.id)));
    if(b.clonarDe){if(!db.jornadas.some(x=>x.id===b.clonarDe))throw Error('Jornada original no encontrada');ps=db.productos.filter(p=>p.jornada_id===b.clonarDe&&!p.retirado).map(p=>({...p,id:randomUUID(),jornada_id:j.id,existencias_iniciales:null,creado:j.inicio}))}
    db.jornadas.push(j);db.productos.push(...ps);result={id:j.id};
   }else{
    const j=db.jornadas.find(j=>j.id===parts[1]);if(!j)return send(404,{error:'Jornada no encontrada'});
    const ms=db.movimientos.filter(m=>m.jornada_id===j.id);
    if(parts.length===2&&method==='GET')return send(200,{jornada:j,productos:db.productos.filter(p=>p.jornada_id===j.id),movimientos:ms.slice().reverse()});
    if(parts.length===2&&method==='DELETE'){db.movimientos=db.movimientos.filter(m=>m.jornada_id!==j.id);db.productos=db.productos.filter(p=>p.jornada_id!==j.id);db.jornadas=db.jornadas.filter(x=>x.id!==j.id);result={ok:true}}
    else if(parts.length===2&&method==='PATCH'){if(j.estado==='finalizada'||!['activa','pausada','finalizada'].includes(b.estado))throw Error('Jornada no editable');j.estado=b.estado;if(j.estado==='finalizada')j.fin=new Date().toISOString();result=j}
    else{
     const existing=parts[2]==='movimientos'&&db.movimientos.find(m=>m.id===b.id);
     if(existing){if(existing.jornada_id!==j.id||existing.producto_id!==b.productoId||existing.cantidad!==b.cantidad||existing.tipo!==b.tipo||existing.venta_id!==(b.ventaId||null))throw Error('Identificador ya utilizado');return send(200,existing)}
     if(j.estado!=='activa')throw Error('La jornada no está activa');
     if(parts[2]==='productos'){
      if(method==='POST'){result=validate(product(b,j.id));db.productos.push(result)}
      else{const p=db.productos.find(x=>x.id===parts[3]&&x.jornada_id===j.id);if(!p)throw Error('Producto no encontrado');if(method==='DELETE'){p.retirado=true;result={ok:true}}else if(method==='PATCH'){const update=validate(product(b,j.id)),sold=ms.filter(m=>m.producto_id===p.id).reduce((n,m)=>n+(m.tipo==='venta'?1:-1)*m.cantidad,0);if(update.existencias_iniciales!==null&&update.existencias_iniciales<sold)throw Error('Existencias inferiores a las unidades vendidas');Object.assign(p,update,{id:p.id,creado:p.creado});result=p}else throw Error('Operación inválida')}
     }else if(parts[2]==='movimientos'&&method==='POST'){
      if(typeof b.id!=='string'||!Number.isInteger(b.cantidad)||b.cantidad<1||b.cantidad>10000)throw Error('Movimiento inválido');
      const p=db.productos.find(p=>p.id===b.productoId&&p.jornada_id===j.id);if(!p)throw Error('Producto no encontrado');
      let source=p,metodo=['efectivo','transferencia','sin_especificar'].includes(b.metodo)?b.metodo:'sin_especificar';
      if(b.tipo==='correccion'){source=ms.find(m=>m.id===b.ventaId&&m.producto_id===p.id&&m.tipo==='venta');if(!source||b.cantidad>source.cantidad-ms.filter(m=>m.venta_id===source.id).reduce((n,m)=>n+m.cantidad,0))throw Error('No hay unidades para corregir');metodo=source.metodo}
      else{if(b.tipo!=='venta'||p.retirado)throw Error('Producto no disponible');const sold=ms.filter(m=>m.producto_id===p.id).reduce((n,m)=>n+(m.tipo==='venta'?1:-1)*m.cantidad,0);if(p.existencias_iniciales!==null&&sold+b.cantidad>p.existencias_iniciales)throw Error('Existencias insuficientes')}
      result={id:b.id,jornada_id:j.id,producto_id:p.id,tipo:b.tipo,venta_id:b.ventaId||null,nombre_producto:source.nombre_producto||source.nombre,precio_centavos:source.precio_centavos,costo_centavos:source.costo_centavos,cantidad:b.cantidad,importe_centavos:source.precio_centavos*b.cantidad,metodo,fecha_hora:new Date().toISOString()};db.movimientos.push(result);
     }else throw Error('Operación inválida');
    }
   }
   save(db);return send(200,result);
  }catch(error){return send(400,{error:error.message})}
 };
}
export function localApiPlugin(){const middleware=localApi(process.cwd());return {name:'kairos-local-api',configureServer(server){server.middlewares.use(middleware)},configurePreviewServer(server){server.middlewares.use(middleware)}}}
