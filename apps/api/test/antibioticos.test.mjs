// Pruebas del libro de control de antibióticos. Antes corre `npm run db`.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';
import { hoy } from '../dist/suscripcion/fechas.js';

let app;
let base;
const sufijo = `ab${Date.now().toString(36)}`;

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

describe('libro de antibióticos', () => {
  const admin = cliente();
  const gerente = cliente();
  const cajero = cliente();
  const doctor = cliente();
  const prod = {};
  const recetaMedico = { medicoNombre: 'Dra. Ana Torres', medicoCedula: '12345678', fechaReceta: hoy() };
  let venta1;
  let venta2;

  test('preparar farmacia, equipo y antibióticos', async () => {
    await admin('POST', '/auth/login', { usuario: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
    const usuario = `g-${sufijo}`;
    const f = await admin('POST', '/farmacias', {
      nombre: `Antibióticos ${sufijo}`,
      direccion: 'Av. Juárez 10, Colima',
      gerente: { nombre: 'Dueño', usuario, password: 'Clave2026!' },
      suscripcion: { meses: null },
    });
    assert.equal(f.status, 201);
    await gerente('POST', '/auth/login', { usuario, password: 'Clave2026!' });
    for (const [quien, clave, rol, extra] of [
      [cajero, 'caja', 'CAJERO', {}],
      [doctor, 'doc', 'DOCTOR', { cedula: '87654321' }],
    ]) {
      const u = `${clave}-${sufijo}`;
      assert.equal((await gerente('POST', '/usuarios', { nombre: `Persona ${clave}`, usuario: u, password: 'Clave2026!', rol, ...extra })).status, 201);
      await quien('POST', '/auth/login', { usuario: u, password: 'Clave2026!' });
    }
    for (const [clave, datos] of [
      ['amox', { nombre: 'Amoxil', sustanciaActiva: 'Amoxicilina', concentracion: '500 mg', presentacion: 'Cápsulas c/12', precio: 90, existencia: 5 }],
      ['cipro', { nombre: 'Ciproxina', sustanciaActiva: 'Ciprofloxacino', concentracion: '500 mg', presentacion: 'Tabletas c/14', precio: 120, existencia: 4 }],
      ['para', { nombre: 'Paracetamol', concentracion: '500 mg', precio: 20, existencia: 10 }],
    ]) {
      const r = await gerente('POST', '/productos', { stockMinimo: 1, esAntibiotico: clave !== 'para', ...datos });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      prod[clave] = r.body;
    }
    // Llega mercancía de amoxicilina.
    const e = await gerente('POST', `/productos/${prod.amox.id}/entradas`, { cantidad: 10, caducidad: '2028-03', lote: 'AX-9' });
    assert.equal(e.status, 201, JSON.stringify(e.body));
    assert.equal((await cajero('POST', '/caja/turno', { fondoInicial: 100 })).status, 201);
  });

  test('cada receta lleva su número del libro', async () => {
    const r = await cajero('POST', '/caja/ventas', {
      items: [
        { productoId: prod.amox.id, cantidad: 2 },
        { productoId: prod.cipro.id, cantidad: 1 },
        { productoId: prod.para.id, cantidad: 1 },
      ],
      formaPago: 'TARJETA',
      receta: recetaMedico, // sin decir nada: se queda la receta
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    venta1 = r.body;
    assert.deepEqual(venta1.antibioticos, { numero: 1, retenida: true });
  });

  test('si se regresa la receta, pide el domicilio del médico', async () => {
    const sinDomicilio = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: prod.amox.id, cantidad: 1 }],
      formaPago: 'TARJETA',
      receta: { ...recetaMedico, retenida: false },
    });
    assert.equal(sinDomicilio.status, 400);
    assert.match(sinDomicilio.body.message, /domicilio del médico/);

    const r = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: prod.amox.id, cantidad: 1 }],
      formaPago: 'TARJETA',
      receta: { ...recetaMedico, retenida: false, medicoDomicilio: 'Calle 5 #20, Colima' },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    venta2 = r.body;
    assert.deepEqual(venta2.antibioticos, { numero: 2, retenida: false });
    // Una venta sin antibióticos no lleva número.
    const normal = await cajero('POST', '/caja/ventas', { items: [{ productoId: prod.para.id, cantidad: 1 }], formaPago: 'TARJETA' });
    assert.equal(normal.body.antibioticos, null);
  });

  test('receta del consultorio que se regresa: el domicilio es el de la farmacia', async () => {
    const pac = (await doctor('POST', '/consultorio/pacientes', { nombre: 'Luis Gómez' })).body;
    const c = await doctor('POST', '/consultorio/consultas', {
      pacienteId: pac.id,
      motivo: 'Infección de garganta',
      receta: { items: [{ productoId: prod.cipro.id, medicamento: 'Ciproxina 500 mg', cantidad: 1 }] },
    });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const consulta = (await doctor('GET', `/consultorio/consultas/${c.body.id}`)).body;
    const r = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: prod.cipro.id, cantidad: 1 }],
      formaPago: 'TARJETA',
      recetaId: consulta.receta.id,
      receta: { medicoNombre: 'Persona doc', medicoCedula: '87654321', fechaReceta: hoy(), retenida: false },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(r.body.antibioticos, { numero: 3, retenida: false });
  });

  test('el libro junta entradas, ventas y cancelaciones con su existencia', async () => {
    assert.equal((await gerente('POST', `/caja/ventas/${venta2.id}/cancelar`, { motivo: 'Devolución' })).status, 201);

    assert.equal((await cajero('GET', '/productos/antibioticos/libro')).status, 403);
    const r = await gerente('GET', '/productos/antibioticos/libro');
    assert.equal(r.status, 200);
    assert.deepEqual(
      r.body.antibioticos.map((a) => a.nombre),
      ['Amoxil', 'Ciproxina'],
    );
    const amox = r.body.movimientos.filter((m) => m.productoId === prod.amox.id);
    assert.deepEqual(
      amox.map((m) => [m.tipo, m.cantidad, m.existenciaDespues]),
      [
        ['ALTA', 5, 5],
        ['ENTRADA', 10, 15],
        ['VENTA', -2, 13],
        ['VENTA', -1, 12],
        ['CANCELACION', 1, 13],
      ],
    );
    const v1 = amox[2];
    assert.equal(v1.numero, 1);
    assert.equal(v1.recetaRetenida, true);
    assert.equal(v1.medicoCedula, '12345678');
    assert.equal(v1.ventaFolio, venta1.folio);
    assert.match(amox[1].motivo, /AX-9/);
    const v2 = amox[3];
    assert.equal(v2.recetaRetenida, false);
    assert.equal(v2.medicoDomicilio, 'Calle 5 #20, Colima');
    assert.equal(amox[4].numero, 2); // la cancelación dice de qué receta era

    const consultorio = r.body.movimientos.find((m) => m.numero === 3);
    assert.equal(consultorio.medicoDomicilio, 'Av. Juárez 10, Colima');
    // El paracetamol no sale en el libro.
    assert.ok(!r.body.movimientos.some((m) => m.productoId === prod.para.id));

    const soloVentas = await gerente('GET', '/productos/antibioticos/libro?tipo=ventas');
    assert.ok(soloVentas.body.movimientos.every((m) => m.tipo === 'VENTA' || m.tipo === 'CANCELACION'));
    const soloCipro = await gerente('GET', `/productos/antibioticos/libro?producto=${prod.cipro.id}`);
    assert.ok(soloCipro.body.movimientos.every((m) => m.productoId === prod.cipro.id));
    const otroDia = await gerente('GET', '/productos/antibioticos/libro?desde=2020-01-01&hasta=2020-01-31');
    assert.equal(otroDia.body.movimientos.length, 0);
  });

  test('en la caja se elige al médico: los de la farmacia y los que ya se anotaron', async () => {
    assert.equal((await doctor('GET', '/caja/medicos')).status, 403);
    const m = await cajero('GET', '/caja/medicos');
    assert.equal(m.status, 200);
    assert.deepEqual(
      m.body.deLaFarmacia.map((d) => [d.nombre, d.cedula, d.domicilio]),
      [['Persona doc', '87654321', 'Av. Juárez 10, Colima']],
    );
    // La Dra. Torres ya se anotó en el libro (con su último domicilio); el doctor de la farmacia no se repite aquí.
    assert.deepEqual(m.body.otros, [{ cedula: '12345678', nombre: 'Dra. Ana Torres', domicilio: 'Calle 5 #20, Colima' }]);

    // Con domicilio de consultorio, ese es el que se usa.
    const doc = m.body.deLaFarmacia[0];
    const p = await gerente('PATCH', `/usuarios/${doc.id}`, { domicilioConsultorio: 'Consultorio 2, Av. Juárez 10' });
    assert.equal(p.status, 200, JSON.stringify(p.body));

    // Los datos del doctor salen de su cuenta, no de lo que mande la pantalla.
    const r = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: prod.amox.id, cantidad: 1 }],
      formaPago: 'TARJETA',
      receta: { medicoNombre: 'Otro nombre', medicoCedula: '0000', fechaReceta: hoy(), retenida: false, medicoId: doc.id },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const libro = await gerente('GET', '/productos/antibioticos/libro?tipo=ventas');
    const fila = libro.body.movimientos.find((x) => x.numero === r.body.antibioticos.numero);
    assert.deepEqual(
      [fila.medicoNombre, fila.medicoCedula, fila.medicoDomicilio, fila.recetaRetenida],
      ['Persona doc', '87654321', 'Consultorio 2, Av. Juárez 10', false],
    );

    // Un médico que no es doctor de esta farmacia no se acepta.
    const cajeroId = (await cajero('GET', '/auth/me')).body?.id;
    for (const medicoId of [crypto.randomUUID(), cajeroId].filter(Boolean)) {
      const mal = await cajero('POST', '/caja/ventas', {
        items: [{ productoId: prod.amox.id, cantidad: 1 }],
        formaPago: 'TARJETA',
        receta: { ...recetaMedico, medicoId },
      });
      assert.equal(mal.status, 400);
      assert.match(mal.body.message, /no es de tu farmacia/);
    }
  });
});
