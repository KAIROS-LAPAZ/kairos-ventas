export const money = cents => new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format((Number(cents)||0)/100);
export const localDate = date => new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mazatlan',dateStyle:'medium'}).format(new Date(date));
export const localTime = date => new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mazatlan',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date(date));
export const hourKey = date => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mazatlan',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hour12:false}).format(new Date(date));
export function report(jornada, productos, movimientos) {
  const byProduct=new Map(productos.map(p=>[p.id,{...p,unidades:0,ingresos:0,costos:0,precioHistorico:new Set(),costoCompleto:true}]));
  const byMethod={efectivo:{ingresos:0,unidades:0},transferencia:{ingresos:0,unidades:0},sin_especificar:{ingresos:0,unidades:0}};
  const byHour=new Map();
  let ingresos=0,unidades=0,costos=0,costoCompleto=true;
  for (const m of movimientos) {
    const sign=m.tipo==='venta'?1:-1, amount=sign*m.importe_centavos, qty=sign*m.cantidad;
    ingresos+=amount; unidades+=qty;
    const p=byProduct.get(m.producto_id); if(p){p.ingresos+=amount;p.unidades+=qty;p.precioHistorico.add(m.precio_centavos);if(m.costo_centavos===null){p.costoCompleto=false}else{p.costos+=sign*m.costo_centavos*m.cantidad}}
    byMethod[m.metodo].ingresos+=amount;byMethod[m.metodo].unidades+=qty;
    const hour=hourKey(m.fecha_hora), h=byHour.get(hour)||{hora:hour,ingresos:0,unidades:0,movimientos:0}; h.ingresos+=amount;h.unidades+=qty;h.movimientos++;byHour.set(hour,h);
    if(m.costo_centavos===null)costoCompleto=false;else costos+=sign*m.costo_centavos*m.cantidad;
  }
  const products=[...byProduct.values()].map(p=>({...p,precioHistorico:[...p.precioHistorico].sort((a,b)=>a-b)}));
  const hours=[...byHour.values()].sort((a,b)=>a.hora.localeCompare(b.hora));
  const end=new Date(jornada.fin||Date.now()), start=new Date(jornada.inicio), duration=Math.max((end-start)/3600000,0);
  return {ingresos,unidades,costos:costoCompleto?costos:null,utilidad:costoCompleto?ingresos-costos:null,products,hours,byMethod,duration,porHora:duration?Math.round(ingresos/duration):0,masVendido:products.reduce((a,b)=>b.unidades>a.unidades?b:a,{unidades:0,nombre:'—'}).nombre,masIngreso:products.reduce((a,b)=>b.ingresos>a.ingresos?b:a,{ingresos:0,nombre:'—'}).nombre,horaPico:hours.reduce((a,b)=>b.movimientos>a.movimientos?b:a,{movimientos:0,hora:'—'}).hora};
}
