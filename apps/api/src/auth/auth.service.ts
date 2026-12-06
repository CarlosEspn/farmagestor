import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { anotar } from '../bitacora/bitacora.js';
import { DB, type Database } from '../db/db.module.js';
import { farmacias, usuarios } from '../db/schema.js';
import { versionLogo } from '../farmacias/farmacias.service.js';
import { estaVencida, estadoSuscripcion, mensajeVencida, type Suscripcion } from '../suscripcion/fechas.js';
import type { SessionUser } from './session.js';

export interface Perfil extends SessionUser {
  farmacia: { id: string; nombre: string; logoVersion: string | null; suscripcion: Suscripcion } | null;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(JwtService) private readonly jwt: JwtService,
  ) {}

  async login(usuario: string, password: string): Promise<{ token: string; perfil: Perfil }> {
    const [row] = await this.db
      .select({
        id: usuarios.id,
        nombre: usuarios.nombre,
        usuario: usuarios.usuario,
        rol: usuarios.rol,
        activo: usuarios.activo,
        passwordHash: usuarios.passwordHash,
        farmaciaId: usuarios.farmaciaId,
        farmaciaNombre: farmacias.nombre,
        farmaciaActiva: farmacias.activa,
        farmaciaLogo: farmacias.logoActualizadoEn,
        farmaciaVence: farmacias.venceEl,
      })
      .from(usuarios)
      .leftJoin(farmacias, eq(farmacias.id, usuarios.farmaciaId))
      .where(eq(usuarios.usuario, usuario))
      .limit(1);

    // Mismo mensaje si no existe el usuario o si la contraseña está mal.
    const ok = row ? await bcrypt.compare(password, row.passwordHash) : false;
    if (!row || !ok) throw new UnauthorizedException('Usuario o contraseña incorrectos');
    if (!row.activo) throw new UnauthorizedException('Tu cuenta está desactivada');
    if (row.rol !== 'ADMIN' && row.farmaciaActiva === false) {
      throw new UnauthorizedException('Tu farmacia está suspendida. Contacta al administrador');
    }
    if (row.rol !== 'ADMIN' && row.farmaciaVence && estaVencida(row.farmaciaVence)) {
      throw new UnauthorizedException(mensajeVencida(row.farmaciaVence));
    }

    const token = await this.jwt.signAsync({ sub: row.id, rol: row.rol });
    if (row.farmaciaId) {
      await anotar(this.db, { id: row.id, farmaciaId: row.farmaciaId }, { tipo: 'SESION', descripcion: 'Entró a la app' });
    }
    return {
      token,
      perfil: {
        id: row.id,
        nombre: row.nombre,
        usuario: row.usuario,
        rol: row.rol,
        farmaciaId: row.farmaciaId,
        farmacia:
          row.farmaciaId && row.farmaciaNombre
            ? {
                id: row.farmaciaId,
                nombre: row.farmaciaNombre,
                logoVersion: versionLogo(row.farmaciaLogo),
                suscripcion: estadoSuscripcion(row.farmaciaVence),
              }
            : null,
      },
    };
  }

  async perfil(user: SessionUser): Promise<Perfil> {
    let farmacia: Perfil['farmacia'] = null;
    if (user.farmaciaId) {
      const [f] = await this.db
        .select({
          id: farmacias.id,
          nombre: farmacias.nombre,
          logo: farmacias.logoActualizadoEn,
          venceEl: farmacias.venceEl,
        })
        .from(farmacias)
        .where(eq(farmacias.id, user.farmaciaId))
        .limit(1);
      farmacia = f
        ? { id: f.id, nombre: f.nombre, logoVersion: versionLogo(f.logo), suscripcion: estadoSuscripcion(f.venceEl) }
        : null;
    }
    return { ...user, farmacia };
  }
}
