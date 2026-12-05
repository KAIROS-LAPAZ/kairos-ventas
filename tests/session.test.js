import { describe,it,expect } from 'vitest';
import { handler } from '../netlify/functions/api.mjs';
describe('inicio sin configurar',()=>{
  it('no solicita un PIN inexistente',async()=>{
    const previous=process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try { const response=await handler({httpMethod:'GET',path:'/api/session',headers:{}});expect(response.statusCode).toBe(200);expect(JSON.parse(response.body)).toEqual({authorized:false,configured:false}); }
    finally { if(previous===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=previous; }
  });
});
