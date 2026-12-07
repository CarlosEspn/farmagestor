// Pruebas de inventario y caja contra la base local. Antes corre `npm run db` en otra terminal.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';
import { hoy } from '../dist/suscripcion/fechas.js';

let app;
let base;
const sufijo = `c${Date.now().toString(36)}`;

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

describe('inventario y caja', () => {
  const admin = cliente();
  const gerente = cliente();
  const cajero = cliente();
  let paracetamol;
  let amoxicilina;
  let venta1;

  test('preparar farmacia, gerente y cajero', async () => {
    await admin('POST', '/auth/login', { usuario: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
    const f = await admin('POST', '/farmacias', {
      nombre: `Caja ${sufijo}`,
      gerente: { nombre: 'Gerente Caja', usuario: `g-${sufijo}`, password: 'Clave2026!' },
      suscripcion: { meses: null },
    });
    assert.equal(f.status, 201);
    assert.equal((await gerente('POST', '/auth/login', { usuario: `g-${sufijo}`, password: 'Clave2026!' })).status, 200);
    const c = await gerente('POST', '/usuarios', {
      nombre: 'Cajero Caja',
      usuario: `k-${sufijo}`,
      password: 'Clave2026!',
      rol: 'CAJERO',
    });
    assert.equal(c.status, 201);
    assert.equal((await cajero('POST', '/auth/login', { usuario: `k-${sufijo}`, password: 'Clave2026!' })).status, 200);
  });

  test('el cajero no entra al inventario', async () => {
    assert.equal((await cajero('GET', '/productos')).status, 403);
  });

  test('el gerente da de alta productos', async () => {
    const a = await gerente('POST', '/productos', {
      nombre: 'Paracetamol',
      sustanciaActiva: 'Paracetamol',
      concentracion: '500 mg',
      presentacion: 'tabletas',
      codigoBarras: ' 7501 00 ',
      precio: 25.5,
      existencia: 10,
    });
    assert.equal(a.status, 201);
    assert.equal(a.body.codigoBarras, '750100');
    assert.equal(a.body.stockMinimo, 5);
    paracetamol = a.body;

    const b = await gerente('POST', '/productos', {
      nombre: 'Amoxicilina',
      sustanciaActiva: 'Amoxicilina',
      concentracion: '500 mg',
      presentacion: 'cápsulas',
      precio: 120,
      existencia: 3,
      esAntibiotico: true,
    });
    assert.equal(b.status, 201);
    assert.equal(b.body.requiereReceta, true);
    amoxicilina = b.body;

    const repetido = await gerente('POST', '/productos', { nombre: 'Otro', codigoBarras: '750100', precio: 10 });
    assert.equal(repetido.status, 409);
  });

  test('entradas y ajustes quedan en el historial', async () => {
    const e = await gerente('POST', `/productos/${paracetamol.id}/entradas`, {
      cantidad: 5,
      motivo: 'Pedido',
      caducidad: '2030-06',
      lote: 'P-1',
    });
    assert.equal(e.body.existencia, 15);
    const a = await gerente('POST', `/productos/${paracetamol.id}/ajustes`, { existencia: 14, motivo: 'Conteo' });
    assert.equal(a.body.existencia, 14);
    assert.equal((await gerente('POST', `/productos/${paracetamol.id}/ajustes`, { existencia: 14, motivo: 'Igual' })).status, 400);
    const m = await gerente('GET', `/productos/${paracetamol.id}/movimientos`);
    assert.deepEqual(m.body.map((x) => [x.tipo, x.cantidad]), [['AJUSTE', -1], ['ENTRADA', 5], ['ALTA', 10]]);
  });

  test('por reabastecer muestra lo que está en el mínimo o menos', async () => {
    const r = await gerente('GET', '/productos?filtro=reabastecer');
    const ids = r.body.map((p) => p.id);
    assert.ok(ids.includes(amoxicilina.id));
    assert.ok(!ids.includes(paracetamol.id));
  });

  test('la caja busca por nombre y por código', async () => {
    const porNombre = await cajero('GET', '/caja/productos?buscar=para');
    assert.ok(porNombre.body.some((p) => p.id === paracetamol.id));
    const porCodigo = await cajero('GET', '/caja/productos?buscar=750100');
    assert.equal(porCodigo.body[0].id, paracetamol.id);
  });

  test('sin turno no se cobra', async () => {
    const r = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: paracetamol.id, cantidad: 1 }],
      formaPago: 'TARJETA',
    });
    assert.equal(r.status, 409);
  });

  test('abrir turno', async () => {
    const r = await cajero('POST', '/caja/turno', { fondoInicial: 500 });
    assert.equal(r.status, 201);
    assert.equal(r.body.efectivoEsperado, '500.00');
    assert.equal((await cajero('POST', '/caja/turno', { fondoInicial: 100 })).status, 409);
  });

  test('cobrar en efectivo calcula el cambio y descuenta existencia', async () => {
    const r = await cajero('POST', '/caja/ventas', {
      items: [
        { productoId: paracetamol.id, cantidad: 1 },
        { productoId: paracetamol.id, cantidad: 1 },
      ],
      formaPago: 'EFECTIVO',
      efectivoRecibido: 100,
    });
    assert.equal(r.status, 201);
    assert.equal(r.body.total, '51.00');
    assert.equal(r.body.cambio, '49.00');
    assert.equal(r.body.items[0].cantidad, 2);
    assert.equal(r.body.items[0].descripcion, 'Paracetamol 500 mg tabletas');
    venta1 = r.body;
    const p = (await gerente('GET', '/productos?buscar=750100')).body[0];
    assert.equal(p.existencia, 12);
  });

  test('no deja vender más de lo que hay ni con efectivo insuficiente', async () => {
    const mucho = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: paracetamol.id, cantidad: 100 }],
      formaPago: 'TARJETA',
    });
    assert.equal(mucho.status, 409);
    assert.match(mucho.body.message, /Solo hay 12/);
    const poco = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: paracetamol.id, cantidad: 1 }],
      formaPago: 'EFECTIVO',
      efectivoRecibido: 10,
    });
    assert.equal(poco.status, 400);
  });

  test('los antibióticos piden los datos de la receta', async () => {
    const sin = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: amoxicilina.id, cantidad: 1 }],
      formaPago: 'TARJETA',
    });
    assert.equal(sin.status, 400);
    const con = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: amoxicilina.id, cantidad: 1 }],
      formaPago: 'TARJETA',
      receta: { medicoNombre: 'Dra. Ana Torres', medicoCedula: '12345678', fechaReceta: hoy() },
    });
    assert.equal(con.status, 201);
    assert.equal(con.body.folio, venta1.folio + 1);
  });

  test('solo el gerente cancela, y los productos regresan', async () => {
    const ruta = `/caja/ventas/${venta1.id}/cancelar`;
    assert.equal((await cajero('POST', ruta, { motivo: 'Error' })).status, 403);
    const r = await gerente('POST', ruta, { motivo: 'Se equivocó de producto' });
    assert.equal(r.status, 201);
    assert.equal(r.body.estado, 'CANCELADA');
    assert.equal((await gerente('POST', ruta, { motivo: 'Otra vez' })).status, 409);
    const p = (await gerente('GET', '/productos?buscar=750100')).body[0];
    assert.equal(p.existencia, 14);
  });

  test('por reabastecer trae lo vendido en 30 y 7 días, sin contar canceladas', async () => {
    const r = await gerente('GET', '/productos/reabastecer');
    assert.equal(r.status, 200);
    const amox = r.body.find((p) => p.id === amoxicilina.id);
    assert.deepEqual([amox.vendidos30, amox.vendidos7], [1, 1]);
    assert.equal((await cajero('GET', '/productos/reabastecer')).status, 403);
  });

  test('ventas del día', async () => {
    const delCajero = await cajero('GET', '/caja/ventas');
    assert.equal(delCajero.body.length, 2);
    const delGerente = await gerente('GET', '/caja/ventas');
    assert.equal(delGerente.body.length, 2);
    assert.equal(delGerente.body.find((v) => v.id === venta1.id).estado, 'CANCELADA');
  });

  test('lo más vendido del día no cuenta canceladas', async () => {
    const r = await gerente('GET', '/caja/mas-vendidos');
    assert.equal(r.status, 200);
    assert.ok(r.body.length >= 1);
    assert.ok(r.body.every((p) => p.piezas > 0 && typeof p.nombre === 'string'));
    assert.equal(r.body.find((p) => p.productoId === paracetamol.id), undefined); // su venta se canceló
    assert.equal((await cajero('GET', '/caja/mas-vendidos')).status, 200);
  });

  test('contadores del menú', async () => {
    const r = await gerente('GET', '/productos/contadores');
    assert.equal(r.status, 200);
    for (const k of ['activos', 'reabastecer', 'inactivos', 'caducados', 'porCaducar']) assert.equal(typeof r.body[k], 'number');
    assert.ok(r.body.activos >= 2);
    assert.equal((await cajero('GET', '/productos/contadores')).status, 403);
  });

  test('corte de caja', async () => {
    // Cuadrar la terminal viene apagado, pero si se escribe lo que dice, se compara.
    const r = await cajero('POST', '/caja/turno/cerrar', { efectivoContado: 500, tarjetaTerminal: 120 });
    assert.equal(r.status, 201);
    assert.equal(r.body.efectivoEsperado, '500.00'); // la venta en efectivo se canceló
    assert.equal(r.body.tarjeta, '120.00');
    assert.equal(r.body.diferencia, '0.00');
    assert.equal(r.body.diferenciaTarjeta, '0.00');
    assert.equal((await cajero('GET', '/caja/turno')).body, null);
  });
});
