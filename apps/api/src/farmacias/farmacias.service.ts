import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { asc, count, eq, sql } from 'drizzle-orm';
import type { SessionUser } from '../auth/session.js';
import { DB, isUniqueViolation, type Database } from '../db/db.module.js';
import { farmacias, pagos, usuarios } from '../db/schema.js';
import { estadoSuscripcion, hoy, vencimientoTrasPago } from '../suscripcion/fechas.js';
import type { ActualizarFarmaciaDto, CrearFarmaciaDto } from './farmacias.schemas.js';
import { decodificarLogo } from './logo.js';

/** Datos generales de la farmacia, sin los bytes del logo (esos se piden aparte). */
const columnasFarmacia = {
  id: farmacias.id,
  nombre: farmacias.nombre,
  direccion: farmacias.direccion,
  telefono: farmacias.telefono,
  activa: farmacias.activa,
  creadaEn: farmacias.creadaEn,
  logoActualizadoEn: farmacias.logoActualizadoEn,
  venceEl: farmacias.venceEl,
};

/** Número que cambia cada vez que se cambia el logo, para que el navegador no muestre uno viejo. */
export const versionLogo = (fecha: Date | null) => (fecha ? String(fecha.getTime()) : null);

type FilaFarmacia = { logoActualizadoEn: Date | null; venceEl: string | null } & Record<string, unknown>;

/** Forma en que la pantalla recibe una farmacia. */
const presentar = <T extends FilaFarmacia>({ logoActualizadoEn, venceEl, ...f }: T) => ({
  ...f,
  logoVersion: versionLogo(logoActualizadoEn),
  suscripcion: estadoSuscripcion(venceEl),
});

@Injectable()
export class FarmaciasService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Todas las farmacias con cuántas personas tienen por rol y quiénes son sus gerentes. */
  async listar() {
    const lista = await this.db.select(columnasFarmacia).from(farmacias).orderBy(asc(farmacias.nombre));

    const conteos = await this.db
      .select({ farmaciaId: usuarios.farmaciaId, rol: usuarios.rol, total: count() })
      .from(usuarios)
      .groupBy(usuarios.farmaciaId, usuarios.rol);

    const gerentes = await this.db
      .select({ farmaciaId: usuarios.farmaciaId, nombre: usuarios.nombre, activo: usuarios.activo })
      .from(usuarios)
      .where(eq(usuarios.rol, 'GERENTE'))
      .orderBy(asc(usuarios.nombre));

    const total = (id: string, rol: string) =>
      conteos.find((c) => c.farmaciaId === id && c.rol === rol)?.total ?? 0;

    return lista.map((f) => ({
      ...presentar(f),
      equipo: { gerentes: total(f.id, 'GERENTE'), doctores: total(f.id, 'DOCTOR'), cajeros: total(f.id, 'CAJERO') },
      gerentes: gerentes.filter((g) => g.farmaciaId === f.id).map((g) => g.nombre),
    }));
  }

  async detalle(id: string) {
    const [farmacia] = await this.db.select(columnasFarmacia).from(farmacias).where(eq(farmacias.id, id)).limit(1);
    if (!farmacia) throw new NotFoundException('No existe esa farmacia');
    return presentar(farmacia);
  }

  /** Crea la farmacia, su primer gerente y su pago inicial juntos: o se crea todo, o nada.
   * meses null = ilimitada. */
  async crear(dto: CrearFarmaciaDto, admin: SessionUser) {
    const passwordHash = await bcrypt.hash(dto.gerente.password, 10);
    const { meses, monto } = dto.suscripcion;
    const venceEl = meses ? vencimientoTrasPago(null, meses) : null;
    try {
      return await this.db.transaction(async (tx) => {
        const [farmacia] = await tx
          .insert(farmacias)
          .values({ nombre: dto.nombre, direccion: dto.direccion, telefono: dto.telefono, venceEl })
          .returning(columnasFarmacia);
        await tx.insert(usuarios).values({
          farmaciaId: farmacia.id,
          nombre: dto.gerente.nombre,
          usuario: dto.gerente.usuario,
          passwordHash,
          rol: 'GERENTE',
        });
        await tx.insert(pagos).values({
          farmaciaId: farmacia.id,
          tipo: 'PAGO',
          meses,
          venceAntes: hoy(), // si se cancela este pago, la farmacia queda bloqueada
          venceDespues: venceEl,
          monto: monto != null ? monto.toFixed(2) : null,
          nota: 'Pago inicial',
          registradoPor: admin.id,
        });
        return presentar(farmacia);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Ese nombre de usuario ya existe');
      throw error;
    }
  }

  async actualizar(id: string, dto: ActualizarFarmaciaDto) {
    const [farmacia] = await this.db
      .update(farmacias)
      .set(dto)
      .where(eq(farmacias.id, id))
      .returning(columnasFarmacia);
    if (!farmacia) throw new NotFoundException('No existe esa farmacia');
    return presentar(farmacia);
  }

  async guardarLogo(id: string, imagen: string) {
    const { tipo, datos } = decodificarLogo(imagen);
    const [farmacia] = await this.db
      .update(farmacias)
      .set({ logo: datos, logoTipo: tipo, logoActualizadoEn: sql`now()` })
      .where(eq(farmacias.id, id))
      .returning(columnasFarmacia);
    if (!farmacia) throw new NotFoundException('No existe esa farmacia');
    return presentar(farmacia);
  }

  async quitarLogo(id: string) {
    const [farmacia] = await this.db
      .update(farmacias)
      .set({ logo: null, logoTipo: null, logoActualizadoEn: null })
      .where(eq(farmacias.id, id))
      .returning(columnasFarmacia);
    if (!farmacia) throw new NotFoundException('No existe esa farmacia');
    return presentar(farmacia);
  }

  async leerLogo(id: string) {
    const [fila] = await this.db
      .select({ logo: farmacias.logo, tipo: farmacias.logoTipo })
      .from(farmacias)
      .where(eq(farmacias.id, id))
      .limit(1);
    if (!fila?.logo || !fila.tipo) throw new NotFoundException('Esta farmacia no tiene logo');
    return { datos: fila.logo, tipo: fila.tipo };
  }
}
