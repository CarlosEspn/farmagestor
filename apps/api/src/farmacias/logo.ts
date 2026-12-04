import { BadRequestException } from '@nestjs/common';

export const LOGO_MAX_KB = 400;

const FIRMAS: Record<string, (b: Buffer) => boolean> = {
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/webp': (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
};

/**
 * Convierte la imagen que manda la pantalla (data URL) en bytes y revisa que de verdad sea
 * PNG, JPG o WebP. No se aceptan SVG porque pueden traer código escondido.
 */
export function decodificarLogo(dataUrl: string): { tipo: string; datos: Buffer } {
  const partes = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!partes) throw new BadRequestException('El logo debe ser una imagen PNG, JPG o WebP');
  const [, tipo, base64] = partes;
  const datos = Buffer.from(base64, 'base64');
  if (datos.length > LOGO_MAX_KB * 1024) {
    throw new BadRequestException(`El logo pesa más de ${LOGO_MAX_KB} KB`);
  }
  if (!FIRMAS[tipo](datos)) throw new BadRequestException('El archivo no es una imagen válida');
  return { tipo, datos };
}
