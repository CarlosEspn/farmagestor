// Pruebas del consultorio (pacientes, consultas y recetas) contra la base local. Antes corre `npm run db`.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';
import { hoy } from '../dist/suscripcion/fechas.js';

let app;
let base;
const sufijo = `d${Date.now().toString(36)}`;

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

describe('consultorio', () => {
  const admin = cliente();
  const gerente = cliente();
  const cajero = cliente();
  const doctor = cliente();
  const doctor2 = cliente();
  const otroDoctor = cliente(); // de otra farmacia
  const prod = {};
  let paciente;
  let consulta;
  let receta;

  async function farmaciaConGerente(nombre, g, usuario) {
    const f = await admin('POST', '/farmacias', {
      nombre,
      gerente: { nombre: 'Gerente Consultorio', usuario, password: 'Clave2026!' },
      suscripcion: { meses: null },
    });
    assert.equal(f.status, 201);
    assert.equal((await g('POST', '/auth/login', { usuario, password: 'Clave2026!' })).status, 200);
  }

  async function alta(g, quien, usuario, rol, extra = {}) {
    const r = await g('POST', '/usuarios', { nombre: `Dr ${usuario}`, usuario, password: 'Clave2026!', rol, ...extra });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal((await quien('POST', '/auth/login', { usuario, password: 'Clave2026!' })).status, 200);
  }

  const datosDoctor = {
    cedula: '12345678',
    institucionCedula: 'Universidad de Colima',
    especialidad: 'Medicina general',
    domicilioConsultorio: 'Av. Siempre Viva 123',
    telefonoConsultorio: '312 000 0000',
  };

  test('preparar farmacias, doctores, cajero y productos', async () => {
    await admin('POST', '/auth/login', { usuario: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
    await farmaciaConGerente(`Consultorio ${sufijo}`, gerente, `g-${sufijo}`);
    await alta(gerente, doctor, `doc-${sufijo}`, 'DOCTOR', datosDoctor);
    await alta(gerente, doctor2, `doc2-${sufijo}`, 'DOCTOR', { cedula: '87654321' });
    await alta(gerente, cajero, `k-${sufijo}`, 'CAJERO');

    const otroGerente = cliente();
    await farmaciaConGerente(`Otra ${sufijo}`, otroGerente, `g2-${sufijo}`);
    await alta(otroGerente, otroDoctor, `doc3-${sufijo}`, 'DOCTOR', { cedula: '11112222' });

    const crear = async (clave, datos) => {
      const r = await gerente('POST', '/productos', { stockMinimo: 1, ...datos });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      prod[clave] = r.body;
    };
    await crear('tempra', { nombre: 'Tempra', sustanciaActiva: 'Paracetamol', concentracion: '500 mg', categoria: 'Analgésico', precio: 72, existencia: 0 });
    await crear('generico', { nombre: 'Paracetamol genérico', sustanciaActiva: ' paracetamol ', concentracion: '500 mg', categoria: 'Analgésico', precio: 19, existencia: 30 });
    await crear('p750', { nombre: 'Paracetamol 750', sustanciaActiva: 'Paracetamol', concentracion: '750 mg', categoria: 'Analgésico', precio: 24, existencia: 5 });
    await crear('ibu', { nombre: 'Ibuprofeno', sustanciaActiva: 'Ibuprofeno', concentracion: '400 mg', categoria: 'Analgésico', precio: 30, existencia: 8 });
    await crear('naproxeno', { nombre: 'Naproxeno', sustanciaActiva: 'Naproxeno', concentracion: '250 mg', categoria: 'Analgésico', precio: 40, existencia: 0 });
    await crear('amoxi', { nombre: 'Amoxicilina', sustanciaActiva: 'Amoxicilina', concentracion: '500 mg', categoria: 'Antibiótico', precio: 55, existencia: 10, esAntibiotico: true });
  });

  test('solo el doctor entra al consultorio', async () => {
    assert.equal((await gerente('GET', '/consultorio/pacientes')).status, 403);
    assert.equal((await cajero('GET', '/consultorio/consultas')).status, 403);
    assert.equal((await admin('GET', '/consultorio/pacientes')).status, 403);
    assert.equal((await doctor('GET', '/consultorio/pacientes')).status, 200);
  });

  test('el doctor da de alta y busca pacientes', async () => {
    const malo = await doctor('POST', '/consultorio/pacientes', { nombre: 'X', fechaNacimiento: '2999-01-01' });
    assert.equal(malo.status, 400);

    const r = await doctor('POST', '/consultorio/pacientes', {
      nombre: 'María López Ruiz',
      sexo: 'FEMENINO',
      fechaNacimiento: '1990-05-12',
      telefono: '312 111 2233',
      alergias: 'Penicilina',
      domicilio: '',
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    paciente = r.body;
    assert.equal(paciente.domicilio, null);

    // Sin acentos ni mayúsculas también lo encuentra, y por teléfono.
    const busca = await doctor('GET', '/consultorio/pacientes?buscar=MARIA%20lopez');
    assert.equal(busca.status, 200);
    assert.ok(busca.body.some((p) => p.id === paciente.id));
    const porTel = await doctor('GET', `/consultorio/pacientes?buscar=${encodeURIComponent('111 2233')}`);
    assert.ok(porTel.body.some((p) => p.id === paciente.id));

    const editado = await doctor('PATCH', `/consultorio/pacientes/${paciente.id}`, { alergias: null });
    assert.equal(editado.status, 200);
    assert.equal(editado.body.alergias, null);
    await doctor('PATCH', `/consultorio/pacientes/${paciente.id}`, { alergias: 'Penicilina' });
  });

  test('los pacientes de otra farmacia no se ven', async () => {
    assert.equal((await otroDoctor('GET', `/consultorio/pacientes/${paciente.id}`)).status, 404);
    const lista = await otroDoctor('GET', '/consultorio/pacientes');
    assert.ok(!lista.body.some((p) => p.id === paciente.id));
  });

  test('buscar medicamentos trae primero lo que sí hay, con similares y alternativas', async () => {
    const r = await doctor('GET', `/consultorio/medicamentos?buscar=${encodeURIComponent('analgesico')}`);
    assert.equal(r.body.length, 5);
    const r2 = await doctor('GET', '/consultorio/medicamentos?buscar=paracetamol');
    assert.equal(r2.status, 200);
    assert.deepEqual(
      r2.body.map((p) => p.nombre),
      ['Paracetamol 750', 'Paracetamol genérico', 'Tempra'],
    );

    const s = await doctor('GET', `/consultorio/medicamentos/${prod.tempra.id}/similares`);
    assert.equal(s.status, 200);
    // Misma concentración primero; solo con existencia.
    assert.deepEqual(s.body.similares.map((p) => p.nombre), ['Paracetamol genérico', 'Paracetamol 750']);
    assert.equal(s.body.similares[0].mismaConcentracion, true);
    // Misma categoría con otra sustancia y con existencia (el naproxeno está agotado).
    assert.deepEqual(s.body.alternativas.map((p) => p.nombre), ['Ibuprofeno']);

    assert.equal((await otroDoctor('GET', `/consultorio/medicamentos/${prod.tempra.id}/similares`)).status, 404);
  });

  test('el doctor ve el inventario pero no lo puede cambiar', async () => {
    const todos = await doctor('GET', '/consultorio/inventario');
    assert.equal(todos.status, 200);
    assert.equal(todos.body.length, 6);
    const agotados = await doctor('GET', '/consultorio/inventario?ver=agotados');
    assert.deepEqual(agotados.body.map((p) => p.nombre).sort(), ['Naproxeno', 'Tempra']);
    const hay = await doctor('GET', '/consultorio/inventario?ver=hay&buscar=ANALGESICO');
    assert.deepEqual(hay.body.map((p) => p.nombre), ['Ibuprofeno', 'Paracetamol 750', 'Paracetamol genérico']);
    // Los de otra farmacia no aparecen.
    assert.equal((await otroDoctor('GET', '/consultorio/inventario')).body.length, 0);
    // Nada de cambios: las rutas del gerente le dicen que no.
    assert.equal((await doctor('GET', '/productos')).status, 403);
    assert.equal((await doctor('POST', '/productos', { nombre: 'X', precio: 1 })).status, 403);
    assert.equal((await doctor('PATCH', `/productos/${prod.ibu.id}`, { precio: 1 })).status, 403);
    assert.equal((await doctor('POST', `/productos/${prod.ibu.id}/entradas`, { cantidad: 5 })).status, 403);
    assert.equal((await gerente('GET', '/consultorio/inventario')).status, 403);
  });

  test('consulta con receta: folio por farmacia y versión 1', async () => {
    const mala = await doctor('POST', '/consultorio/consultas', {
      pacienteId: paciente.id,
      motivo: 'Fiebre',
      presionArterial: '120-80',
    });
    assert.equal(mala.status, 400);
    const alReves = await doctor('POST', '/consultorio/consultas', {
      pacienteId: paciente.id,
      motivo: 'Fiebre',
      presionArterial: '80/120',
      temperaturaC: 365,
    });
    assert.equal(alReves.status, 400);
    assert.match(alReves.body.message.join(' '), /temperatura debe estar entre 30 y 45/);
    assert.match(alReves.body.message.join(' '), /primera cifra va más alta/);

    const ajena = await doctor('POST', '/consultorio/consultas', {
      pacienteId: paciente.id,
      motivo: 'Fiebre y dolor de garganta',
      receta: { items: [{ productoId: '00000000-0000-4000-8000-000000000000', medicamento: 'Fantasma' }] },
    });
    assert.equal(ajena.status, 400);

    const r = await doctor('POST', '/consultorio/consultas', {
      pacienteId: paciente.id,
      motivo: 'Fiebre y dolor de garganta',
      pesoKg: 62.5,
      tallaCm: 165,
      temperaturaC: 38.4,
      presionArterial: '120/80',
      frecuenciaCardiaca: 88,
      saturacionOxigeno: 97,
      diagnostico: 'Faringoamigdalitis bacteriana',
      receta: {
        indicaciones: 'Abundantes líquidos',
        items: [
          { productoId: prod.amoxi.id, medicamento: 'Amoxicilina 500 mg', dosis: '1 cápsula', frecuencia: 'cada 8 horas', duracion: '7 días', via: 'Oral', cantidad: 2 },
          { productoId: prod.generico.id, medicamento: 'Paracetamol 500 mg', dosis: '1 tableta', frecuencia: 'cada 8 horas si hay fiebre', cantidad: 1 },
          { medicamento: 'Gárgaras de agua con sal', cantidad: 1 },
        ],
      },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    consulta = r.body;

    const d = await doctor('GET', `/consultorio/consultas/${consulta.id}`);
    assert.equal(d.status, 200);
    assert.equal(d.body.pesoKg, '62.50');
    assert.equal(d.body.esMia, true);
    assert.equal(d.body.doctor.cedula, '12345678');
    assert.equal(d.body.paciente.nombre, 'María López Ruiz');
    receta = d.body.receta;
    assert.equal(receta.folio, 1);
    assert.equal(receta.version, 1);
    assert.equal(receta.versiones.length, 1);
    assert.equal(receta.versiones[0].items.length, 3);
    assert.equal(receta.versiones[0].items[2].productoId, null);
    assert.equal(receta.productosActuales.length, 2);
  });

  test('editar la receta guarda otra versión sin borrar la anterior', async () => {
    const actual = receta.versiones[0];
    const igual = await doctor('PUT', `/consultorio/consultas/${consulta.id}/receta`, {
      indicaciones: actual.indicaciones,
      items: actual.items,
    });
    assert.equal(igual.status, 400);
    assert.match(igual.body.message, /no tiene cambios/);

    const items = actual.items.map((i) => (i.productoId === prod.amoxi.id ? { ...i, cantidad: 3 } : i));
    const r = await doctor('PUT', `/consultorio/consultas/${consulta.id}/receta`, { indicaciones: actual.indicaciones, items });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.receta.version, 2);
    assert.equal(r.body.receta.folio, 1);
    assert.deepEqual(r.body.receta.versiones.map((v) => v.version), [2, 1]);
    assert.equal(r.body.receta.versiones[1].items[0].cantidad, 2);
  });

  test('solo el doctor que dio la consulta la cambia', async () => {
    const ver = await doctor2('GET', `/consultorio/consultas/${consulta.id}`);
    assert.equal(ver.status, 200);
    assert.equal(ver.body.esMia, false);
    assert.equal((await doctor2('PATCH', `/consultorio/consultas/${consulta.id}`, { notas: 'x' })).status, 403);
    assert.equal(
      (await doctor2('PUT', `/consultorio/consultas/${consulta.id}/receta`, { items: [{ medicamento: 'Otro' }] })).status,
      403,
    );
    assert.equal((await otroDoctor('GET', `/consultorio/consultas/${consulta.id}`)).status, 404);

    const r = await doctor('PATCH', `/consultorio/consultas/${consulta.id}`, { notas: 'Revisión en 7 días', pesoKg: null });
    assert.equal(r.status, 200);
    assert.equal(r.body.notas, 'Revisión en 7 días');
    assert.equal(r.body.pesoKg, null);
  });

  test('registro diario y ficha del paciente', async () => {
    const dia = await doctor('GET', `/consultorio/consultas?dia=${hoy()}`);
    assert.equal(dia.status, 200);
    assert.equal(dia.body.length, 1);
    assert.equal(dia.body[0].recetaFolio, 1);
    assert.equal(dia.body[0].paciente.nombre, 'María López Ruiz');
    // El registro diario es de cada doctor.
    assert.equal((await doctor2('GET', '/consultorio/consultas')).body.length, 0);

    const ficha = await doctor2('GET', `/consultorio/pacientes/${paciente.id}`);
    assert.equal(ficha.status, 200);
    assert.equal(ficha.body.consultas.length, 1);
    assert.equal(ficha.body.consultas[0].recetaVersion, 2);
  });

  test('la segunda receta de la farmacia lleva folio 2', async () => {
    const r = await doctor2('POST', '/consultorio/consultas', {
      pacienteId: paciente.id,
      motivo: 'Dolor de cabeza',
      receta: { items: [{ productoId: prod.ibu.id, medicamento: 'Ibuprofeno 400 mg' }] },
    });
    assert.equal(r.status, 201);
    const d = await doctor2('GET', `/consultorio/consultas/${r.body.id}`);
    assert.equal(d.body.receta.folio, 2);
    assert.equal(d.body.receta.versiones[0].items[0].cantidad, 1);
  });

  test('la caja carga la receta por folio y la venta toma los datos del médico', async () => {
    assert.equal((await doctor('GET', '/caja/recetas/1')).status, 403);
    assert.equal((await cajero('GET', '/caja/recetas/999')).status, 404);
    assert.equal((await otroDoctor('GET', '/caja/recetas/1')).status, 403);

    const r = await cajero('GET', '/caja/recetas/1');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.version, 2);
    assert.equal(r.body.paciente, 'María López Ruiz');
    assert.equal(r.body.medicoCedula, '12345678');
    assert.equal(r.body.fecha, hoy());
    assert.deepEqual(r.body.surtida, []);
    assert.equal(r.body.items.length, 3);
    assert.equal(r.body.items[0].producto.id, prod.amoxi.id);
    assert.equal(r.body.items[0].cantidad, 3);
    assert.equal(r.body.items[2].producto, null);

    assert.equal((await cajero('POST', '/caja/turno', { fondoInicial: 100 })).status, 201);
    const venta = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: prod.amoxi.id, cantidad: 3 }, { productoId: prod.generico.id, cantidad: 1 }],
      formaPago: 'TARJETA',
      recetaId: r.body.id,
    });
    assert.equal(venta.status, 201, JSON.stringify(venta.body));
    assert.equal(venta.body.recetaFolio, 1);

    const otra = await cajero('GET', '/caja/recetas/1');
    assert.equal(otra.body.surtida.length, 1);
    assert.equal(otra.body.surtida[0].folio, venta.body.folio);

    const d = await doctor('GET', `/consultorio/consultas/${consulta.id}`);
    assert.equal(d.body.receta.surtida.length, 1);
  });

  test('una receta de otra farmacia no se puede usar en la venta', async () => {
    const r = await cajero('POST', '/caja/ventas', {
      items: [{ productoId: prod.generico.id, cantidad: 1 }],
      formaPago: 'TARJETA',
      recetaId: '00000000-0000-4000-8000-000000000000',
    });
    assert.equal(r.status, 400);
  });
});
