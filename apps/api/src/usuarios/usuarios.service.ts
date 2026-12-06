import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { anotar } from '../bitacora/bitacora.js';
import { DB, isUniqueViolation, type Database } from '../db/db.module.js';
import { usuarios, type RolFarmacia } from '../db/schema.js';
import type { ActualizarUsuarioDto, CrearUsuarioDto } from './usuarios.schemas.js';

/**
 * Qué parte del equipo puede tocar quien hace la petición:
 * el admin, a todos los de cualquier farmacia; el gerente, solo a cajeros y doctores de la suya.
 */
export interface Alcance {
  farmaciaId: string;
  roles: readonly RolFarmacia[];
  /** Quién hace el cambio (gerente o admin), para el historial. */
  autor?: string | null;
}

const NOMBRE_ROL: Record<string, string> = { GERENTE: 'gerente', CAJERO: 'cajero', DOCTOR: 'doctor', ADMIN: 'administrador' };

/** Columnas que se pueden mostrar; la contraseña cifrada nunca sale del servidor. */
const columnasPublicas = {
  id: usuarios.id,
  nombre: usuarios.nombre,
  usuario: usuarios.usuario,
  rol: usuarios.rol,
  activo: usuarios.activo,
  cedula: usuarios.cedula,
  institucionCedula: usuarios.institucionCedula,
  especialidad: usuarios.especialidad,
  domicilioConsultorio: usuarios.domicilioConsultorio,
  telefonoConsultorio: usuarios.telefonoConsultorio,
  creadoEn: usuarios.creadoEn,
};

const ERROR_CEDULA = 'La cédula profesional es obligatoria para un doctor';

@Injectable()
export class UsuariosService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Todo el equipo de la farmacia, para verlo; solo se edita lo que entra en el alcance. */
  listar(alcance: Alcance) {
    return this.db
      .select(columnasPublicas)
      .from(usuarios)
      .where(eq(usuarios.farmaciaId, alcance.farmaciaId))
      .orderBy(asc(usuarios.nombre));
  }

  async crear(alcance: Alcance, dto: CrearUsuarioDto) {
    this.revisarRol(alcance, dto.rol);
    const { password, ...datos } = dto;
    if (datos.rol !== 'DOCTOR') {
      // Los datos de receta solo se guardan para doctores.
      Object.assign(datos, {
        cedula: null,
        institucionCedula: null,
        especialidad: null,
        domicilioConsultorio: null,
        telefonoConsultorio: null,
      });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    try {
      return await this.db.transaction(async (tx) => {
        const [usuario] = await tx
          .insert(usuarios)
          .values({ ...datos, farmaciaId: alcance.farmaciaId, passwordHash })
          .returning(columnasPublicas);
        await anotar(tx, { id: alcance.autor ?? null, farmaciaId: alcance.farmaciaId }, {
          tipo: 'USUARIO_NUEVO',
          descripcion: `Creó la cuenta de ${usuario.nombre} (${NOMBRE_ROL[usuario.rol]}, usuario ${usuario.usuario})`,
        });
        return usuario;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Ese nombre de usuario ya existe');
      throw error;
    }
  }

  async actualizar(alcance: Alcance, id: string, dto: ActualizarUsuarioDto) {
    if (dto.rol) this.revisarRol(alcance, dto.rol);

    const [actual] = await this.db
      .select({ rol: usuarios.rol, cedula: usuarios.cedula, nombre: usuarios.nombre, usuario: usuarios.usuario, activo: usuarios.activo })
      .from(usuarios)
      .where(this.dentroDelAlcance(alcance, id))
      .limit(1);
    if (!actual) throw new NotFoundException('No existe esa persona en el equipo que puedes editar');

    const rolFinal = dto.rol ?? actual.rol;
    const cedulaFinal = dto.cedula !== undefined ? dto.cedula : actual.cedula;
    if (rolFinal === 'DOCTOR' && !cedulaFinal) throw new BadRequestException(ERROR_CEDULA);

    try {
      return await this.db.transaction(async (tx) => {
        const [usuario] = await tx
          .update(usuarios)
          .set(dto)
          .where(this.dentroDelAlcance(alcance, id))
          .returning(columnasPublicas);
        const quien = { id: alcance.autor ?? null, farmaciaId: alcance.farmaciaId };
        if (actual.activo !== usuario.activo) {
          await anotar(tx, quien, {
            tipo: 'USUARIO_EDITADO',
            descripcion: `${usuario.activo ? 'Volvió a activar' : 'Desactivó'} la cuenta de ${usuario.nombre}`,
          });
        }
        const cambios = [
          actual.nombre !== usuario.nombre && `nombre de "${actual.nombre}" a "${usuario.nombre}"`,
          actual.usuario !== usuario.usuario && `usuario de "${actual.usuario}" a "${usuario.usuario}"`,
          actual.rol !== usuario.rol && `rol de ${NOMBRE_ROL[actual.rol]} a ${NOMBRE_ROL[usuario.rol]}`,
          (actual.cedula ?? '') !== (usuario.cedula ?? '') && 'cédula',
        ].filter(Boolean);
        if (cambios.length > 0) {
          await anotar(tx, quien, {
            tipo: 'USUARIO_EDITADO',
            descripcion: `Cambió la cuenta de ${actual.nombre}: ${cambios.join('; ')}`,
          });
        }
        return usuario;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Ese nombre de usuario ya existe');
      throw error;
    }
  }

  async cambiarPassword(alcance: Alcance, id: string, password: string) {
    const passwordHash = await bcrypt.hash(password, 10);
    return this.db.transaction(async (tx) => {
      const [usuario] = await tx
        .update(usuarios)
        .set({ passwordHash })
        .where(this.dentroDelAlcance(alcance, id))
        .returning({ id: usuarios.id, nombre: usuarios.nombre });
      if (!usuario) throw new NotFoundException('No existe esa persona en el equipo que puedes editar');
      await anotar(tx, { id: alcance.autor ?? null, farmaciaId: alcance.farmaciaId }, {
        tipo: 'USUARIO_EDITADO',
        descripcion: `Le puso una contraseña nueva a ${usuario.nombre}`,
      });
      return { ok: true };
    });
  }

  private revisarRol(alcance: Alcance, rol: RolFarmacia) {
    if (!alcance.roles.includes(rol)) {
      throw new ForbiddenException('No puedes asignar ese rol');
    }
  }

  private dentroDelAlcance(alcance: Alcance, id: string) {
    return and(
      eq(usuarios.id, id),
      eq(usuarios.farmaciaId, alcance.farmaciaId),
      inArray(usuarios.rol, [...alcance.roles]),
    );
  }
}
