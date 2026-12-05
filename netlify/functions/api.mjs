import { neon } from '@neondatabase/serverless';
import { createHmac, scryptSync, timingSafeEqual, randomBytes } from 'node:crypto';

const json = (statusCode, data, headers={}) => ({ statusCode, headers: { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', ...headers }, body: JSON.stringify(data) });
const fail = (message, status=400) => json(status,{error:message});
const secret = () => process.env.SESSION_SECRET;
const sign = value => createHmac('sha256',secret()).update(value).digest('hex');
const session = event => {
  const raw = (event.headers.cookie || '').split(';').map(x=>x.trim()).find(x=>x.startsWith('kv_session='))?.slice(11);
  if (!raw) return false;
  const [expiry,sig] = raw.split('.');
  if (!/^\d+$/.test(expiry) || Number(expiry)<Date.now() || !sig || sig.length!==64) return false;
  return timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(sign(expiry),'hex'));
};
const sqlClient = () => { if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL'); return neon(process.env.DATABASE_URL); };
const bodyOf = event => { try { return JSON.parse(event.body || '{}'); } catch { throw new Error('JSON inválido'); } };
const cents = value => {
  if (value === null || value === undefined || value === '') return null;
  const match = String(value).match(/^(\d{1,6})(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error('Importe inválido');
  return Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
};
const integer = (v, max=1000000) => { if (v==='' || v===null || v===undefined) return null; const n=Number(v); if (!Number.isInteger(n)||n<0||n>max) throw new Error('Cantidad inválida'); return n; };
const uuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v||'');
const name = v => { const s=String(v||'').trim(); if (!s || s.length>120) throw new Error('Nombre inválido'); return s; };
const date = v => { if (!/^\d{4}-\d{2}-\d{2}$/.test(v||'') || Number.isNaN(Date.parse(v))) throw new Error('Fecha inválida'); return v; };
const productData = b => ({nombre:name(b.nombre),precio:cents(b.precio),costo:cents(b.costo),stock:integer(b.existencias),categoria:String(b.categoria||'').slice(0,80),imagen:String(b.imagen||'').slice(0,300)});
const parsePath = event => (event.path || '').replace(/^\/.netlify\/functions\/api/,'').replace(/^\/api/,'').split('/').filter(Boolean);
export async function handler(event) {
  const method=event.httpMethod, parts=parsePath(event);
  const configured=Boolean(process.env.DATABASE_URL && secret() && /^[0-9a-f]{64}$/i.test(process.env.ACCESS_PIN_HASH||'') && /^[0-9a-f]{32}$/i.test(process.env.ACCESS_PIN_SALT||''));
  if(parts[0]==='session' && method==='GET' && !configured)return json(200,{authorized:false,configured:false});
  if(!configured)return fail('Configuración del servidor incompleta',503);
  try {
    if (parts[0]==='session') {
      if (method==='GET') return json(200,{authorized:session(event)});
      if (method==='DELETE') return json(200,{ok:true},{'Set-Cookie':'kv_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'});
      if (method==='POST') {
        const pin=String(bodyOf(event).pin||'');
        if (pin.length>64) return fail('PIN inválido',401);
        const sql=sqlClient();
        const ip=(event.headers['x-nf-client-connection-ip']||event.headers['x-forwarded-for']||'unknown').split(',')[0].trim();
        const key=createHmac('sha256',secret()).update(ip).digest('hex');
        const attempts=await sql`INSERT INTO acceso_intentos(clave,intentos) VALUES(${key},1) ON CONFLICT(clave) DO UPDATE SET ventana=CASE WHEN acceso_intentos.ventana<now()-interval '15 minutes' THEN now() ELSE acceso_intentos.ventana END, intentos=CASE WHEN acceso_intentos.ventana<now()-interval '15 minutes' THEN 1 ELSE acceso_intentos.intentos+1 END RETURNING intentos`;
        if(attempts[0].intentos>5)return fail('Demasiados intentos. Espera 15 minutos.',429);
        const expected=Buffer.from(process.env.ACCESS_PIN_HASH,'hex');
        const actual=scryptSync(pin,Buffer.from(process.env.ACCESS_PIN_SALT,'hex'),expected.length);
        if (!timingSafeEqual(expected,actual)) return fail('PIN incorrecto',401);
        await sql`DELETE FROM acceso_intentos WHERE clave=${key}`;
        const expiry=String(Date.now()+30*24*60*60*1000);
        const secure=/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(event.headers.host||'')?'':'Secure; ';
        return json(200,{authorized:true},{'Set-Cookie':`kv_session=${expiry}.${sign(expiry)}; HttpOnly; ${secure}SameSite=Lax; Path=/; Max-Age=2592000`});
      }
    }
    if (!session(event)) return fail('Acceso no autorizado',401);
    const sql=sqlClient();
    if (parts[0]==='jornadas' && parts.length===1) {
      if (method==='GET') {
        const rows=await sql`SELECT j.*, COALESCE(sum(CASE WHEN m.tipo='venta' THEN m.importe_centavos ELSE -m.importe_centavos END),0)::integer AS ingresos_centavos, COALESCE(sum(CASE WHEN m.tipo='venta' THEN m.cantidad ELSE -m.cantidad END),0)::integer AS unidades FROM jornadas j LEFT JOIN movimientos m ON m.jornada_id=j.id GROUP BY j.id ORDER BY j.fecha DESC,j.creada DESC`;
        return json(200,rows);
      }
      if (method==='POST') {
        const b=bodyOf(event), n=name(b.nombre), f=date(b.fecha), d=String(b.descripcion||'').slice(0,500), u=String(b.ubicacion||'').slice(0,160);
        if (b.clonarDe) { if (!uuid(b.clonarDe)) throw new Error('Jornada inválida'); const rows=await sql`SELECT clonar_jornada(${b.clonarDe},${n},${f},${d},${u}) AS id`; return json(201,rows[0]); }
        const products=Array.isArray(b.productos)?b.productos.map(productData):[];
        if(products.length>200)throw new Error('Demasiados productos');
        if(products.some(p=>p.precio===null))throw new Error('Precio obligatorio');
        const rows=await sql`SELECT crear_jornada(${n},${f},${d},${u},${JSON.stringify(products)}::jsonb) AS id`;
        return json(201,rows[0]);
      }
    }
    if (parts[0]==='jornadas' && uuid(parts[1])) {
      const id=parts[1];
      if (parts.length===2 && method==='GET') {
        const [jornadas,productos,movimientos]=await Promise.all([
          sql`SELECT * FROM jornadas WHERE id=${id}`,
          sql`SELECT * FROM productos WHERE jornada_id=${id} ORDER BY creado,id`,
          sql`SELECT * FROM movimientos WHERE jornada_id=${id} ORDER BY fecha_hora DESC,id DESC`
        ]);
        if (!jornadas.length) return fail('Jornada no encontrada',404);
        return json(200,{jornada:jornadas[0],productos,movimientos});
      }
      if (parts.length===2 && method==='PATCH') {
        const estado=bodyOf(event).estado;
        if (!['activa','pausada','finalizada'].includes(estado)) throw new Error('Estado inválido');
        const rows=await sql`UPDATE jornadas SET estado=${estado},fin=CASE WHEN ${estado}='finalizada' THEN now() ELSE fin END WHERE id=${id} AND estado<>'finalizada' RETURNING *`;
        if (!rows.length) return fail('Jornada no editable',409);
        return json(200,rows[0]);
      }
      if (parts.length===2 && method==='DELETE') { const rows=await sql`DELETE FROM jornadas WHERE id=${id} RETURNING id`; return rows.length?json(200,{ok:true}):fail('Jornada no encontrada',404); }
      if (parts[2]==='productos' && parts.length===3 && method==='POST') {
        const p=productData(bodyOf(event)); if (p.precio===null) throw new Error('Precio obligatorio');
        const rows=await sql`INSERT INTO productos(jornada_id,nombre,precio_centavos,costo_centavos,existencias_iniciales,categoria,imagen) SELECT id,${p.nombre},${p.precio},${p.costo},${p.stock},${p.categoria},${p.imagen} FROM jornadas WHERE id=${id} AND estado='activa' RETURNING *`;
        return rows.length?json(201,rows[0]):fail('Jornada no activa',409);
      }
      if (parts[2]==='productos' && uuid(parts[3]) && method==='PATCH') {
        const p=productData(bodyOf(event)); if (p.precio===null) throw new Error('Precio obligatorio');
        const rows=await sql`UPDATE productos SET nombre=${p.nombre},precio_centavos=${p.precio},costo_centavos=${p.costo},existencias_iniciales=${p.stock},categoria=${p.categoria},imagen=${p.imagen} WHERE id=${parts[3]} AND jornada_id=${id} AND EXISTS(SELECT 1 FROM jornadas WHERE id=${id} AND estado='activa') AND (${p.stock}::integer IS NULL OR ${p.stock}::integer >= (SELECT COALESCE(sum(CASE WHEN tipo='venta' THEN cantidad ELSE -cantidad END),0) FROM movimientos WHERE producto_id=${parts[3]})) RETURNING *`;
        return rows.length?json(200,rows[0]):fail('Producto no editable',409);
      }
      if (parts[2]==='productos' && uuid(parts[3]) && method==='DELETE') {
        const rows=await sql`UPDATE productos SET retirado=true WHERE id=${parts[3]} AND jornada_id=${id} AND EXISTS(SELECT 1 FROM jornadas WHERE id=${id} AND estado='activa') RETURNING id`;
        return rows.length?json(200,{ok:true}):fail('Producto no editable',409);
      }
      if (parts[2]==='movimientos' && method==='POST') {
        const b=bodyOf(event);
        if (![b.id,b.productoId].every(uuid)) throw new Error('Identificador inválido');
        const cantidad=integer(b.cantidad,10000);
        if (!cantidad) throw new Error('Cantidad inválida');
        const tipo=b.tipo==='correccion'?'correccion':'venta';
        if (tipo==='correccion' && !uuid(b.ventaId)) throw new Error('Venta original inválida');
        const metodo=['efectivo','transferencia','sin_especificar'].includes(b.metodo)?b.metodo:'sin_especificar';
        const rows=await sql`SELECT * FROM registrar_movimiento(${b.id},${id},${b.productoId},${tipo},${cantidad},${metodo},${b.ventaId||null})`;
        return json(201,rows[0]);
      }
    }
    return fail('Ruta no encontrada',404);
  } catch (error) {
    console.error(error);
    const message=error.message||'Error inesperado';
    const known=/inválid|obligatori|no encontrada|no encontrado|no está activa|no activa|retirado|insuficiente|supera|no editable|usado para otra/i.test(message);
    return fail(known?message:'No se pudo completar la operación',known?400:500);
  }
}
