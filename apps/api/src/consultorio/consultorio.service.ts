import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, ne, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { SessionUser } from '../auth/session.js';
import { anotar } from '../bitacora/bitacora.js';
import { farmaciaDe } from '../common/dinero.js';
import { DB, type Database } from '../db/db.module.js';
import {
  consultas,
  farmacias,
  pacientes,
  productos,
  recetaVersiones,
  recetas,
  usuarios,
  ventas,
  type ItemReceta,
} from '../db/schema.js';
import { versionLogo } from '../farmacias/farmacias.service.js';
import { patronBusqueda } from '../inventario/inventario.service.js';
import { hoy, ZONA_HORARIA } from '../suscripcion/fechas.js';
import type {
  ActualizarConsultaDto,
  ActualizarPacienteDto,
  CrearConsultaDto,
  CrearPacienteDto,
  RecetaDto,
} from './consultorio.schemas.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Piezas que sí se pueden vender: la existencia menos lo caducado (es función porque depende del día). */
const vendibles = () =>
  // "productos"."id" va escrito completo: dentro de la subconsulta, "id" solo sería el del lote.
  sql<number>`(${productos.existencia} - (select coalesce(sum(l.existencia), 0) from lotes l where l.producto_id = "productos"."id" and l.existencia > 0 and l.caduca < ${hoy()}::date))::int`;

/** Lo que el doctor ve de un medicamento del inventario. La existencia no cuenta lo caducado. */
const camposMedicamento = () => ({
  id: productos.id,
  nombre: productos.nombre,
  sustanciaActiva: productos.sustanciaActiva,
  concentracion: productos.concentracion,
  presentacion: productos.presentacion,
  precio: productos.precio,
  existencia: vendibles(),
  stockMinimo: productos.stockMinimo,
  categoria: productos.categoria,
  requiereReceta: productos.requiereReceta,
  esAntibiotico: productos.esAntibiotico,
});

/** Para buscar sin importar acentos ni mayúsculas: "lopez" encuentra a "López". */
const sinAcentos = (columna: AnyColumn) => sql`translate(lower(coalesce(${columna}, '')), 'áéíóúüñàèìòù', 'aeiouunaeiou')`;
const patronSinAcentos = (texto: string) =>
  patronBusqueda(
    texto
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''),
  );
const parecido = (columna: AnyColumn, patron: string) => sql`${sinAcentos(columna)} like ${patron}`;

/** Los números con decimales se guardan como texto en la base. */
const decimal = (v: number | null | undefined) => (v === undefined ? undefined : v === null ? null : String(v));

/** Huella de una receta para saber si una edición trae cambios (la base reordena las llaves del JSON). */
const firmaReceta = (indicaciones: string | null, items: ItemReceta[]) =>
  JSON.stringify([
    indicaciones ?? null,
    items.map((i) => [i.productoId, i.medicamento, i.dosis, i.frecuencia, i.duracion, i.via, i.cantidad, i.indicaciones]),
  ]);

@Injectable()
export class ConsultorioService {
  constructor(@Inject(DB) private readonly db: Database) {}

  // ---------- Pacientes ----------

  buscarPacientes(user: SessionUser, buscar?: string) {
    const condiciones: SQL[] = [eq(pacientes.farmaciaId, farmaciaDe(user))];
    if (buscar?.trim()) {
      const patron = patronSinAcentos(buscar.trim());
      condiciones.push(or(parecido(pacientes.nombre, patron), ilike(pacientes.telefono, patronBusqueda(buscar.trim())))!);
    }
    return this.db
      .select({
        id: pacientes.id,
        nombre: pacientes.nombre,
        sexo: pacientes.sexo,
        fechaNacimiento: pacientes.fechaNacimiento,
        telefono: pacientes.telefono,
        alergias: pacientes.alergias,
        ultimaConsulta: sql<string | null>`(select max(c.creado_en) from consultas c where c.paciente_id = "pacientes"."id")`,
      })
      .from(pacientes)
      .where(and(...condiciones))
      .orderBy(asc(pacientes.nombre))
      .limit(50);
  }

  async crearPaciente(user: SessionUser, dto: CrearPacienteDto) {
    const farmaciaId = farmaciaDe(user);
    return this.db.transaction(async (tx) => {
      const [paciente] = await tx
        .insert(pacientes)
        .values({ ...dto, farmaciaId })
        .returning();
      await anotar(tx, { id: user.id, farmaciaId }, { tipo: 'PACIENTE_NUEVO', descripcion: `Registró al paciente ${paciente.nombre}` });
      return paciente;
    });
  }

  private async pacienteDe(user: SessionUser, id: string, tx: Tx | Database = this.db) {
    const [paciente] = await tx
      .select()
      .from(pacientes)
      .where(and(eq(pacientes.id, id), eq(pacientes.farmaciaId, farmaciaDe(user))));
    if (!paciente) throw new NotFoundException('No existe ese paciente en tu farmacia');
    return paciente;
  }

  /** Ficha del paciente con todas sus consultas en esta farmacia (de cualquier doctor). */
  async detallePaciente(user: SessionUser, id: string) {
    const paciente = await this.pacienteDe(user, id);
    const historial = await this.db
      .select({
        id: consultas.id,
        creadoEn: consultas.creadoEn,
        motivo: consultas.motivo,
        diagnostico: consultas.diagnostico,
        doctor: usuarios.nombre,
        recetaFolio: recetas.folio,
        recetaVersion: recetas.version,
      })
      .from(consultas)
      .innerJoin(usuarios, eq(usuarios.id, consultas.doctorId))
      .leftJoin(recetas, eq(recetas.consultaId, consultas.id))
      .where(eq(consultas.pacienteId, paciente.id))
      .orderBy(desc(consultas.creadoEn));
    return { ...paciente, consultas: historial };
  }

  async actualizarPaciente(user: SessionUser, id: string, dto: ActualizarPacienteDto) {
    const antes = await this.pacienteDe(user, id);
    return this.db.transaction(async (tx) => {
      const [paciente] = await tx.update(pacientes).set(dto).where(eq(pacientes.id, id)).returning();
      await anotar(tx, { id: user.id, farmaciaId: paciente.farmaciaId }, {
        tipo: 'PACIENTE_EDITADO',
        descripcion: `Actualizó los datos del paciente ${antes.nombre}${antes.nombre !== paciente.nombre ? ` (ahora ${paciente.nombre})` : ''}`,
      });
      return paciente;
    });
  }

  // ---------- Consultas ----------

  /** Registro diario: las consultas que dio este doctor en un día (hora de México). */
  registroDiario(user: SessionUser, dia?: string) {
    const fecha = dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : hoy();
    return this.db
      .select({
        id: consultas.id,
        creadoEn: consultas.creadoEn,
        motivo: consultas.motivo,
        diagnostico: consultas.diagnostico,
        paciente: {
          id: pacientes.id,
          nombre: pacientes.nombre,
          sexo: pacientes.sexo,
          fechaNacimiento: pacientes.fechaNacimiento,
        },
        recetaFolio: recetas.folio,
        recetaVersion: recetas.version,
      })
      .from(consultas)
      .innerJoin(pacientes, eq(pacientes.id, consultas.pacienteId))
      .leftJoin(recetas, eq(recetas.consultaId, consultas.id))
      .where(
        and(
          eq(consultas.farmaciaId, farmaciaDe(user)),
          eq(consultas.doctorId, user.id),
          sql`(${consultas.creadoEn} at time zone ${ZONA_HORARIA})::date = ${fecha}::date`,
        ),
      )
      .orderBy(asc(consultas.creadoEn));
  }

  async crearConsulta(user: SessionUser, dto: CrearConsultaDto) {
    const farmaciaId = farmaciaDe(user);
    const { receta, pesoKg, temperaturaC, ...resto } = dto;
    return this.db.transaction(async (tx) => {
      const paciente = await this.pacienteDe(user, dto.pacienteId, tx);
      const [consulta] = await tx
        .insert(consultas)
        .values({
          ...resto,
          farmaciaId,
          doctorId: user.id,
          pesoKg: decimal(pesoKg),
          temperaturaC: decimal(temperaturaC),
        })
        .returning({ id: consultas.id });
      await anotar(tx, { id: user.id, farmaciaId }, {
        tipo: 'CONSULTA',
        descripcion: `Registró la consulta de ${paciente.nombre}`,
        consultaId: consulta.id,
      });
      if (receta) await this.guardarRecetaEn(tx, user, consulta.id, receta);
      return consulta;
    });
  }

  private async consultaDe(user: SessionUser, id: string, tx: Tx | Database = this.db) {
    const [consulta] = await tx
      .select()
      .from(consultas)
      .where(and(eq(consultas.id, id), eq(consultas.farmaciaId, farmaciaDe(user))));
    if (!consulta) throw new NotFoundException('No existe esa consulta en tu farmacia');
    return consulta;
  }

  private soloSuDoctor(user: SessionUser, consulta: { doctorId: string }) {
    if (consulta.doctorId !== user.id) {
      throw new ForbiddenException('Solo el doctor que dio la consulta puede cambiarla');
    }
  }

  /** Todo lo de una consulta: nota, paciente, doctor, farmacia y la receta con sus versiones. */
  async detalleConsulta(user: SessionUser, id: string) {
    const consulta = await this.consultaDe(user, id);
    const [paciente] = await this.db.select().from(pacientes).where(eq(pacientes.id, consulta.pacienteId));
    const [doctor] = await this.db
      .select({
        id: usuarios.id,
        nombre: usuarios.nombre,
        cedula: usuarios.cedula,
        institucionCedula: usuarios.institucionCedula,
        especialidad: usuarios.especialidad,
        domicilioConsultorio: usuarios.domicilioConsultorio,
        telefonoConsultorio: usuarios.telefonoConsultorio,
      })
      .from(usuarios)
      .where(eq(usuarios.id, consulta.doctorId));
    const [farmacia] = await this.db
      .select({
        id: farmacias.id,
        nombre: farmacias.nombre,
        direccion: farmacias.direccion,
        telefono: farmacias.telefono,
        logoActualizadoEn: farmacias.logoActualizadoEn,
      })
      .from(farmacias)
      .where(eq(farmacias.id, consulta.farmaciaId));

    const [receta] = await this.db.select().from(recetas).where(eq(recetas.consultaId, consulta.id));
    let recetaCompleta = null;
    if (receta) {
      const versiones = await this.db
        .select({
          version: recetaVersiones.version,
          indicaciones: recetaVersiones.indicaciones,
          items: recetaVersiones.items,
          creadoEn: recetaVersiones.creadoEn,
          creadoPor: usuarios.nombre,
        })
        .from(recetaVersiones)
        .innerJoin(usuarios, eq(usuarios.id, recetaVersiones.creadoPor))
        .where(eq(recetaVersiones.recetaId, receta.id))
        .orderBy(desc(recetaVersiones.version));

      // Existencia de hoy de los medicamentos de la versión vigente.
      const ids = [...new Set(versiones[0].items.map((i) => i.productoId).filter((x): x is string => !!x))];
      const actuales = ids.length
        ? await this.db
            .select({ ...camposMedicamento(), activo: productos.activo })
            .from(productos)
            .where(and(eq(productos.farmaciaId, consulta.farmaciaId), inArray(productos.id, ids)))
        : [];
      const surtida = await this.db
        .select({ folio: ventas.folio, creadoEn: ventas.creadoEn })
        .from(ventas)
        .where(and(eq(ventas.recetaId, receta.id), eq(ventas.estado, 'PAGADA')))
        .orderBy(asc(ventas.creadoEn));

      recetaCompleta = {
        id: receta.id,
        folio: receta.folio,
        version: receta.version,
        creadaEn: receta.creadaEn,
        actualizadaEn: receta.actualizadaEn,
        versiones,
        productosActuales: actuales,
        surtida,
      };
    }

    const { logoActualizadoEn, ...datosFarmacia } = farmacia;
    return {
      ...consulta,
      esMia: consulta.doctorId === user.id,
      paciente,
      doctor,
      farmacia: { ...datosFarmacia, logoVersion: versionLogo(logoActualizadoEn) },
      receta: recetaCompleta,
    };
  }

  async actualizarConsulta(user: SessionUser, id: string, dto: ActualizarConsultaDto) {
    const consulta = await this.consultaDe(user, id);
    this.soloSuDoctor(user, consulta);
    const { pesoKg, temperaturaC, ...resto } = dto;
    await this.db.transaction(async (tx) => {
      await tx
        .update(consultas)
        .set({ ...resto, pesoKg: decimal(pesoKg), temperaturaC: decimal(temperaturaC) })
        .where(eq(consultas.id, id));
      const [paciente] = await tx.select({ nombre: pacientes.nombre }).from(pacientes).where(eq(pacientes.id, consulta.pacienteId));
      await anotar(tx, { id: user.id, farmaciaId: consulta.farmaciaId }, {
        tipo: 'CONSULTA_EDITADA',
        descripcion: `Cambió la nota de la consulta de ${paciente.nombre}`,
        consultaId: consulta.id,
      });
    });
    return this.detalleConsulta(user, id);
  }

  /** Crea la receta de la consulta o, si ya existe, guarda una versión nueva (las anteriores no se borran). */
  async guardarReceta(user: SessionUser, consultaId: string, dto: RecetaDto) {
    await this.db.transaction(async (tx) => {
      const consulta = await this.consultaDe(user, consultaId, tx);
      this.soloSuDoctor(user, consulta);
      await this.guardarRecetaEn(tx, user, consultaId, dto);
    });
    return this.detalleConsulta(user, consultaId);
  }

  private async guardarRecetaEn(tx: Tx, user: SessionUser, consultaId: string, dto: RecetaDto) {
    const farmaciaId = farmaciaDe(user);
    const items: ItemReceta[] = dto.items;

    // Los medicamentos del inventario deben ser de esta farmacia.
    const ids = [...new Set(items.map((i) => i.productoId).filter((x): x is string => !!x))];
    if (ids.length) {
      const encontrados = await tx
        .select({ id: productos.id })
        .from(productos)
        .where(and(eq(productos.farmaciaId, farmaciaId), inArray(productos.id, ids)));
      if (encontrados.length !== ids.length) {
        throw new BadRequestException('Uno de los medicamentos no existe en el inventario de tu farmacia');
      }
    }

    const [existente] = await tx
      .select()
      .from(recetas)
      .where(eq(recetas.consultaId, consultaId))
      .for('update');

    if (!existente) {
      const [{ folio }] = await tx
        .update(farmacias)
        .set({ ultimoFolioReceta: sql`${farmacias.ultimoFolioReceta} + 1` })
        .where(eq(farmacias.id, farmaciaId))
        .returning({ folio: farmacias.ultimoFolioReceta });
      const [receta] = await tx
        .insert(recetas)
        .values({ farmaciaId, consultaId, folio, version: 1 })
        .returning({ id: recetas.id });
      await tx
        .insert(recetaVersiones)
        .values({ recetaId: receta.id, version: 1, indicaciones: dto.indicaciones, items, creadoPor: user.id });
      await anotar(tx, { id: user.id, farmaciaId }, {
        tipo: 'RECETA',
        descripcion: `Hizo la receta folio ${folio} para ${await this.nombrePaciente(tx, consultaId)}`,
        consultaId,
      });
      return;
    }

    const [anterior] = await tx
      .select()
      .from(recetaVersiones)
      .where(and(eq(recetaVersiones.recetaId, existente.id), eq(recetaVersiones.version, existente.version)));
    if (anterior && firmaReceta(anterior.indicaciones, anterior.items) === firmaReceta(dto.indicaciones, items)) {
      throw new BadRequestException('La receta no tiene cambios');
    }
    const version = existente.version + 1;
    await tx
      .insert(recetaVersiones)
      .values({ recetaId: existente.id, version, indicaciones: dto.indicaciones, items, creadoPor: user.id });
    await tx.update(recetas).set({ version, actualizadaEn: sql`now()` }).where(eq(recetas.id, existente.id));
    await anotar(tx, { id: user.id, farmaciaId }, {
      tipo: 'RECETA',
      descripcion: `Cambió la receta folio ${existente.folio} de ${await this.nombrePaciente(tx, consultaId)} (versión ${version})`,
      consultaId,
    });
  }

  private async nombrePaciente(tx: Tx | Database, consultaId: string) {
    const [fila] = await tx
      .select({ nombre: pacientes.nombre })
      .from(consultas)
      .innerJoin(pacientes, eq(pacientes.id, consultas.pacienteId))
      .where(eq(consultas.id, consultaId));
    return fila?.nombre ?? 'un paciente';
  }

  // ---------- Inventario (solo para ver) ----------

  /** El doctor consulta lo que hay en la farmacia; no puede cambiar nada. Solo productos activos. */
  inventario(user: SessionUser, buscar?: string, ver?: string) {
    const condiciones: SQL[] = [eq(productos.farmaciaId, farmaciaDe(user)), eq(productos.activo, true)];
    if (ver === 'hay') condiciones.push(sql`${vendibles()} > 0`);
    if (ver === 'agotados') condiciones.push(sql`${vendibles()} <= 0`);
    const texto = buscar?.trim();
    if (texto) {
      const patron = patronSinAcentos(texto);
      condiciones.push(
        or(
          parecido(productos.nombre, patron),
          parecido(productos.sustanciaActiva, patron),
          parecido(productos.categoria, patron),
          eq(productos.codigoBarras, texto.replace(/\s+/g, '')),
        )!,
      );
    }
    return this.db
      .select({ ...camposMedicamento(), codigoBarras: productos.codigoBarras })
      .from(productos)
      .where(and(...condiciones))
      .orderBy(asc(productos.nombre), asc(productos.concentracion));
  }

  // ---------- Medicamentos (para recetar) ----------

  /** Busca en el inventario; primero lo que sí hay. */
  buscarMedicamentos(user: SessionUser, buscar?: string) {
    const texto = buscar?.trim();
    if (!texto) return [];
    const patron = patronSinAcentos(texto);
    return this.db
      .select(camposMedicamento())
      .from(productos)
      .where(
        and(
          eq(productos.farmaciaId, farmaciaDe(user)),
          eq(productos.activo, true),
          or(
            parecido(productos.nombre, patron),
            parecido(productos.sustanciaActiva, patron),
            parecido(productos.categoria, patron),
            eq(productos.codigoBarras, texto.replace(/\s+/g, '')),
          ),
        ),
      )
      .orderBy(sql`${vendibles()} > 0 desc`, asc(productos.nombre))
      .limit(15);
  }

  /**
   * Para cuando un medicamento no alcanza o el paciente busca algo más barato. Solo trae lo que sí hay:
   * - similares: misma sustancia activa (primero la misma concentración), los más baratos primero.
   * - alternativas: misma categoría pero otra sustancia; el doctor decide si le sirven.
   */
  async similares(user: SessionUser, productoId: string) {
    const farmaciaId = farmaciaDe(user);
    const [base] = await this.db
      .select()
      .from(productos)
      .where(and(eq(productos.id, productoId), eq(productos.farmaciaId, farmaciaId)));
    if (!base) throw new NotFoundException('No existe ese medicamento en tu farmacia');

    const disponibles = [
      eq(productos.farmaciaId, farmaciaId),
      eq(productos.activo, true),
      ne(productos.id, base.id),
      sql`${vendibles()} > 0`,
    ];
    const sustancia = base.sustanciaActiva?.trim().toLowerCase() ?? '';
    const concentracion = base.concentracion?.trim().toLowerCase() ?? '';
    const categoria = base.categoria?.trim().toLowerCase() ?? '';
    const mismaSustancia = sql`lower(trim(coalesce(${productos.sustanciaActiva}, ''))) = ${sustancia}`;

    const similares = sustancia
      ? await this.db
          .select({
            ...camposMedicamento(),
            mismaConcentracion: sql<boolean>`lower(trim(coalesce(${productos.concentracion}, ''))) = ${concentracion}`,
          })
          .from(productos)
          .where(and(...disponibles, mismaSustancia))
          .orderBy(sql`lower(trim(coalesce(${productos.concentracion}, ''))) = ${concentracion} desc`, asc(productos.precio))
          .limit(8)
      : [];

    const alternativas = categoria
      ? await this.db
          .select(camposMedicamento())
          .from(productos)
          .where(
            and(
              ...disponibles,
              sql`lower(trim(coalesce(${productos.categoria}, ''))) = ${categoria}`,
              sustancia ? sql`not (${mismaSustancia})` : undefined,
            ),
          )
          .orderBy(asc(productos.precio))
          .limit(6)
      : [];

    return { similares, alternativas };
  }
}
