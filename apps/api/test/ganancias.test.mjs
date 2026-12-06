// Pruebas de costo y ganancia. Antes corre `npm run db`.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';
import { costoPromedio } from '../dist/inventario/inventario.service.js';

let app;
let base;
const sufijo = `gn${Date.now().toString(36)}`;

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

test('costo promedio al llegar mercancía', () => {
  assert.equal(costoPromedio(null, 5, 10, 12), '12.00');
  assert.equal(costoPromedio('10.00', 0, 10, 12), '12.00'); // no quedaba nada
  assert.equal(costoPromedio('10.00', 8, 10, 16), '13.33'); // (8×10 + 10×16) / 18
  assert.equal(costoPromedio('10.00', 10, 10, 10), '10.00');
});

describe('costo y ganancia', () => {
  const admin = cliente();
  const gerente = cliente();
  const cajero = cliente();
  const prod = {};
  const vender = (items) => cajero('POST', '/caja/ventas', { items, formaPago: 'TARJETA' });
  const ganancias = async () => {
    const r = await gerente('GET', '/supervision/ganancias');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };

  test('preparar farmacia, cajero y productos', async () => {
    await admin('POST', '/auth/login', { usuario: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
    const usuario = `g-${sufijo}`;
    const f = await admin('POST', '/farmacias', {
      nombre: `Ganancias ${sufijo}`,
      gerente: { nombre: 'Dueño', usuario, password: 'Clave2026!' },
      suscripcion: { meses: null },
    });
    assert.equal(f.status, 201);
    await gerente('POST', '/auth/login', { usuario, password: 'Clave2026!' });
    const u = `caja-${sufijo}`;
    assert.equal((await gerente('POST', '/usuarios', { nombre: 'Rosa', usuario: u, password: 'Clave2026!', rol: 'CAJERO' })).status, 201);
    await cajero('POST', '/auth/login', { usuario: u, password: 'Clave2026!' });

    for (const [clave, datos] of [
      ['a', { nombre: 'Paracetamol', concentracion: '500 mg', precio: 20, costo: 10, existencia: 10 }],
      ['b', { nombre: 'Jarabe', precio: 50, existencia: 5 }], // sin costo
      ['c', { nombre: 'Vitamina', precio: 30, costo: 35, existencia: 2 }], // cuesta más de lo que se vende
    ]) {
      const r = await gerente('POST', '/productos', { stockMinimo: 1, ...datos });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      prod[clave] = r.body;
    }
    assert.equal(prod.a.costo, '10.00');
    assert.equal(prod.b.costo, null);
    assert.equal((await cajero('POST', '/caja/turno', { fondoInicial: 0 })).status, 201);
  });

  test('el cajero no ve costos ni ganancias', async () => {
    const r = await cajero('GET', '/caja/productos?buscar=Paracetamol');
    assert.equal(r.status, 200);
    assert.ok(r.body.length > 0);
    assert.ok(!('costo' in r.body[0]));
    assert.equal((await cajero('GET', '/supervision/ganancias')).status, 403);
    assert.equal((await cajero('GET', '/productos')).status, 403);
  });

  test('cada venta guarda su costo y la ganancia solo cuenta lo que tiene costo', async () => {
    assert.equal((await vender([{ productoId: prod.a.id, cantidad: 2 }, { productoId: prod.b.id, cantidad: 1 }])).status, 201);
    // Una cancelada no cuenta.
    const cancelada = await vender([{ productoId: prod.a.id, cantidad: 1 }]);
    assert.equal((await gerente('POST', `/caja/ventas/${cancelada.body.id}/cancelar`, { motivo: 'Prueba' })).status, 201);

    const g = await ganancias();
    assert.equal(g.agrupado, 'hora');
    assert.equal(g.totales.ventas, 1);
    assert.equal(g.totales.vendido, '90.00');
    assert.equal(g.totales.vendidoConCosto, '40.00');
    assert.equal(g.totales.costo, '20.00');
    assert.equal(g.totales.ganancia, '20.00');
    assert.equal(g.totales.margen, 50);
    assert.equal(g.totales.piezasSinCosto, 1);
    const suma = g.serie.reduce((s, x) => s + Number(x.ganancia), 0);
    assert.equal(suma, 20);
    assert.deepEqual(g.cajeros.map((c) => [c.nombre, c.ganancia]), [['Rosa', '20.00']]);
    assert.deepEqual(g.conPerdida.map((p) => p.nombre), ['Vitamina']);
  });

  test('llega mercancía a otro costo: se saca el promedio', async () => {
    // Quedaban 8 a $10; llegan 10 a $16 → (80 + 160) / 18 = $13.33.
    const e = await gerente('POST', `/productos/${prod.a.id}/entradas`, { cantidad: 10, costo: 16, sinCaducidad: true });
    assert.equal(e.status, 201, JSON.stringify(e.body));
    assert.equal(e.body.costo, '13.33');
    const mov = (await gerente('GET', `/productos/${prod.a.id}/movimientos`)).body;
    assert.equal(mov[0].costoUnitario, '16.00');
    // Una entrada sin costo no lo cambia.
    const sinCosto = await gerente('POST', `/productos/${prod.a.id}/entradas`, { cantidad: 2, sinCaducidad: true });
    assert.equal(sinCosto.body.costo, '13.33');
  });

  test('al ponerle costo por primera vez, sus ventas anteriores lo toman', async () => {
    const lista = await gerente('GET', '/productos?filtro=sincosto');
    assert.deepEqual(lista.body.map((p) => p.nombre), ['Jarabe']);
    assert.equal((await gerente('GET', '/productos/contadores')).body.sinCosto, 1);

    const p = await gerente('PATCH', `/productos/${prod.b.id}`, { costo: 30 });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    const g = await ganancias();
    assert.equal(g.totales.costo, '50.00');
    assert.equal(g.totales.ganancia, '40.00');
    assert.equal(g.totales.piezasSinCosto, 0);
    assert.equal((await gerente('GET', '/productos/contadores')).body.sinCosto, 0);

    // El cambio de costo queda en el historial.
    const h = (await gerente('GET', '/supervision/historial?grupo=inventario')).body;
    assert.ok(h.eventos.some((e) => /costo de sin anotar a \$30\.00/.test(e.descripcion)));
  });

  test('las ventas nuevas usan el costo de ese momento', async () => {
    assert.equal((await vender([{ productoId: prod.a.id, cantidad: 1 }])).status, 201);
    const g = await ganancias();
    const a = g.productos.find((x) => x.productoId === prod.a.id);
    assert.equal(a.piezas, 3);
    assert.equal(a.vendido, '60.00');
    assert.equal(a.costo, '33.33'); // 2 × $10 + 1 × $13.33
    assert.equal(a.ganancia, '26.67');
    // El de más ganancia va primero.
    assert.equal(g.productos[0].productoId, prod.a.id);
    // Lo que vale el inventario: Paracetamol 19 × $13.33, Jarabe 4 × $30, Vitamina 2 × $35.
    assert.equal(g.inventario.piezas, 25);
    assert.equal(Number(g.inventario.valorCosto).toFixed(2), (19 * 13.33 + 4 * 30 + 2 * 35).toFixed(2));
  });

  test('por día en un rango de varios días', async () => {
    const r = await gerente('GET', '/supervision/ganancias?desde=2026-01-01&hasta=2026-01-07');
    assert.equal(r.body.agrupado, 'dia');
    assert.equal(r.body.serie.length, 7);
    assert.equal(r.body.totales.vendido, '0.00');
    assert.equal(r.body.totales.margen, null);
    const anio = await gerente('GET', '/supervision/ganancias?desde=2026-01-01&hasta=2026-12-31');
    assert.equal(anio.body.agrupado, 'mes');
    assert.equal(anio.body.serie.length, 12);
  });
});
