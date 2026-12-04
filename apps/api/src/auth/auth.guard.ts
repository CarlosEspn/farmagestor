import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import type { Request } from 'express';
import { SESSION_COOKIE } from '../config.js';
import { DB, type Database } from '../db/db.module.js';
import { farmacias, usuarios, type Rol } from '../db/schema.js';
import { estaVencida, mensajeVencida } from '../suscripcion/fechas.js';
import { IS_PUBLIC, ROLES_KEY, type SessionUser } from './session.js';

/**
 * Revisa en cada petición quién es el usuario y qué rol tiene.
 * Se vuelve a leer de la base para que una cuenta desactivada o una farmacia
 * suspendida pierdan el acceso al instante.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(DB) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: SessionUser }>();
    const token = this.readToken(request);
    if (!token) throw new UnauthorizedException('Inicia sesión para continuar');

    let payload: { sub: string };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Tu sesión expiró. Inicia sesión de nuevo');
    }

    const [row] = await this.db
      .select({
        id: usuarios.id,
        nombre: usuarios.nombre,
        usuario: usuarios.usuario,
        rol: usuarios.rol,
        activo: usuarios.activo,
        farmaciaId: usuarios.farmaciaId,
        farmaciaActiva: farmacias.activa,
        farmaciaVence: farmacias.venceEl,
      })
      .from(usuarios)
      .leftJoin(farmacias, eq(farmacias.id, usuarios.farmaciaId))
      .where(eq(usuarios.id, payload.sub))
      .limit(1);

    if (!row || !row.activo) throw new UnauthorizedException('Tu cuenta no está activa');
    if (row.rol !== 'ADMIN' && row.farmaciaActiva === false) {
      throw new UnauthorizedException('Tu farmacia está suspendida. Contacta al administrador');
    }
    if (row.rol !== 'ADMIN' && row.farmaciaVence && estaVencida(row.farmaciaVence)) {
      throw new UnauthorizedException(mensajeVencida(row.farmaciaVence));
    }

    request.user = {
      id: row.id,
      nombre: row.nombre,
      usuario: row.usuario,
      rol: row.rol,
      farmaciaId: row.farmaciaId,
    };

    const roles = this.reflector.getAllAndOverride<Rol[] | undefined>(ROLES_KEY, targets);
    if (roles && !roles.includes(row.rol)) {
      throw new ForbiddenException('Tu rol no tiene permiso para esto');
    }
    return true;
  }

  private readToken(request: Request): string | undefined {
    const fromCookie = request.cookies?.[SESSION_COOKIE];
    if (fromCookie) return fromCookie;
    const header = request.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7);
    return undefined;
  }
}
