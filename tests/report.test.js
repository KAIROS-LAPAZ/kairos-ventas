import { describe, it, expect } from 'vitest';
import { report } from '../src/report.js';
const jornada={inicio:'2026-12-05T15:00:00Z',fin:'2026-12-05T16:00:00Z'};
const product={id:'p',nombre:'Agua',precio_centavos:1500,costo_centavos:500,existencias_iniciales:20};
const movement=(id,tipo,price,quantity,method='efectivo')=>({id,producto_id:'p',tipo,precio_centavos:price,costo_centavos:500,cantidad:quantity,importe_centavos:price*quantity,metodo:method,fecha_hora:'2026-12-05T15:10:00Z'});
describe('informe histórico',()=>{
 it('conserva precios anteriores y resta correcciones al precio original',()=>{const r=report(jornada,[product],[movement('a','venta',1000,5),movement('b','venta',1500,5),movement('c','correccion',1000,1)]);expect(r.ingresos).toBe(11500);expect(r.unidades).toBe(9);expect(r.products[0].precioHistorico).toEqual([1000,1500]);expect(r.costos).toBe(4500);expect(r.utilidad).toBe(7000)});
 it('omite utilidad si falta un costo histórico',()=>{const m=movement('a','venta',1000,1);m.costo_centavos=null;expect(report(jornada,[product],[m]).utilidad).toBeNull()});
});
