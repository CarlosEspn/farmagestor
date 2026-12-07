// Pruebas de lotes, caducidades y ubicación contra la base local. Antes corre `npm run db`.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';
import { hoy, sumarMeses } from '../dist/suscripcion/fechas.js';

let app;
let base;
const sufijo = `l${Date.now().toString(36)}`;
const mes = (meses) => sumarMeses(hoy(), meses).slice(0, 7);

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

describe('caducidades, lotes y ubicación', () => {
  const admin = cliente();
  const gerente = cliente();
  const cajero = cliente();
  let amoxi;
  let lotes;
  const loteDe = (numero) => lotes.find((l) => l.numero === numero);
  const verLotes = async () => {
    const r = await gerente('GET', `/productos/${amoxi.id}/lotes`);
    assert.equal(r.status, 200);
    lotes = r.body.lotes;
    return r.body;
  };

  test('preparar farmacia, gerente y cajero', async () => {
    await admin('POST', '/auth/login', { usuario: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
    const f = await admin('POST', '/farmacias', {
      nombre: `Lotes ${sufijo}`,
      gerente: { nombre: 'Gerente Lotes', usuario: `g-${sufijo}`, password: 'Clave2026!' },
      suscripcion: { meses: null },
    });
    assert.equal(f.status, 201);
    assert.equal((await gerente('POST', '/auth/login', { usuario: `g-${sufijo}`, password: 'Clave2026!' })).status, 200);
    await gerente('POST', '/usuarios', { nombre: 'Cajero Lotes', usuario: `k-${sufijo}`, password: 'Clave2026!', rol: 'CAJERO' });
    assert.equal((await cajero('POST', '/auth/login', { usuario: `k-${sufijo}`, password: 'Clave2026!' })).status, 200);
  });

  test('ubicación al crear y al editar (el nivel 1 es arriba)', async () => {
    const r = await gerente('POST', '/productos', {
      nombre: 'Amoxicilina',
      concentracion: '500 mg',
      precio: 50,
      estante: ' 3 ',
      nivel: 2,
      espacio: 4,
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    amoxi = r.body;
    assert.deepEqual([amoxi.estante, amoxi.nivel, amoxi.espacio], ['3', 2, 4]);
    assert.equal((await gerente('PATCH', `/productos/${amoxi.id}`, { nivel: 0 })).status, 400);
    const e = await gerente('PATCH', `/productos/${amoxi.id}`, { espacio: null });
    assert.equal(e.status, 200);
    assert.equal(e.body.espacio, null);
    assert.equal(e.body.estante, '3');
  });

  test('avisa qué producto ya está en ese lugar (sin bloquear)', async () => {
    const otro = await gerente('POST', '/productos', { nombre: 'Ibuprofeno', precio: 20, estante: '3', nivel: 2, espacio: 5 });
    assert.equal(otro.status, 201);
    const ocupado = await gerente('GET', '/productos/ubicacion?estante=3&nivel=2&espacio=5');
    assert.deepEqual(ocupado.body.map((p) => p.nombre), ['Ibuprofeno']);
    // El mismo producto no cuenta, y el estante no distingue mayúsculas.
    const mismo = await gerente('GET', `/productos/ubicacion?estante=3&nivel=2&espacio=5&excluir=${otro.body.id}`);
    assert.deepEqual(mismo.body, []);
    await gerente('PATCH', `/productos/${otro.body.id}`, { estante: 'Refri' });
    assert.equal((await gerente('GET', '/productos/ubicacion?estante=REFRI&nivel=2&espacio=5')).body.length, 1);
    assert.deepEqual((await gerente('GET', '/productos/ubicacion?estante=3&nivel=2')).body, []);
    // Se puede guardar aunque esté ocupado.
    const junto = await gerente('PATCH', `/productos/${amoxi.id}`, { estante: 'refri', nivel: 2, espacio: 5 });
    assert.equal(junto.status, 200);
    await gerente('PATCH', `/productos/${amoxi.id}`, { estante: '3', nivel: 2, espacio: null });
    await gerente('PATCH', `/productos/${otro.body.id}`, { activo: false });
    assert.equal((await cajero('GET', '/productos/ubicacion?estante=3&nivel=2&espacio=5')).status, 403);
  });

  test('la entrada pide caducidad (o que no caduca) y no acepta una que ya pasó', async () => {
    const sin = await gerente('POST', `/productos/${amoxi.id}/entradas`, { cantidad: 5 });
    assert.equal(sin.status, 400);
    assert.match(sin.body.message.join(' '), /caducidad/);
    const pasada = await gerente('POST', `/productos/${amoxi.id}/entradas`, { cantidad: 5, caducidad: mes(-2) });
    assert.equal(pasada.status, 400);
    assert.match(pasada.body.message, /ya pasó/);
  });

  test('cada entrada guarda su lote; mismo lote y caducidad se suman', async () => {
    const a = await gerente('POST', `/productos/${amoxi.id}/entradas`, { cantidad: 10, lote: 'A1', caducidad: mes(2) });
    assert.equal(a.status, 201, JSON.stringify(a.body));
    await gerente('POST', `/productos/${amoxi.id}/entradas`, { cantidad: 20, lote: 'B2', caducidad: mes(12), estante: 'Refri', espacio: 7 });
    const a2 = await gerente('POST', `/productos/${amoxi.id}/entradas`, { cantidad: 5, lote: 'A1', caducidad: mes(2) });
    assert.equal(a2.body.existencia, 35);
    assert.deepEqual([a2.body.estante, a2.body.nivel, a2.body.espacio], ['Refri', 2, 7]);
    const r = await verLotes();
    assert.equal(r.sinCaducidad, 0);
    assert.deepEqual(lotes.map((l) => [l.numero, l.existencia]), [['A1', 15], ['B2', 20]]);
    // Lo que no caduca entra sin lote.
    const nc = await gerente('POST', `/productos/${amoxi.id}/entradas`, { cantidad: 1, sinCaducidad: true });
    assert.equal(nc.status, 201);
    assert.equal((await verLotes()).sinCaducidad, 1);
  });

  test('si faltan piezas en el conteo, los lotes se recortan empezando por lo que caduca primero', async () => {
    // 36 → 30: primero se va la pieza sin caducidad, luego 5 del lote A1.
    const r = await gerente('POST', `/productos/${amoxi.id}/ajustes`, { existencia: 30, motivo: 'Conteo' });
    assert.equal(r.status, 201);
    const l = await verLotes();
    assert.equal(l.sinCaducidad, 0);
    assert.equal(loteDe('A1').existencia, 10);
    assert.equal(loteDe('B2').existencia, 20);
  });

  test('anotar caducidad de lo que ya había, sin cambiar la existencia', async () => {
    const nada = await gerente('POST', `/productos/${amoxi.id}/lotes`, { cantidad: 1, caducidad: mes(3) });
    assert.equal(nada.status, 400);
    await gerente('POST', `/productos/${amoxi.id}/ajustes`, { existencia: 40, motivo: 'Aparecieron en bodega' });
    const mucho = await gerente('POST', `/productos/${amoxi.id}/lotes`, { cantidad: 11, caducidad: mes(-3) });
    assert.equal(mucho.status, 400);
    assert.match(mucho.body.message, /Solo hay 10/);
    // Se puede anotar algo ya caducado para después darlo de baja.
    const c = await gerente('POST', `/productos/${amoxi.id}/lotes`, { cantidad: 4, lote: 'C3', caducidad: mes(-3) });
    assert.equal(c.status, 201);
    const l = await verLotes();
    assert.equal(l.existencia, 40);
    assert.equal(l.sinCaducidad, 6);
  });

  test('inventario y caja muestran lo caducado y la ubicación', async () => {
    const lista = await gerente('GET', '/productos?buscar=amoxi');
    assert.equal(lista.body[0].caducadas, 4);
    assert.equal(lista.body[0].proximaCaducidad, loteDe('C3').caduca);
    const caja = await cajero('GET', '/caja/productos?buscar=amoxi');
    assert.equal(caja.body[0].caducadas, 4);
    assert.equal(caja.body[0].estante, 'Refri');
  });

  test('la caja no vende lo caducado y descuenta primero lo que caduca antes', async () => {
    assert.equal((await cajero('POST', '/caja/turno', { fondoInicial: 0 })).status, 201);
    const demasiado = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: amoxi.id, cantidad: 37 }],
      formaPago: 'TARJETA',
    });
    assert.equal(demasiado.status, 409);
    assert.match(demasiado.body.message, /Solo hay 36 .* sin caducar/);

    // 8 piezas: 6 sin caducidad anotada y 2 del lote A1 (el que caduca primero y no está caducado).
    const v = await cajero('POST', '/caja/ventas', { items: [{ productoId: amoxi.id, cantidad: 8 }], formaPago: 'TARJETA' });
    assert.equal(v.status, 201, JSON.stringify(v.body));
    let l = await verLotes();
    assert.equal(l.sinCaducidad, 0);
    assert.deepEqual(lotes.map((x) => [x.numero, x.existencia]), [['C3', 4], ['A1', 8], ['B2', 20]]);

    // Al cancelar regresan al mismo lote.
    const c = await gerente('POST', `/caja/ventas/${v.body.id}/cancelar`, { motivo: 'Prueba' });
    assert.equal(c.status, 201);
    l = await verLotes();
    assert.equal(l.existencia, 40);
    assert.equal(loteDe('A1').existencia, 10);
    assert.equal(l.sinCaducidad, 6);
  });

  test('si todo lo que queda está caducado, no se vende', async () => {
    const p = await gerente('POST', '/productos', { nombre: 'Jarabe viejo', precio: 30, existencia: 3, caducidad: mes(-1) });
    assert.equal(p.status, 201, JSON.stringify(p.body));
    const r = await cajero('POST', '/caja/ventas', { items: [{ productoId: p.body.id, cantidad: 1 }], formaPago: 'TARJETA' });
    assert.equal(r.status, 409);
    assert.match(r.body.message, /está caducado/);
  });

  test('pantalla por caducar y aviso del inicio', async () => {
    const r = await gerente('GET', '/productos/caducidades?meses=3');
    assert.equal(r.status, 200);
    assert.deepEqual(
      r.body.map((x) => [x.producto.nombre, x.numero, x.caducado]),
      [
        ['Amoxicilina', 'C3', true],
        ['Jarabe viejo', null, true],
        ['Amoxicilina', 'A1', false],
      ],
    );
    const seis = await gerente('GET', '/productos/caducidades?meses=12');
    assert.equal(seis.body.length, 4);
    const resumen = await gerente('GET', '/productos/caducidades/resumen');
    assert.deepEqual(resumen.body, { caducados: 2, piezasCaducadas: 7, porCaducar: 1, mesesCaducidad: 3 });
    assert.equal((await cajero('GET', '/productos/caducidades')).status, 403);
  });

  test('dar de baja lo caducado queda como merma en el historial', async () => {
    const mucho = await gerente('POST', `/productos/lotes/${loteDe('C3').id}/baja`, { cantidad: 5, motivo: 'Caducado' });
    assert.equal(mucho.status, 400);
    const r = await gerente('POST', `/productos/lotes/${loteDe('C3').id}/baja`, { cantidad: 4, motivo: 'Caducado' });
    assert.equal(r.status, 201);
    assert.equal(r.body.existencia, 36);
    const mov = await gerente('GET', `/productos/${amoxi.id}/movimientos`);
    assert.equal(mov.body[0].tipo, 'MERMA');
    assert.equal(mov.body[0].cantidad, -4);
    assert.match(mov.body[0].motivo, /Caducado \(lote C3/);
    const l = await verLotes();
    assert.equal(loteDe('C3'), undefined);
    assert.equal(l.sinCaducidad, 6);
  });

  test('corregir un lote sin pasarse de lo que hay', async () => {
    const id = loteDe('B2').id;
    const demas = await gerente('PATCH', `/productos/lotes/${id}`, { existencia: 27 });
    assert.equal(demas.status, 400);
    assert.match(demas.body.message, /a lo mucho 26/);
    const ok = await gerente('PATCH', `/productos/lotes/${id}`, { existencia: 25, lote: 'B2-X', caducidad: mes(13) });
    assert.equal(ok.status, 200);
    const l = await verLotes();
    assert.equal(loteDe('B2-X').existencia, 25);
    assert.equal(l.sinCaducidad, 1);
    assert.equal((await cajero('PATCH', `/productos/lotes/${id}`, { existencia: 1 })).status, 403);
  });
});
