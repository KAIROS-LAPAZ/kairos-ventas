import {randomBytes,scryptSync} from 'node:crypto';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
const pin=process.argv[2];
if(!pin||!/^[0-9]{6,12}$/.test(pin)){console.error('Uso: node scripts/setup-local.mjs PIN (6 a 12 dígitos)');process.exit(1)}
if(existsSync('.local/acceso.json')){console.error('El acceso local ya está configurado. No se modificó.');process.exit(1)}
const salt=randomBytes(16);mkdirSync('.local',{recursive:true});
writeFileSync('.local/acceso.json',JSON.stringify({salt:salt.toString('hex'),hash:scryptSync(pin,salt,32).toString('hex')}));
console.log('Acceso local configurado. Ejecuta npm run dev.');
