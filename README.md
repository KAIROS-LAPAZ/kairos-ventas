# Kairós Ventas

## Uso inmediato en esta computadora

Si acabas de clonar el repositorio en otra computadora, ejecuta `npm ci` y después `node scripts/setup-local.mjs TU_PIN` con un PIN de 6 a 12 dígitos. Este paso crea una configuración privada local y no modifica instalaciones que ya tienen acceso configurado.

Ejecuta `npm run dev` y abre la dirección que aparece en la terminal. La configuración local del PIN ya está en `.local/acceso.json`, excluida de Git. La API local se inicia junto con Vite y conserva las jornadas en `.local/ventas.json`; respalda esa carpeta para conservar tus datos. No requiere Neon ni Netlify para este uso local. Al reiniciar el servidor vuelve a ingresar el PIN.

Este almacenamiento corresponde a esta computadora. Antes de publicar en Netlify hay que configurar PostgreSQL y las variables del servidor descritas más abajo; la carpeta `.local` no se publica ni se incluye en GitHub.

Punto de venta independiente para las jornadas de recaudación de Kairós La Paz. Interfaz móvil en React, API de Netlify Functions y PostgreSQL de Neon. La base de datos compartida permite usar varios dispositivos. La aplicación comienza sin productos ni ventas de ejemplo.

## Por qué esta arquitectura

Neon ofrece PostgreSQL administrado con un plan gratuito sujeto a límites. Las funciones de Netlify guardan la cadena de conexión en el servidor: el navegador nunca recibe credenciales de base de datos. PostgreSQL registra cada venta y corrección en una transacción; los importes se almacenan como centavos enteros. La interfaz consulta cambios cada cuatro segundos. Este diseño evita depender de la infraestructura del sistema principal de Kairós.

## Preparación

1. Crea una base de datos PostgreSQL independiente en Neon.
2. Ejecuta `db/001_initial.sql` y luego `db/002_operations.sql` en el editor SQL de Neon.
3. Elige un PIN compartido de al menos seis caracteres y ejecuta `node scripts/generate-secrets.mjs TU_PIN` en privado. Copia los valores generados a las variables de entorno de Netlify junto con `DATABASE_URL`. Nunca guardes el PIN ni los secretos en Git.
4. Instala dependencias con `npm install`.
5. Para trabajar en esta computadora ejecuta `npm run dev`: inicia Vite y la API local incluida. No requiere variables de Neon. Las variables de esta sección corresponden al servidor publicado en Netlify.
6. Ejecuta `npm test` y `npm run build`.

## Variables de entorno

| Variable | Descripción |
|---|---|
| `DATABASE_URL` | URL de conexión PostgreSQL con SSL de la base de datos independiente. |
| `ACCESS_PIN_SALT` | Sal hexadecimal generado por `scripts/generate-secrets.mjs`. |
| `ACCESS_PIN_HASH` | Hash scrypt hexadecimal del PIN compartido. |
| `SESSION_SECRET` | Secreto hexadecimal para firmar la cookie de sesión. |

La cookie dura 30 días, usa `HttpOnly`, `Secure` y `SameSite=Lax`. Cambiar `SESSION_SECRET` cierra las sesiones existentes. Para cambiar el PIN, genera una nueva sal y hash. Mantén copias seguras de la cadena de conexión y del secreto; no los compartas en el chat.

## Despliegue

Conecta el repositorio `KAIROS-LAPAZ/kairos-ventas` a un sitio de Netlify llamado `kairosventas`. Netlify ejecuta `npm run build`, publica `dist` y despliega `netlify/functions`. Configura las cuatro variables antes de publicar. La aplicación requiere HTTPS y conexión al servidor para confirmar ventas.

## Uso y mantenimiento

- **Jornada:** crea una desde cero o clona productos y precios de otra. La clonación no copia movimientos ni existencias.
- **Productos:** agrega nombre y precio; categoría, imagen por URL, costo e inventario son opcionales. Durante una jornada activa se pueden editar o retirar productos. Los movimientos conservan el nombre, precio y costo histórico.
- **Venta:** toca `+` por unidad o usa «Registrar varias unidades». El método de pago predeterminado se cambia en la parte superior. `−` crea una corrección asociada a una venta original. «Deshacer» corrige la última venta disponible.
- **Conexión:** las pulsaciones se guardan temporalmente en IndexedDB con un identificador único. El total principal muestra solo movimientos confirmados en el servidor. Si hay pendientes, espera a sincronizarlos antes de finalizar o eliminar la jornada.
- **Informe:** muestra ingresos, unidades, métodos de pago, productos, horas, costos y utilidad cuando todos los costos históricos están disponibles. Exporta un libro `.xlsx` o imprime el informe.
- **PWA:** en Chrome para Android abre el menú y elige «Instalar aplicación» o «Añadir a pantalla de inicio». En Safari para iPhone abre Compartir y elige «Añadir a pantalla de inicio». También funciona sin instalarse.

Los archivos principales son `src/main.jsx` (interfaz), `src/api.js` (API y cola), `src/report.js` (cálculos), `src/export.js` (Excel), `netlify/functions/api.mjs` (API y validación), `db/` (migraciones). Para modificar un campo persistido, añade una nueva migración SQL y actualiza la API y la interfaz.

## Limitaciones operativas

- Sin servicio de base de datos y variables configuradas, no hay persistencia ni funcionamiento en producción.
- La cola de IndexedDB conserva movimientos pendientes en el dispositivo donde se hicieron. No borres los datos de ese navegador antes de confirmar la sincronización.
- El PIN es compartido: todas las personas autorizadas tienen las mismas facultades. No hay auditoría por persona. La protección contra ataques de fuerza bruta debe añadirse en el perímetro de Netlify antes de un uso público sensible.
- El servicio worker almacena solo el shell de la aplicación y recursos estáticos; nunca respuestas de la API.
