# FarmaGestor

Punto de venta, inventario y consultas para farmacias. Una sola app web donde cada farmacia trabaja por separado.

## Lo que ya funciona (etapas 0 a 4)

- Inicio de sesión con usuario y contraseña. Cada rol ve solo su menú y el servidor revisa los permisos.
- Admin: farmacias, gerentes, suscripciones (incluida la ilimitada) y bloqueo automático al vencer.
- Gerente: su equipo (cajeros y doctores), inventario, Por reabastecer con recomendación y Excel, ventas y cancelaciones.
- Caducidades y lotes: cada entrada guarda su lote y caducidad, la caja vende primero lo que caduca antes y no vende lo caducado, y la pantalla Por caducar avisa con 1, 3 o 6 meses.
- Ubicación de cada producto (estante, nivel y espacio; el nivel 1 es la repisa de arriba), visible en inventario, caja y recetas.
- Caja (gerente y cajero): turno, cobro con lector de código de barras, ticket, ventas del día y corte.
- Consultas (solo el doctor): pacientes con su expediente, nota de cada consulta con signos vitales, recetas con existencia al momento, similares y opciones más baratas, aviso de alergias, versiones al editar, receta impresa en media carta con código de barras y registro diario imprimible.
- La caja surte la receta escaneando su código (o escribiendo el folio): pasa los medicamentos al carrito, llena los datos del médico para los antibióticos y avisa si ya se había surtido.
- Supervisión (solo el gerente): por días y por empleado, ventas de cada cajero (con sus productos y quién canceló qué), cortes de caja con faltantes o sobrantes, consultas de cada doctor (completas, solo para ver) y un historial de todo lo que pasa, incluidos los productos que se quitan de una venta antes de cobrarla. El historial no se puede cambiar ni borrar: la base lo impide.
- Costo y ganancia (solo el gerente): cada producto lleva su costo por pieza, que se recalcula como promedio con cada entrada de mercancía; cada venta guarda el costo de ese momento. En Supervisión → Ganancias: vendido, costo, ganancia y margen por hora, día o mes; lo que más ganancia deja; ganancia por cajero; productos que se venden con pérdida y lo que vale el inventario. Inventario tiene la pestaña Sin costo para completar los que falten (al ponerle costo a un producto, sus ventas pasadas sin costo lo toman).
- Proveedores y pedidos (solo el gerente): los proveedores se guardan (teléfono/WhatsApp, agente, días en que pasa, RFC y dirección) y luego solo se eligen. Desde Por reabastecer se marca lo que hace falta y se da Hacer pedido; el pedido se manda por WhatsApp con la lista lista o se le dicta al agente. Cuando llega, se recibe completo en una pantalla (piezas, costo y caducidad de cada producto) y todo se suma al inventario de un jalón. Por reabastecer avisa lo que ya está pedido. En Llegó mercancía también se puede elegir el proveedor.
- Configuración (solo el gerente, en el menú): formas de pago que acepta la farmacia; número de autorización del voucher (tarjeta) y referencia (transferencia) como no pedir, opcional u obligatorio; cuadrar el total de la terminal en el corte de caja (empieza apagado); fondo de caja sugerido; mensaje al pie del ticket; meses de aviso de caducidad; y, solo en esa computadora, imprimir el ticket al cobrar. En Supervisión → Ventas se busca una venta por folio o número de autorización, y en Cortes de caja se ve si la terminal cuadró.
- Libro de antibióticos (Inventario → Libro de antibióticos): entradas, ventas con los datos de la receta, cancelaciones, ajustes y bajas de cada antibiótico, con lo que queda después de cada movimiento. Cada receta lleva un número de registro (se anota en la receta que se queda; si se regresa, se sella y se pide el domicilio del médico). Se imprime o se descarga en Excel. Al vender un antibiótico se elige al médico de una lista (los doctores de la farmacia y los médicos que ya se registraron); solo un médico nuevo se escribe a mano.
- Ticket automático: en la pantalla de venta cobrada se prende "Imprimir el ticket solo en cada venta" (se guarda en esa computadora). Para que Chrome no pregunte nada al imprimir, ábrelo con un acceso directo que tenga `--kiosk-printing` y pon la impresora de tickets como predeterminada.
- Modo claro y oscuro, a elegir en el menú (cada computadora recuerda el suyo).

## Requisitos

- Node.js 22 o más nuevo (`node -v` para revisar).
- No necesitas instalar PostgreSQL ni Docker: `npm run dev` levanta una base de datos local.
- Abre la terminal normal, no "como administrador": PostgreSQL no arranca con permisos de administrador.
- OneDrive intenta sincronizar `node_modules` (miles de archivos) y puede trabar `npm install`. Lo mejor es mover esta carpeta fuera de OneDrive (por ejemplo a `C:\Users\carlo\source\FarmaGestor`) o pausar la sincronización mientras trabajas.

## Cómo correrlo

En una terminal, dentro de esta carpeta:

```
npm install
npm run dev
```

La primera vez tarda un poco porque descarga los paquetes y crea la base de datos. Luego abre http://localhost:3000.

Para detenerlo, presiona Ctrl + C en la terminal.

## Usuarios de prueba

Se crean solos la primera vez. La primera vez que corres `npm run dev` también se crea `apps/api/.env` a partir de `apps/api/.env.example`; ahí están sus contraseñas (`SEED_ADMIN_PASSWORD` y `SEED_GERENTE_PASSWORD`).

| Usuario | Rol |
| --- | --- |
| admin | Administrador de la plataforma |
| gerente | Gerente de la "Farmacia de prueba" |

## Dónde está cada cosa

```
apps/web     Pantallas (Next.js)
apps/api     Servidor (NestJS) y base de datos (Drizzle + PostgreSQL)
  src/db/schema.ts   Tablas
  drizzle/           Cambios a la base (migraciones)
scripts/db.mjs       Base de datos local para desarrollo
```

La base de datos local se guarda en tu carpeta de usuario (`.farmagestor/pgdata`), fuera de OneDrive.

## Comandos útiles

| Comando | Para qué |
| --- | --- |
| `npm run dev` | Base de datos, servidor y pantallas juntos |
| `npm test` | Pruebas del servidor (con `npm run db` corriendo en otra terminal) |
| `npm run db:generate -w api` | Crear la migración después de cambiar `schema.ts` |
| `npm run build` | Compilar todo para producción |

## Puertos

- 3000: pantallas
- 4000: servidor
- 5433: base de datos local

## Subir a Vercel (para pruebas)

Son dos proyectos de Vercel que salen del mismo repositorio de GitHub: uno para el servidor y otro para las pantallas.

**1. Servidor (API)**

- En Vercel: Add New > Project > elige el repositorio > Root Directory: `apps/api`.
- Variables (Environment Variables):
  - `JWT_SECRET`: una clave larga al azar (mínimo 32 caracteres). Se genera con:
    `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`
  - `SEED_ADMIN_PASSWORD`: la contraseña del admin en internet (mínimo 12 caracteres). No uses la de tu compu.
- Deploy. La primera vez falla con "Falta DATABASE_URL": es normal.
- En el proyecto: Storage > Create Database > Neon (plan gratis) > conéctala al proyecto.
- Deployments > los tres puntos del último > Redeploy. Al desplegar se aplican las migraciones y se crea el admin.

**2. Pantallas (web)**

- Add New > Project > el mismo repositorio > Root Directory: `apps/web`.
- Variable `API_URL`: el dominio del proyecto del servidor, por ejemplo `https://farmagestor-api.vercel.app` (sin `/` al final).
- Deploy y entra con el usuario `admin`.

Cada vez que subas cambios a GitHub (`git push`), Vercel vuelve a desplegar los dos solo.
Si cambias `API_URL`, hay que hacer Redeploy de las pantallas.


## Respaldos

Cada noche, a las 3:17 a.m., GitHub hace un respaldo cifrado de toda la base y lo guarda 30 días. Es gratis: usa como 1 minuto al día de los 2,000 que GitHub regala al mes y unos cuantos MB.

**Activarlo (una sola vez).** En GitHub, en el repositorio: Settings > Secrets and variables > Actions > New repository secret. Crea estos dos:

- `RESPALDO_DATABASE_URL`: la conexión de Neon. En Neon: tu proyecto > botón Connect > copia la que empieza con `postgresql://`.
- `RESPALDO_CLAVE`: una contraseña larga que tú inventes. Guárdala en un lugar seguro: sin ella los respaldos no se pueden abrir.

Luego, en la pestaña Actions > Respaldo diario > Run workflow, para probarlo. Si algún día falla, GitHub te manda un correo.

**Si se pierde o se borra algo:**

- Si pasó hace menos de 6 horas: en Neon > Restore es lo más rápido.
- Si pasó antes: en Neon crea una rama nueva (Branches > New branch), copia su conexión y guárdala en GitHub como secreto `RESTAURAR_DATABASE_URL`. Luego Actions > Restaurar un respaldo > Run workflow > escribe la fecha (por ejemplo `2026-12-07`). Nunca se pone encima de la base de la app. Revisa los datos en esa rama y, si están bien, cambia `DATABASE_URL` en Vercel por esa conexión y haz Redeploy.
