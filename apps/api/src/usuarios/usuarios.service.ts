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
}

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
    try {
      const [usuario] = await this.db
        .insert(usuarios)
        .values({
          ...datos,
          farmaciaId: alcance.farmaciaId,
          passwordHash: await bcrypt.hash(password, 10),
        })
        .returning(columnasPublicas);
      return usuario;
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Ese nombre de usuario ya existe');
      throw error;
    }
  }

  async actualizar(alcance: Alcance, id: string, dto: ActualizarUsuarioDto) {
    if (dto.rol) this.revisarRol(alcance, dto.rol);

    const [actual] = await this.db
      .select({ rol: usuarios.rol, cedula: usuarios.cedula })
      .from(usuarios)
      .where(this.dentroDelAlcance(alcance, id))
      .limit(1);
    if (!actual) throw new NotFoundException('No existe esa persona en el equipo que puedes editar');

    const rolFinal = dto.rol ?? actual.rol;
    const cedulaFinal = dto.cedula !== undefined ? dto.cedula : actual.cedula;
    if (rolFinal === 'DOCTOR' && !cedulaFinal) throw new BadRequestException(ERROR_CEDULA);

    try {
      const [usuario] = await this.db
        .update(usuarios)
        .set(dto)
        .where(this.dentroDelAlcance(alcance, id))
        .returning(columnasPublicas);
      return usuario;
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Ese nombre de usuario ya existe');
      throw error;
    }
  }

  async cambiarPassword(alcance: Alcance, id: string, password: string) {
    const [usuario] = await this.db
      .update(usuarios)
      .set({ passwordHash: await bcrypt.hash(password, 10) })
      .where(this.dentroDelAlcance(alcance, id))
      .returning({ id: usuarios.id });
    if (!usuario) throw new NotFoundException('No existe esa persona en el equipo que puedes editar');
    return { ok: true };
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
