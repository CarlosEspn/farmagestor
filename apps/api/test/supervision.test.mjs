// Pruebas de lo que ve el gerente de todo su equipo y del historial que no se puede borrar. Antes corre `npm run db`.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';
import { hoy } from '../dist/suscripcion/fechas.js';

let app;
let base;
const sufijo = `s${Date.now().toString(36)}`;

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

describe('supervisión del gerente', () => {
  const admin = cliente();
  const gerente = cliente();
  const cajera = cliente();
  const cajero2 = cliente();
  const doctor = cliente();
  const otroGerente = cliente(); // de otra farmacia
  const ids = {};
  const prod = {};
  let venta1;
  let venta2;
  let consulta;

  test('preparar farmacia, equipo, productos', async () => {
    await admin('POST', '/auth/login', { usuario: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
    for (const [g, usuario] of [
      [gerente, `g-${sufijo}`],
      [otroGerente, `g2-${sufijo}`],
    ]) {
      const f = await admin('POST', '/farmacias', {
        nombre: `Supervisión ${usuario}`,
        gerente: { nombre: 'Dueño', usuario, password: 'Clave2026!' },
        suscripcion: { meses: null },
      });
      assert.equal(f.status, 201);
      assert.equal((await g('POST', '/auth/login', { usuario, password: 'Clave2026!' })).status, 200);
    }
    const alta = async (quien, clave, rol, extra = {}) => {
      const usuario = `${clave}-${sufijo}`;
      const r = await gerente('POST', '/usuarios', { nombre: `Persona ${clave}`, usuario, password: 'Clave2026!', rol, ...extra });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      ids[clave] = r.body.id;
      assert.equal((await quien('POST', '/auth/login', { usuario, password: 'Clave2026!' })).status, 200);
    };
    await alta(cajera, 'manana', 'CAJERO');
    await alta(cajero2, 'tarde', 'CAJERO');
    await alta(doctor, 'doc', 'DOCTOR', { cedula: '12345678' });

    for (const [clave, datos] of [
      ['para', { nombre: 'Paracetamol', concentracion: '500 mg', precio: 20, existencia: 30 }],
      ['ibu', { nombre: 'Ibuprofeno', concentracion: '400 mg', precio: 35, existencia: 20 }],
    ]) {
      const r = await gerente('POST', '/productos', { stockMinimo: 1, ...datos });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      prod[clave] = r.body;
    }
  });

  test('solo el gerente entra a supervisión', async () => {
    for (const ruta of ['/supervision/resumen', '/supervision/ventas', '/supervision/consultas', '/supervision/historial']) {
      assert.equal((await cajera('GET', ruta)).status, 403);
      assert.equal((await doctor('GET', ruta)).status, 403);
      assert.equal((await admin('GET', ruta)).status, 403);
    }
    assert.equal((await gerente('GET', '/supervision/resumen')).status, 200);
  });

  test('el día de trabajo: dos cajeros y un doctor', async () => {
    assert.equal((await cajera('POST', '/caja/turno', { fondoInicial: 500 })).status, 201);
    venta1 = (await cajera('POST', '/caja/ventas', { items: [{ productoId: prod.para.id, cantidad: 2 }], formaPago: 'EFECTIVO', efectivoRecibido: 100 })).body;
    assert.equal(venta1.total, '40.00');
    venta2 = (await cajera('POST', '/caja/ventas', { items: [{ productoId: prod.ibu.id, cantidad: 1 }], formaPago: 'TARJETA' })).body;
    // Quitó un producto antes de cobrar, y vació otra venta.
    assert.equal((await cajera('POST', '/caja/quitados', { motivo: 'QUITADO', items: [{ productoId: prod.ibu.id, cantidad: 2 }] })).status, 201);
    assert.equal(
      (await cajera('POST', '/caja/quitados', { motivo: 'VACIADA', items: [{ productoId: prod.para.id, cantidad: 1 }, { productoId: prod.ibu.id, cantidad: 1 }] }))
        .status,
      201,
    );
    // Un producto de otra farmacia no se anota.
    const ajeno = (await otroGerente('POST', '/productos', { nombre: 'Ajeno', precio: 10, existencia: 1, stockMinimo: 1 })).body;
    assert.equal((await cajera('POST', '/caja/quitados', { motivo: 'QUITADO', items: [{ productoId: ajeno.id, cantidad: 1 }] })).status, 201);
    assert.equal((await cajera('POST', '/caja/turno/cerrar', { efectivoContado: 530, tarjetaTerminal: 25 })).status, 201); // faltaron $10

    assert.equal((await cajero2('POST', '/caja/turno', { fondoInicial: 300 })).status, 201);
    await cajero2('POST', '/caja/ventas', { items: [{ productoId: prod.para.id, cantidad: 1 }], formaPago: 'TRANSFERENCIA' });

    // El gerente cancela la venta de tarjeta de la cajera.
    assert.equal((await gerente('POST', `/caja/ventas/${venta2.id}/cancelar`, { motivo: 'Se equivocó de producto' })).status, 201);

    const pac = (await doctor('POST', '/consultorio/pacientes', { nombre: 'Juan Pérez', sexo: 'MASCULINO' })).body;
    const c = await doctor('POST', '/consultorio/consultas', {
      pacienteId: pac.id,
      motivo: 'Dolor de cabeza',
      diagnostico: 'Cefalea tensional',
      receta: { items: [{ productoId: prod.para.id, medicamento: 'Paracetamol 500 mg', cantidad: 1 }] },
    });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    consulta = c.body;

    // El gerente sube el precio: queda de cuánto a cuánto.
    assert.equal((await gerente('PATCH', `/productos/${prod.ibu.id}`, { precio: 38 })).status, 200);
  });

  test('resumen por empleado', async () => {
    const r = await gerente('GET', `/supervision/resumen?desde=${hoy()}&hasta=${hoy()}`);
    assert.equal(r.status, 200);
    const manana = r.body.cajeros.find((c) => c.id === ids.manana);
    assert.equal(manana.ventas, 1);
    assert.equal(manana.vendido, '40.00');
    assert.equal(manana.canceladas, 1);
    assert.equal(manana.montoCancelado, '35.00');
    assert.equal(manana.quitados, 2); // el producto ajeno no cuenta
    assert.equal(manana.montoQuitado, '125.00'); // 2 × 35 + (20 + 35)
    assert.equal(manana.turnos.length, 1);
    assert.equal(manana.turnos[0].diferencia, '-10.00');
    const tarde = r.body.cajeros.find((c) => c.id === ids.tarde);
    assert.equal(tarde.transferencia, '20.00');
    assert.equal(tarde.turnos[0].cerradoEn, null);
    const doc = r.body.doctores.find((d) => d.id === ids.doc);
    assert.deepEqual([doc.consultas, doc.pacientes, doc.recetas, doc.surtidas], [1, 1, 1, 0]);
    assert.equal(r.body.totales.vendido, '60.00');

    // Otra farmacia no ve nada de esta.
    const otro = await otroGerente('GET', '/supervision/resumen');
    assert.ok(!otro.body.cajeros.some((c) => c.id === ids.manana));
  });

  test('ventas con filtros', async () => {
    const todas = await gerente('GET', '/supervision/ventas');
    assert.equal(todas.status, 200);
    assert.equal(todas.body.ventas.length, 3);
    assert.deepEqual(todas.body.resumen, { cobradas: 2, vendido: '60.00', canceladas: 1, montoCancelado: '35.00' });

    const canceladas = await gerente('GET', '/supervision/ventas?estado=canceladas');
    assert.equal(canceladas.body.ventas.length, 1);
    assert.equal(canceladas.body.ventas[0].canceladaPor, 'Dueño');
    assert.equal(canceladas.body.ventas[0].motivoCancelacion, 'Se equivocó de producto');

    const deLaTarde = await gerente('GET', `/supervision/ventas?usuario=${ids.tarde}`);
    assert.equal(deLaTarde.body.ventas.length, 1);
    assert.equal(deLaTarde.body.ventas[0].cajero, 'Persona tarde');

    assert.equal((await gerente('GET', '/supervision/ventas?desde=2026-02-10&hasta=2026-02-01')).status, 400);
    const ayer = await gerente('GET', '/supervision/ventas?desde=2020-01-01&hasta=2020-01-02');
    assert.equal(ayer.body.ventas.length, 0);
  });

  test('cortes de caja', async () => {
    const r = await gerente('GET', '/supervision/cortes');
    assert.equal(r.body.turnos.length, 2);
    const cerrado = r.body.turnos.find((t) => t.usuarioId === ids.manana);
    assert.equal(cerrado.efectivoEsperado, '540.00');
    assert.equal(cerrado.diferencia, '-10.00');
    const abierto = r.body.turnos.find((t) => t.usuarioId === ids.tarde);
    assert.equal(abierto.cerradoEn, null);
    assert.equal(abierto.totalVendido, '20.00');
  });

  test('consultas del doctor, completas y solo para ver', async () => {
    const lista = await gerente('GET', `/supervision/consultas?usuario=${ids.doc}`);
    assert.equal(lista.body.consultas.length, 1);
    assert.equal(lista.body.consultas[0].paciente.nombre, 'Juan Pérez');
    assert.equal(lista.body.consultas[0].recetaFolio, 1);

    const d = await gerente('GET', `/supervision/consultas/${consulta.id}`);
    assert.equal(d.status, 200);
    assert.equal(d.body.diagnostico, 'Cefalea tensional');
    assert.equal(d.body.esMia, false);
    // Sigue sin poder cambiarla.
    assert.equal((await gerente('PATCH', `/consultorio/consultas/${consulta.id}`, { motivo: 'Otro' })).status, 403);
    assert.equal((await otroGerente('GET', `/supervision/consultas/${consulta.id}`)).status, 404);
  });

  test('historial de todo lo que pasó', async () => {
    const r = await gerente('GET', '/supervision/historial');
    assert.equal(r.status, 200);
    const tipos = new Set(r.body.eventos.map((e) => e.tipo));
    for (const t of [
      'SESION',
      'USUARIO_NUEVO',
      'PRODUCTO_NUEVO',
      'TURNO_ABIERTO',
      'VENTA',
      'PRODUCTO_QUITADO',
      'VENTA_VACIADA',
      'TURNO_CERRADO',
      'VENTA_CANCELADA',
      'PACIENTE_NUEVO',
      'CONSULTA',
      'RECETA',
      'PRODUCTO_EDITADO',
      'CONSULTA_VISTA',
    ]) {
      assert.ok(tipos.has(t), `falta ${t}`);
    }
    const textos = r.body.eventos.map((e) => e.descripcion);
    assert.ok(textos.includes('Quitó 2 de Ibuprofeno 400 mg ($70.00) de una venta antes de cobrarla'));
    assert.ok(textos.some((t) => t.startsWith('Hizo el corte de caja') && t.includes('(faltaron $10.00)')));
    assert.ok(textos.includes('Cambió Ibuprofeno 400 mg: precio de $35.00 a $38.00'));
    assert.ok(textos.some((t) => t.startsWith('Canceló la venta') && t.endsWith('Motivo: Se equivocó de producto')));

    const cancelaciones = await gerente('GET', '/supervision/historial?grupo=cancelaciones');
    assert.ok(cancelaciones.body.eventos.every((e) => ['VENTA_CANCELADA', 'PRODUCTO_QUITADO', 'VENTA_VACIADA'].includes(e.tipo)));
    assert.equal(cancelaciones.body.eventos.length, 3);

    const deLaCajera = await gerente('GET', `/supervision/historial?usuario=${ids.manana}`);
    assert.ok(deLaCajera.body.eventos.every((e) => e.usuarioId === ids.manana));

    // "Ver más": lo anterior al primero no lo repite.
    const primero = r.body.eventos[0];
    const despues = await gerente('GET', `/supervision/historial?antes=${encodeURIComponent(primero.cursor)}`);
    assert.equal(despues.body.eventos.length, r.body.eventos.length - 1);
    assert.ok(!despues.body.eventos.some((e) => e.id === primero.id));
  });
});
