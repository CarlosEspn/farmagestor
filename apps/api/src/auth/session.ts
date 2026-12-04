import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Rol } from '../db/schema.js';

/** Lo que el servidor sabe del usuario que hizo la petición. Siempre sale de la sesión, nunca del navegador. */
export interface SessionUser {
  id: string;
  nombre: string;
  usuario: string;
  rol: Rol;
  farmaciaId: string | null;
}

export const IS_PUBLIC = 'fg:isPublic';
export const ROLES_KEY = 'fg:roles';

/** Ruta que se puede usar sin iniciar sesión. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Solo los roles indicados pueden usar la ruta. */
export const Roles = (...roles: Rol[]) => SetMetadata(ROLES_KEY, roles);

/** Inyecta el usuario de la sesión en un controlador. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): SessionUser => ctx.switchToHttp().getRequest().user,
);
