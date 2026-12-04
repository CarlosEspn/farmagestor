// Pruebas del servidor contra la base local. Antes corre `npm run db` en otra terminal.
// Uso: npm test -w api
import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';
import { hoy, sumarMeses } from '../dist/suscripcion/fechas.js';

let app;
let base;
const sufijo = Date.now().toString(36);

/** Pequeño cliente que guarda la cookie de sesión, como lo haría el navegador. */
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

/** Inicia sesión y regresa solo la cookie, para pedir archivos como el logo. */
async function loginCookie(usuario) {
  const res = await fetch(base + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usuario, password: 'Clave2026!' }),
  });
  return res.headers.get('set-cookie').split(';')[0];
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

describe('sesión y roles', () => {
  const admin = cliente();
  const gerente = cliente();
  const cajero = cliente();
  let farmaciaId;
  let cajeroId;

  test('sin sesión no se puede entrar', async () => {
    const r = await cliente()('GET', '/auth/me');
    assert.equal(r.status, 401);
  });

  test('contraseña incorrecta', async () => {
    const r = await cliente()('POST', '/auth/login', { usuario: 'admin', password: 'mala-clave' });
    assert.equal(r.status, 401);
  });

  test('el admin inicia sesión', async () => {
    const r = await admin('POST', '/auth/login', {
      usuario: 'admin',
      password: process.env.SEED_ADMIN_PASSWORD,
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.rol, 'ADMIN');
  });

  test('el admin crea una farmacia con su gerente', async () => {
    const r = await admin('POST', '/farmacias', {
      nombre: `Farmacia ${sufijo}`,
      gerente: { nombre: 'Gerente Prueba', usuario: `ger-${sufijo}`, password: 'Clave2026!' },
      suscripcion: { meses: 12, monto: 1200 },
    });
    assert.equal(r.status, 201);
    farmaciaId = r.body.id;
  });

  test('el gerente entra y crea un cajero', async () => {
    const login = await gerente('POST', '/auth/login', {
      usuario: `GER-${sufijo}`, // mayúsculas también funcionan
      password: 'Clave2026!',
    });
    assert.equal(login.status, 200);
    assert.equal(login.body.farmacia.id, farmaciaId);

    const r = await gerente('POST', '/usuarios', {
      nombre: 'Cajero Prueba',
      usuario: `caj-${sufijo}`,
      password: 'Clave2026!',
      rol: 'CAJERO',
    });
    assert.equal(r.status, 201);
    cajeroId = r.body.id;
    assert.equal(r.body.passwordHash, undefined);
  });

  test('un doctor necesita cédula', async () => {
    const r = await gerente('POST', '/usuarios', {
      nombre: 'Doctor Prueba',
      usuario: `doc-${sufijo}`,
      password: 'Clave2026!',
      rol: 'DOCTOR',
    });
    assert.equal(r.status, 400);
  });

  test('el gerente no puede crear otro gerente', async () => {
    const r = await gerente('POST', '/usuarios', {
      nombre: 'Otro Gerente',
      usuario: `ger2-${sufijo}`,
      password: 'Clave2026!',
      rol: 'GERENTE',
    });
    assert.equal(r.status, 403);
  });

  test('el gerente no ve las farmacias del admin', async () => {
    const r = await gerente('GET', '/farmacias');
    assert.equal(r.status, 403);
  });

  test('el cajero no administra usuarios', async () => {
    await cajero('POST', '/auth/login', { usuario: `caj-${sufijo}`, password: 'Clave2026!' });
    const r = await cajero('GET', '/usuarios');
    assert.equal(r.status, 403);
  });

  test('un gerente de otra farmacia no ve ni edita este equipo', async () => {
    const otro = cliente();
    await admin('POST', '/farmacias', {
      nombre: `Otra ${sufijo}`,
      gerente: { nombre: 'Otro Gerente', usuario: `otro-${sufijo}`, password: 'Clave2026!' },
      suscripcion: { meses: null },
    });
    await otro('POST', '/auth/login', { usuario: `otro-${sufijo}`, password: 'Clave2026!' });
    const lista = await otro('GET', '/usuarios');
    assert.ok(lista.body.every((u) => u.id !== cajeroId));
    const r = await otro('PATCH', `/usuarios/${cajeroId}`, { activo: false });
    assert.equal(r.status, 404);
  });

  test('el gerente no puede volver gerente a su cajero', async () => {
    const r = await gerente('PATCH', `/usuarios/${cajeroId}`, { rol: 'GERENTE' });
    assert.equal(r.status, 403);
  });

  test('el gerente cambia el usuario de su cajero', async () => {
    const r = await gerente('PATCH', `/usuarios/${cajeroId}`, { usuario: `caja-${sufijo}` });
    assert.equal(r.status, 200);
    assert.equal(r.body.usuario, `caja-${sufijo}`);
    await gerente('PATCH', `/usuarios/${cajeroId}`, { usuario: `caj-${sufijo}` });
  });

  test('el admin ve y administra todo el equipo de la farmacia', async () => {
    const lista = await admin('GET', `/farmacias/${farmaciaId}/usuarios`);
    assert.equal(lista.status, 200);
    const gerenteFila = lista.body.find((u) => u.rol === 'GERENTE');
    assert.ok(gerenteFila);

    // Edita usuario y nombre del gerente
    const r = await admin('PATCH', `/farmacias/${farmaciaId}/usuarios/${gerenteFila.id}`, {
      nombre: 'Gerente Editado',
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.nombre, 'Gerente Editado');

    // Crea un doctor directo
    const doc = await admin('POST', `/farmacias/${farmaciaId}/usuarios`, {
      nombre: 'Doctor Admin',
      usuario: `docadm-${sufijo}`,
      password: 'Clave2026!',
      rol: 'DOCTOR',
      cedula: '1234567',
    });
    assert.equal(doc.status, 201);

    // Quitarle la cédula a un doctor no se permite
    const sinCedula = await admin('PATCH', `/farmacias/${farmaciaId}/usuarios/${doc.body.id}`, { cedula: '' });
    assert.equal(sinCedula.status, 400);

    // Cambia la contraseña del cajero
    const pw = await admin('POST', `/farmacias/${farmaciaId}/usuarios/${cajeroId}/password`, {
      password: 'NuevaClave2026',
    });
    assert.equal(pw.status, 201);
    await admin('POST', `/farmacias/${farmaciaId}/usuarios/${cajeroId}/password`, { password: 'Clave2026!' });
  });

  test('usuario repetido al editar', async () => {
    const r = await admin('PATCH', `/farmacias/${farmaciaId}/usuarios/${cajeroId}`, { usuario: 'admin' });
    assert.equal(r.status, 409);
  });

  test('el admin edita los datos de la farmacia', async () => {
    const r = await admin('PATCH', `/farmacias/${farmaciaId}`, { telefono: '312 000 0000', direccion: 'Centro' });
    assert.equal(r.status, 200);
    assert.equal(r.body.telefono, '312 000 0000');
    const d = await admin('GET', `/farmacias/${farmaciaId}`);
    assert.equal(d.body.direccion, 'Centro');
  });

  test('logo: el admin lo sube y solo lo ve su farmacia', async () => {
    // PNG de 1x1
    const png =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const falso = 'data:image/png;base64,' + Buffer.from('<svg></svg>').toString('base64');
    assert.equal((await admin('PUT', `/farmacias/${farmaciaId}/logo`, { imagen: falso })).status, 400);

    const r = await admin('PUT', `/farmacias/${farmaciaId}/logo`, { imagen: png });
    assert.equal(r.status, 200);
    assert.ok(r.body.logoVersion);

    const me = await gerente('GET', '/auth/me');
    assert.equal(me.body.farmacia.logoVersion, r.body.logoVersion);

    const otro = cliente();
    await otro('POST', '/auth/login', { usuario: `otro-${sufijo}`, password: 'Clave2026!' });
    const ajena = await fetch(`${base}/farmacias/${farmaciaId}/logo`, {
      headers: { cookie: (await loginCookie(`otro-${sufijo}`)) },
    });
    assert.equal(ajena.status, 403);
    const propia = await fetch(`${base}/farmacias/${farmaciaId}/logo`, {
      headers: { cookie: await loginCookie(`ger-${sufijo}`) },
    });
    assert.equal(propia.status, 200);
    assert.equal(propia.headers.get('content-type'), 'image/png');

    assert.equal((await admin('DELETE', `/farmacias/${farmaciaId}/logo`)).status, 200);
  });

  test('la farmacia nueva queda vigente un año', async () => {
    const r = await admin('GET', `/farmacias/${farmaciaId}`);
    assert.equal(r.body.suscripcion.estado, 'VIGENTE');
    assert.equal(r.body.suscripcion.venceEl, sumarMeses(hoy(), 12));
    const pagos = await admin('GET', `/farmacias/${farmaciaId}/pagos`);
    assert.equal(pagos.body.length, 1);
    assert.equal(pagos.body[0].monto, '1200.00');
  });

  test('pagar antes de que venza suma a lo que le quedaba', async () => {
    const r = await admin('POST', `/farmacias/${farmaciaId}/pagos`, { meses: 1 });
    assert.equal(r.status, 201);
    assert.equal(r.body.venceEl, sumarMeses(sumarMeses(hoy(), 12), 1));
  });

  test('cancelar el último pago (devolución) regresa la fecha y el registro se queda', async () => {
    const ultimo = (await admin('GET', `/farmacias/${farmaciaId}/pagos`)).body[0];
    assert.equal(ultimo.meses, 1);
    const ruta = `/farmacias/${farmaciaId}/pagos/${ultimo.id}/cancelar`;

    assert.equal((await admin('POST', ruta, { motivo: '' })).status, 400);
    assert.equal((await gerente('POST', ruta, { motivo: 'Devolución' })).status, 403);

    const r = await admin('POST', ruta, { motivo: 'Devolución al cliente' });
    assert.equal(r.status, 201);
    assert.equal(r.body.venceEl, sumarMeses(hoy(), 12));
    assert.equal((await admin('POST', ruta, { motivo: 'Otra vez' })).status, 409);

    const despues = (await admin('GET', `/farmacias/${farmaciaId}/pagos`)).body;
    assert.equal(despues.length, 2);
    assert.ok(despues[0].canceladoEn);
    assert.equal(despues[0].motivoCancelacion, 'Devolución al cliente');
    assert.equal(despues[0].canceladoPor, 'Administrador');
  });

  test('solo se aceptan 1, 3, 6 o 12 meses', async () => {
    const r = await admin('POST', `/farmacias/${farmaciaId}/pagos`, { meses: 2 });
    assert.equal(r.status, 400);
  });

  test('el gerente no puede registrar pagos', async () => {
    const r = await gerente('POST', `/farmacias/${farmaciaId}/pagos`, { meses: 12 });
    assert.equal(r.status, 403);
  });

  test('al vencer, la farmacia se bloquea sola', async () => {
    const ajuste = await admin('PUT', `/farmacias/${farmaciaId}/vencimiento`, { venceEl: hoy(), nota: 'prueba' });
    assert.equal(ajuste.status, 200);
    assert.equal(ajuste.body.estado, 'VENCIDA');

    const me = await gerente('GET', '/auth/me');
    assert.equal(me.status, 401);
    assert.match(me.body.message, /venció/);

    const login = await cliente()('POST', '/auth/login', { usuario: `ger-${sufijo}`, password: 'Clave2026!' });
    assert.equal(login.status, 401);
    assert.match(login.body.message, /renueve/);

    // El admin sigue entrando
    assert.equal((await admin('GET', '/farmacias')).status, 200);
  });

  test('al renovar ya vencida, cuenta desde hoy y vuelven a entrar', async () => {
    const r = await admin('POST', `/farmacias/${farmaciaId}/pagos`, { meses: 1, monto: 100, nota: 'Renovación' });
    assert.equal(r.body.venceEl, sumarMeses(hoy(), 1));
    const login = await gerente('POST', '/auth/login', { usuario: `ger-${sufijo}`, password: 'Clave2026!' });
    assert.equal(login.status, 200);
    assert.equal(login.body.farmacia.suscripcion.estado, 'VIGENTE');

    const pagos = await admin('GET', `/farmacias/${farmaciaId}/pagos`);
    assert.deepEqual(pagos.body.map((p) => p.tipo), ['PAGO', 'AJUSTE', 'PAGO', 'PAGO']);
  });

  test('no se cancela un cambio a mano ni un pago que no es el último', async () => {
    const lista = (await admin('GET', `/farmacias/${farmaciaId}/pagos`)).body;
    const ajuste = lista.find((p) => p.tipo === 'AJUSTE');
    assert.equal((await admin('POST', `/farmacias/${farmaciaId}/pagos/${ajuste.id}/cancelar`, { motivo: 'Error' })).status, 400);
    const inicial = lista.at(-1);
    assert.equal((await admin('POST', `/farmacias/${farmaciaId}/pagos/${inicial.id}/cancelar`, { motivo: 'Error' })).status, 409);
  });

  test('cancelar el pago inicial deja la farmacia bloqueada', async () => {
    const f = await admin('POST', '/farmacias', {
      nombre: `Nueva ${sufijo}`,
      gerente: { nombre: 'Gerente Nueva', usuario: `nueva-${sufijo}`, password: 'Clave2026!' },
      suscripcion: { meses: 1 },
    });
    const [inicial] = (await admin('GET', `/farmacias/${f.body.id}/pagos`)).body;
    const r = await admin('POST', `/farmacias/${f.body.id}/pagos/${inicial.id}/cancelar`, { motivo: 'Se arrepintió' });
    assert.equal(r.body.estado, 'VENCIDA');
    const login = await cliente()('POST', '/auth/login', { usuario: `nueva-${sufijo}`, password: 'Clave2026!' });
    assert.equal(login.status, 401);
  });

  test('un pago ilimitado nunca se vence y queda en el historial', async () => {
    const r = await admin('POST', `/farmacias/${farmaciaId}/pagos`, { meses: null, monto: 15000, nota: 'De por vida' });
    assert.equal(r.status, 201);
    assert.equal(r.body.estado, 'SIN_VENCIMIENTO');
    assert.equal(r.body.venceEl, null);
    const [ultimo] = (await admin('GET', `/farmacias/${farmaciaId}/pagos`)).body;
    assert.equal(ultimo.meses, null);
    assert.equal(ultimo.monto, '15000.00');
    assert.equal((await gerente('GET', '/auth/me')).status, 200);
  });

  test('sin vencimiento no se bloquea nunca', async () => {
    const r = await admin('PUT', `/farmacias/${farmaciaId}/vencimiento`, { venceEl: null });
    assert.equal(r.body.estado, 'SIN_VENCIMIENTO');
    assert.equal((await gerente('GET', '/auth/me')).status, 200);
  });

  test('desactivar al cajero le quita el acceso al instante', async () => {
    const r = await gerente('PATCH', `/usuarios/${cajeroId}`, { activo: false });
    assert.equal(r.status, 200);
    const me = await cajero('GET', '/auth/me');
    assert.equal(me.status, 401);
  });

  test('suspender la farmacia bloquea a su gerente', async () => {
    const r = await admin('PATCH', `/farmacias/${farmaciaId}`, { activa: false });
    assert.equal(r.status, 200);
    const me = await gerente('GET', '/auth/me');
    assert.equal(me.status, 401);
    await admin('PATCH', `/farmacias/${farmaciaId}`, { activa: true });
  });
});

describe('fechas de suscripción', () => {
  test('sumar meses respeta el fin de mes', () => {
    assert.equal(sumarMeses('2027-01-31', 1), '2027-02-28');
    assert.equal(sumarMeses('2028-01-31', 1), '2028-02-29');
    assert.equal(sumarMeses('2026-12-03', 1), '2027-01-03');
    assert.equal(sumarMeses('2026-12-03', 12), '2027-12-03');
  });
});
