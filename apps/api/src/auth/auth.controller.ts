import { Body, Controller, Get, HttpCode, Inject, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { isProduction, SESSION_COOKIE, SESSION_HOURS } from '../config.js';
import { AuthService } from './auth.service.js';
import { CurrentUser, Public, type SessionUser } from './session.js';

const loginSchema = z.object({
  usuario: z.string().trim().toLowerCase().min(1, 'Escribe tu usuario'),
  password: z.string().min(1, 'Escribe tu contraseña'),
});
type LoginDto = z.infer<typeof loginSchema>;

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: loginSchema }) body: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, perfil } = await this.auth.login(body.usuario, body.password);
    // La sesión va en una cookie que el JavaScript de la página no puede leer.
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction(),
      maxAge: SESSION_HOURS * 60 * 60 * 1000,
      path: '/',
    });
    return perfil;
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  me(@CurrentUser() user: SessionUser) {
    return this.auth.perfil(user);
  }
}
