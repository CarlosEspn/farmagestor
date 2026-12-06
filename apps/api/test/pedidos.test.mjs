// Pruebas de proveedores y pedidos. Antes corre `npm run db`.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';

let app;
let base;
const sufijo = `pd${Date.now().toString(36)}`;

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

describe('proveedores y pedidos', () => {
  const admin = cliente();
  const gerente = cliente();
  const cajero = cliente();
  const prod = {};
  const prov = {};
  let pedido;

  test('preparar farmacia, cajero y productos', async () => {
    await admin('POST', '/auth/login', { usuario: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
    const usuario = `g-${sufijo}`;
    const f = await admin('POST', '/farmacias', {
      nombre: `Pedidos ${sufijo}`,
      gerente: { nombre: 'Dueño', usuario, password: 'Clave2026!' },
      suscripcion: { meses: null },
    });
    assert.equal(f.status, 201);
    await gerente('POST', '/auth/login', { usuario, password: 'Clave2026!' });
    const u = `caja-${sufijo}`;
    assert.equal((await gerente('POST', '/usuarios', { nombre: 'Rosa', usuario: u, password: 'Clave2026!', rol: 'CAJERO' })).status, 201);
    await cajero('POST', '/auth/login', { usuario: u, password: 'Clave2026!' });
    for (const [clave, datos] of [
      ['a', { nombre: 'Amoxil', concentracion: '500 mg', precio: 30, costo: 10, existencia: 2, stockMinimo: 5 }],
      ['b', { nombre: 'Gasas', precio: 5, existencia: 0, stockMinimo: 3 }],
      ['c', { nombre: 'Viejo', precio: 5, existencia: 0, stockMinimo: 3 }],
    ]) {
      const r = await gerente('POST', '/productos', datos);
      assert.equal(r.status, 201, JSON.stringify(r.body));
      prod[clave] = r.body;
    }
    assert.equal((await gerente('PATCH', `/productos/${prod.c.id}`, { activo: false })).status, 200);
  });

  test('los proveedores se guardan para elegirlos después', async () => {
    assert.equal((await cajero('GET', '/proveedores')).status, 403);
    assert.equal((await cajero('GET', '/pedidos')).status, 403);

    const r = await gerente('POST', '/proveedores', {
      nombre: 'Nadro',
      telefono: '312 123 4567',
      agente: 'Luis',
      diasVisita: [4, 1, 1],
      rfc: 'nad 910101ab1',
      direccion: 'Av. Siempre Viva 1',
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(r.body.diasVisita, [1, 4]);
    assert.equal(r.body.rfc, 'NAD910101AB1');
    prov.nadro = r.body;
    assert.equal((await gerente('POST', '/proveedores', { nombre: 'nadro' })).status, 409);
    assert.equal((await gerente('POST', '/proveedores', { nombre: 'Otro', rfc: 'XX' })).status, 400);
    assert.equal((await gerente('POST', '/proveedores', { nombre: 'Otro', telefono: '123' })).status, 400);
    prov.marzam = (await gerente('POST', '/proveedores', { nombre: 'Marzam' })).body;

    const lista = await gerente('GET', '/proveedores');
    assert.deepEqual(lista.body.map((p) => p.nombre), ['Marzam', 'Nadro']);
  });

  test('se arma el pedido y Por reabastecer avisa que ya está pedido', async () => {
    const malo = await gerente('POST', '/pedidos', {
      proveedorId: prov.nadro.id,
      items: [{ productoId: prod.a.id, cantidad: 1 }, { productoId: prod.a.id, cantidad: 2 }],
    });
    assert.equal(malo.status, 400);
    const inactivo = await gerente('POST', '/pedidos', { proveedorId: prov.nadro.id, items: [{ productoId: prod.c.id, cantidad: 1 }] });
    assert.equal(inactivo.status, 400);

    const r = await gerente('POST', '/pedidos', {
      proveedorId: prov.nadro.id,
      nota: 'Entregar en la mañana',
      items: [{ productoId: prod.a.id, cantidad: 10 }, { productoId: prod.b.id, cantidad: 6 }],
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    pedido = r.body;
    assert.equal(pedido.folio, 1);
    assert.equal(pedido.estado, 'PENDIENTE');
    assert.equal(pedido.proveedor.nombre, 'Nadro');
    assert.equal(pedido.items.length, 2);

    const re = await gerente('GET', '/productos/reabastecer');
    const a = re.body.find((p) => p.id === prod.a.id);
    assert.deepEqual([a.pedido.folio, a.pedido.cantidad, a.pedido.proveedor], [1, 10, 'Nadro']);

    const lista = await gerente('GET', '/pedidos');
    assert.deepEqual(lista.body.map((p) => [p.folio, p.productos, p.piezas]), [[1, 2, 16]]);
  });

  test('mientras no llega se puede cambiar', async () => {
    const r = await gerente('PATCH', `/pedidos/${pedido.id}`, {
      proveedorId: prov.marzam.id,
      items: [{ productoId: prod.a.id, cantidad: 12 }, { productoId: prod.b.id, cantidad: 6 }],
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.proveedor.nombre, 'Marzam');
    assert.equal(r.body.items.find((i) => i.productoId === prod.a.id).cantidad, 12);
  });

  test('al recibirlo se le da entrada a todo con su costo y caducidad', async () => {
    const sinCaducidad = await gerente('POST', `/pedidos/${pedido.id}/recibir`, {
      items: [{ productoId: prod.a.id, cantidad: 12, costo: 16 }],
    });
    assert.equal(sinCaducidad.status, 400);
    const nada = await gerente('POST', `/pedidos/${pedido.id}/recibir`, {
      items: [{ productoId: prod.a.id, cantidad: 0 }],
    });
    assert.equal(nada.status, 400);

    const r = await gerente('POST', `/pedidos/${pedido.id}/recibir`, {
      items: [
        { productoId: prod.a.id, cantidad: 12, costo: 16, caducidad: '2028-03', lote: 'L1' },
        { productoId: prod.b.id, cantidad: 5, costo: 2, sinCaducidad: true },
      ],
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.estado, 'RECIBIDO');
    const b = r.body.items.find((i) => i.productoId === prod.b.id);
    assert.deepEqual([b.cantidad, b.cantidadRecibida, b.costoUnitario], [6, 5, '2.00']);

    const productos = (await gerente('GET', '/productos')).body;
    const a = productos.find((p) => p.id === prod.a.id);
    // Había 2 a $10 y llegaron 12 a $16: (20 + 192) / 14 = $15.14.
    assert.deepEqual([a.existencia, a.costo], [14, '15.14']);
    assert.equal(productos.find((p) => p.id === prod.b.id).costo, '2.00');

    const mov = (await gerente('GET', `/productos/${prod.a.id}/movimientos`)).body[0];
    assert.deepEqual([mov.tipo, mov.cantidad, mov.costoUnitario, mov.proveedor], ['ENTRADA', 12, '16.00', 'Marzam']);
    assert.match(mov.motivo, /Pedido 1/);
    const lotes = (await gerente('GET', `/productos/${prod.a.id}/lotes`)).body.lotes;
    assert.deepEqual(lotes.map((l) => [l.numero, l.caduca, l.existencia]), [['L1', '2028-03-31', 12]]);

    const recibidos = (await gerente('GET', '/pedidos?estado=RECIBIDO')).body;
    assert.deepEqual(recibidos.map((p) => [p.folio, p.piezasRecibidas, p.total]), [[1, 17, '202.00']]);

    // Ya no se puede volver a recibir ni cancelar.
    assert.equal((await gerente('POST', `/pedidos/${pedido.id}/recibir`, { items: [{ productoId: prod.a.id, cantidad: 1, sinCaducidad: true }] })).status, 409);
    assert.equal((await gerente('POST', `/pedidos/${pedido.id}/cancelar`)).status, 409);

    const h = (await gerente('GET', '/supervision/historial?grupo=inventario')).body.eventos.map((e) => e.descripcion);
    assert.ok(h.some((d) => /Recibió el pedido 1 de Marzam: llegaron 17 de 18 piezas, \$202\.00/.test(d)), h.join('\n'));
    assert.ok(h.some((d) => /Hizo el pedido 1 a Nadro/.test(d)));
  });

  test('un pedido que ya no va a llegar se cancela', async () => {
    const p = (await gerente('POST', '/pedidos', { proveedorId: prov.nadro.id, items: [{ productoId: prod.b.id, cantidad: 3 }] })).body;
    assert.equal(p.folio, 2);
    const c = await gerente('POST', `/pedidos/${p.id}/cancelar`);
    assert.equal(c.status, 201);
    assert.equal(c.body.estado, 'CANCELADO');
    assert.deepEqual((await gerente('GET', '/pedidos?estado=CANCELADO')).body.map((x) => x.folio), [2]);
    assert.deepEqual((await gerente('GET', '/pedidos')).body, []);
  });

  test('en una entrada suelta también se elige el proveedor', async () => {
    const r = await gerente('POST', `/productos/${prod.b.id}/entradas`, { cantidad: 2, sinCaducidad: true, proveedorId: prov.nadro.id });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const mov = (await gerente('GET', `/productos/${prod.b.id}/movimientos`)).body[0];
    assert.equal(mov.proveedor, 'Nadro');
    const ajeno = await gerente('POST', `/productos/${prod.b.id}/entradas`, {
      cantidad: 1,
      sinCaducidad: true,
      proveedorId: '00000000-0000-4000-8000-000000000000',
    });
    assert.equal(ajeno.status, 400);
  });

  test('un proveedor dado de baja ya no sale para elegir', async () => {
    assert.equal((await gerente('PATCH', `/proveedores/${prov.nadro.id}`, { activo: false })).status, 200);
    assert.deepEqual((await gerente('GET', '/proveedores')).body.map((p) => p.nombre), ['Marzam']);
    assert.equal((await gerente('GET', '/proveedores?todos=1')).body.length, 2);
    const r = await gerente('POST', '/pedidos', { proveedorId: prov.nadro.id, items: [{ productoId: prod.a.id, cantidad: 1 }] });
    assert.equal(r.status, 400);
  });
});
