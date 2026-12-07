// Pruebas de la configuración de cada farmacia. Antes corre `npm run db`.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { eq } from 'drizzle-orm';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';
import { DB } from '../dist/db/db.module.js';
import { farmacias } from '../dist/db/schema.js';

let app;
let base;
const sufijo = `cf${Date.now().toString(36)}`;

function cliente() {
  let cookie = '';
  return async (method, path, body) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}

before(async () => {
  app = await NestFactory.create(AppModule, { logger: false });
  configureApp(app);
  await app.listen(0);
  base = `http://127.0.0.1:${app.getHttpServer().address().port}/api`;
});

after(async () => {
  await app?.close();
});


/** "2027-05" = el mes que cae `n` meses después de hoy. */
function mesDentroDe(n) {
  const d = new Date();
  d.setUTCDate(15);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

describe('configuración de cada farmacia', () => {
  const admin = cliente();
  const gerente = cliente();
  const cajero = cliente();
  let producto;
  let farmaciaId;
  const vender = (formaPago, extra = {}) =>
    cajero('POST', '/caja/ventas', { items: [{ productoId: producto.id, cantidad: 1 }], formaPago, ...extra });

  test('preparar farmacia, cajero y producto', async () => {
    await admin('POST', '/auth/login', { usuario: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
    const usuario = `g-${sufijo}`;
    const f = await admin('POST', '/farmacias', {
      nombre: `Configuración ${sufijo}`,
      gerente: { nombre: 'Dueño', usuario, password: 'Clave2026!' },
      suscripcion: { meses: null },
    });
    assert.equal(f.status, 201);
    farmaciaId = f.body.id;
    await gerente('POST', '/auth/login', { usuario, password: 'Clave2026!' });
    const u = `caja-${sufijo}`;
    assert.equal((await gerente('POST', '/usuarios', { nombre: 'Rosa', usuario: u, password: 'Clave2026!', rol: 'CAJERO' })).status, 201);
    await cajero('POST', '/auth/login', { usuario: u, password: 'Clave2026!' });
    producto = (await gerente('POST', '/productos', { nombre: 'Paracetamol', precio: 10, existencia: 50, stockMinimo: 1 })).body;
    assert.equal((await cajero('POST', '/caja/turno', { fondoInicial: 0 })).status, 201);
  });

  test('sin tocar nada, todo queda como siempre', async () => {
    const r = await cajero('GET', '/configuracion');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, {
      formasPago: { efectivo: true, tarjeta: true, transferencia: true },
      autorizacionTarjeta: 'OPCIONAL',
      referenciaTransferencia: 'OPCIONAL',
      cuadrarTerminal: false,
      fondoSugerido: null,
      pieTicket: null,
      mesesCaducidad: 3,
    });
  });

  test('solo el gerente la cambia, y con valores válidos', async () => {
    assert.equal((await cajero('PATCH', '/configuracion', { cuadrarTerminal: false })).status, 403);
    assert.equal((await gerente('PATCH', '/configuracion', {})).status, 400);
    assert.equal(
      (await gerente('PATCH', '/configuracion', { formasPago: { efectivo: false, tarjeta: false, transferencia: false } })).status,
      400,
    );
    assert.equal((await gerente('PATCH', '/configuracion', { mesesCaducidad: 4 })).status, 400);
  });

  test('número de autorización: opcional y luego obligatorio', async () => {
    const con = await vender('TARJETA', { referencia: '123456' });
    assert.equal(con.status, 201, JSON.stringify(con.body));
    assert.equal(con.body.referenciaPago, '123456');
    assert.equal((await vender('TARJETA')).status, 201);

    const c = await gerente('PATCH', '/configuracion', { autorizacionTarjeta: 'OBLIGATORIO', pieTicket: 'Vuelva pronto' });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.equal(c.body.autorizacionTarjeta, 'OBLIGATORIO');
    assert.equal(c.body.cuadrarTerminal, false); // lo demás no cambia

    const sin = await vender('TARJETA');
    assert.equal(sin.status, 400);
    assert.match(sin.body.message, /autorización/);
    const ok = await vender('TARJETA', { referencia: '654321' });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.pieTicket, 'Vuelva pronto');

    // Se encuentra la venta por su número de autorización o por su folio.
    const busca = await gerente('GET', '/supervision/ventas?buscar=654321');
    assert.deepEqual(busca.body.ventas.map((v) => v.folio), [ok.body.folio]);
    const porFolio = await gerente('GET', `/supervision/ventas?buscar=${con.body.folio}`);
    assert.ok(porFolio.body.ventas.some((v) => v.id === con.body.id));

    const h = (await gerente('GET', '/supervision/historial?grupo=equipo')).body.eventos.map((e) => e.descripcion);
    assert.ok(h.some((d) => /Cambió la configuración: número de autorización con tarjeta: obligatorio; mensaje del ticket/.test(d)), h.join('\n'));
  });

  test('solo se guarda lo que el gerente eligió; lo demás sigue el valor de siempre', async () => {
    const [f] = await app.get(DB).select({ ajustes: farmacias.ajustes }).from(farmacias).where(eq(farmacias.id, farmaciaId));
    assert.deepEqual(f.ajustes, { autorizacionTarjeta: 'OBLIGATORIO', pieTicket: 'Vuelva pronto' });
  });

  test('formas de pago: la que no se acepta no se puede usar', async () => {
    assert.equal((await gerente('PATCH', '/configuracion', { referenciaTransferencia: 'NO' })).status, 200);
    const t = await vender('TRANSFERENCIA', { referencia: 'ABC' });
    assert.equal(t.status, 201);
    assert.equal(t.body.referenciaPago, null); // si no se pide, no se guarda
    assert.equal(
      (await gerente('PATCH', '/configuracion', { formasPago: { efectivo: true, tarjeta: true, transferencia: false } })).status,
      200,
    );
    const no = await vender('TRANSFERENCIA');
    assert.equal(no.status, 400);
    assert.match(no.body.message, /no acepta pagos con transferencia/);
  });

  test('en el corte se cuadra lo cobrado con tarjeta contra la terminal', async () => {
    assert.equal((await gerente('PATCH', '/configuracion', { cuadrarTerminal: true })).status, 200);
    // Con tarjeta: 3 ventas de $10.
    const sin = await cajero('POST', '/caja/turno/cerrar', { efectivoContado: 0 });
    assert.equal(sin.status, 400);
    assert.match(sin.body.message, /terminal/);
    const r = await cajero('POST', '/caja/turno/cerrar', { efectivoContado: 0, tarjetaTerminal: 20 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.diferenciaTarjeta, '-10.00');
    const cortes = (await gerente('GET', '/supervision/cortes')).body.turnos;
    assert.deepEqual([cortes[0].tarjeta, cortes[0].tarjetaTerminal, cortes[0].diferenciaTarjeta], ['30.00', '20.00', '-10.00']);
  });

  test('sin cuadrar la terminal, el corte no la pide', async () => {
    assert.equal((await gerente('PATCH', '/configuracion', { cuadrarTerminal: false, fondoSugerido: 500 })).status, 200);
    assert.equal((await cajero('POST', '/caja/turno', { fondoInicial: 500 })).status, 201);
    assert.equal((await vender('TARJETA', { referencia: '111' })).status, 201);
    const r = await cajero('POST', '/caja/turno/cerrar', { efectivoContado: 500 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.diferenciaTarjeta, null);
  });

  test('los meses de aviso de caducidad cambian lo que cuenta como por caducar', async () => {
    const e = await gerente('POST', `/productos/${producto.id}/entradas`, { cantidad: 5, caducidad: mesDentroDe(5) });
    assert.equal(e.status, 201, JSON.stringify(e.body));
    assert.equal((await gerente('GET', '/productos/contadores')).body.porCaducar, 0);
    assert.equal((await gerente('PATCH', '/configuracion', { mesesCaducidad: 6 })).status, 200);
    const c = (await gerente('GET', '/productos/contadores')).body;
    assert.deepEqual([c.porCaducar, c.mesesCaducidad], [1, 6]);
  });
});
