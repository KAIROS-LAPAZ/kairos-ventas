import { randomBytes, scryptSync } from 'node:crypto';
const pin=process.argv[2];
if(!pin || pin.length<6 || pin.length>64) { console.error('Uso: node scripts/generate-secrets.mjs PIN_DE_AL_MENOS_6_DIGITOS');process.exit(1); }
const salt=randomBytes(16);
console.log('ACCESS_PIN_SALT='+salt.toString('hex'));
console.log('ACCESS_PIN_HASH='+scryptSync(pin,salt,32).toString('hex'));
console.log('SESSION_SECRET='+randomBytes(32).toString('hex'));
