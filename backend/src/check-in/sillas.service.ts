import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { Clase } from '../common/enums/clase.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { ahoraDeLaBase } from '../reservas/operaciones-reserva';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import {
  CompraCheckin,
  TiqueteCheckin,
  estadoDeLaCompra,
  motivoDeLaCompra,
  sillaDe,
  viajerosCheckin,
} from './consultas-check-in';
import { filasCabina, numeroDeEtiqueta } from './dominio/cabina';
import { CambioSillaDto } from './dto/cambiar-silla.dto';
import {
  EstadoSillaMapa,
  FilaMapaDto,
  MapaSillasDto,
} from './dto/mapa-sillas.dto';
import { CargaCheckin, TokenCheckinService } from './token-check-in.service';
import {
  MENSAJE_INICIA_DE_NUEVO,
  bloquearVueloYReservaCheckin,
  cargarCompraDelToken,
  checkinNoDisponible,
  exigirSesionCheckin,
} from './transaccion-check-in';

export const MENSAJE_VIAJERO_NO_ENCONTRADO =
  'No encontramos ese viajero en tu check-in.';
export const MENSAJE_YA_CONFIRMADO =
  'El check-in de este pasajero ya está confirmado; la silla no se puede cambiar.';
export const MENSAJE_CAMBIO_USADO = 'Ya usaste tu único cambio de silla.';
export const MENSAJE_SILLA_TOMADA = 'Otro pasajero tomó esa silla. Elige otra.';
export const MENSAJE_SILLA_NO_EXISTE = 'Esa silla no existe en este vuelo.';
export const MENSAJE_SILLA_OTRA_CLASE = 'Esa silla no es de tu clase.';

interface FilaSilla {
  id_silla: string;
  numero: number;
  clase: Clase;
  estado: 'DISPONIBLE' | 'OCUPADA';
}

/**
 * Mapa de sillas y cambio de silla (HU-24, CU-27, SL1 a SL5, RV11). El cambio
 * corre en una transacción que bloquea en el orden de BD-6: el vuelo en modo
 * compartido, la fila de la reserva y las dos sillas por orden de id (SL4). Se
 * autoriza con el token de check-in de «Iniciar»: solo vale para los tiquetes
 * que trae (plan §4.1).
 */
@Injectable()
export class SillasService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly tokens: TokenCheckinService,
  ) {}

  /**
   * Mapa de la cabina para un tiquete con el estado de cada silla (SL3), armado
   * por filas con huecos y pasillos (SL5).
   * @throws ErrorApi 409 `CHECKIN_VENCIDO`, 403, 404 si el tiquete no está en el
   *   token, 409 `CHECKIN_NO_DISPONIBLE` si ya no se puede cambiar (CU-27 exc. 2 y 4).
   */
  async mapa(
    token: string | undefined,
    usuario: UsuarioAutenticado | undefined,
    idTiquete: string,
  ): Promise<MapaSillasDto> {
    const carga = await this.tokens.verificar(token);
    exigirSesionCheckin(carga, usuario);
    this.exigirTiqueteDelToken(carga, idTiquete);

    const manager = this.dataSource.manager;
    const compra = await cargarCompraDelToken(manager, carga);
    const ahora = await ahoraDeLaBase(manager);
    const tiquete = this.tiqueteQuePuedeCambiar(compra, idTiquete, ahora);
    const sillas: FilaSilla[] = await manager.query(
      `SELECT id_silla, numero, clase, estado FROM silla WHERE codigo_vuelo = $1`,
      [compra.codigoVuelo],
    );
    const porNumero = new Map(sillas.map((s) => [s.numero, s]));

    const estadoDe = (numero: number): EstadoSillaMapa => {
      if (numero === tiquete.numeroSilla) {
        return 'TUYA';
      }
      const silla = porNumero.get(numero);
      if (!silla || silla.clase !== tiquete.clase) {
        return 'NO_DISPONIBLE';
      }
      return silla.estado === 'OCUPADA' ? 'OCUPADA' : 'DISPONIBLE';
    };
    const filas: FilaMapaDto[] = filasCabina(compra.tipoVuelo).map((f) => ({
      fila: f.fila,
      elementos: f.elementos.map((e) =>
        e.tipo === 'SILLA'
          ? { tipo: 'SILLA', etiqueta: e.etiqueta, estado: estadoDe(e.numero) }
          : { tipo: e.tipo },
      ),
    }));
    return {
      tipoVuelo: compra.tipoVuelo,
      clase: tiquete.clase,
      sillaActual: sillaDe(compra, tiquete) as string,
      cambioSillaUsado: tiquete.cambioSillaUsado,
      filas,
    };
  }

  /**
   * Cambia la silla de un tiquete (SL1): elegir la misma no cambia nada ni gasta
   * el cambio; otra silla de su clase, libre, deja la anterior DISPONIBLE y
   * marca `cambio_silla_usado`. Si la elegida ya está ocupada, 409 y el cambio
   * no se gasta.
   * @throws ErrorApi 409 `CHECKIN_VENCIDO`, 403, 404 (tiquete fuera del token),
   *   400 (silla inexistente o de otra clase), 409 `CAMBIO_SILLA_USADO`,
   *   409 `SILLA_NO_DISPONIBLE`, 409 `CHECKIN_NO_DISPONIBLE`.
   */
  async cambiar(
    token: string | undefined,
    usuario: UsuarioAutenticado | undefined,
    idTiquete: string,
    etiqueta: string,
  ): Promise<CambioSillaDto> {
    const carga = await this.tokens.verificar(token);
    exigirSesionCheckin(carga, usuario);
    this.exigirTiqueteDelToken(carga, idTiquete);
    const viajero = await this.dataSource.transaction((manager) =>
      this.cambiarEnTransaccion(manager, carga, idTiquete, etiqueta),
    );
    return { token: await this.tokens.emitir(carga), viajero };
  }

  private async cambiarEnTransaccion(
    manager: EntityManager,
    carga: CargaCheckin,
    idTiquete: string,
    etiqueta: string,
  ): Promise<CambioSillaDto['viajero']> {
    await bloquearVueloYReservaCheckin(manager, this.disponibilidad, carga.res);
    const ahora = await ahoraDeLaBase(manager);
    const compra = await cargarCompraDelToken(manager, carga);
    const tiquete = this.tiqueteQuePuedeCambiar(compra, idTiquete, ahora);

    const numeroNuevo = numeroDeEtiqueta(compra.tipoVuelo, etiqueta);
    if (numeroNuevo === null) {
      throw this.silla400(MENSAJE_SILLA_NO_EXISTE);
    }
    if (numeroNuevo !== tiquete.numeroSilla) {
      if (tiquete.cambioSillaUsado) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.CAMBIO_SILLA_USADO,
          MENSAJE_CAMBIO_USADO,
        );
      }
      await this.moverSilla(manager, compra, tiquete, numeroNuevo);
    }
    const actualizada = await cargarCompraDelToken(manager, carga);
    const viajero = viajerosCheckin(
      actualizada,
      estadoDeLaCompra(actualizada, ahora),
    ).find((v) => v.idTiquete === idTiquete);
    return viajero as CambioSillaDto['viajero'];
  }

  /**
   * Bloquea la silla actual y la nueva por orden de id (BD-6), comprueba la
   * clase y la disponibilidad, y las intercambia.
   */
  private async moverSilla(
    manager: EntityManager,
    compra: CompraCheckin,
    tiquete: TiqueteCheckin,
    numeroNuevo: number,
  ): Promise<void> {
    const bloqueadas: FilaSilla[] = await manager.query(
      `SELECT id_silla, numero, clase, estado FROM silla
       WHERE codigo_vuelo = $1 AND numero = ANY($2::int[])
       ORDER BY id_silla
       FOR UPDATE`,
      [compra.codigoVuelo, [tiquete.numeroSilla, numeroNuevo]],
    );
    const nueva = bloqueadas.find((s) => s.numero === numeroNuevo);
    if (!nueva) {
      throw this.silla400(MENSAJE_SILLA_NO_EXISTE);
    }
    if (nueva.clase !== tiquete.clase) {
      throw this.silla400(MENSAJE_SILLA_OTRA_CLASE);
    }
    if (nueva.estado !== 'DISPONIBLE') {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.SILLA_NO_DISPONIBLE,
        MENSAJE_SILLA_TOMADA,
      );
    }
    await manager.query(
      `UPDATE silla SET estado = 'OCUPADA' WHERE id_silla = $1`,
      [nueva.id_silla],
    );
    await manager.query(
      `UPDATE silla SET estado = 'DISPONIBLE' WHERE id_silla = $1`,
      [tiquete.idSilla],
    );
    await manager.query(
      `UPDATE tiquete SET id_silla = $2, cambio_silla_usado = true
       WHERE id_tiquete = $1`,
      [tiquete.idTiquete, nueva.id_silla],
    );
  }

  /** El tiquete debe venir en el token de «Iniciar»; si no, 404. */
  private exigirTiqueteDelToken(carga: CargaCheckin, idTiquete: string): void {
    if (!carga.tiq?.some((t) => t.id === idTiquete)) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_VIAJERO_NO_ENCONTRADO,
      );
    }
  }

  /**
   * RV11, CU-27 exc. 2 y 4: el tiquete sigue siendo apto (compra pagada y no
   * cancelada, vuelo programado y ventana abierta), no tiene el check-in
   * confirmado y ya tiene una silla (porque pasó por «Iniciar»).
   */
  private tiqueteQuePuedeCambiar(
    compra: CompraCheckin,
    idTiquete: string,
    ahora: Date,
  ): TiqueteCheckin {
    const tiquete = compra.tiquetes.find((t) => t.idTiquete === idTiquete);
    if (!tiquete) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_VIAJERO_NO_ENCONTRADO,
      );
    }
    if (tiquete.hecho) {
      throw checkinNoDisponible(MENSAJE_YA_CONFIRMADO);
    }
    const estado = estadoDeLaCompra(compra, ahora);
    if (estado !== 'DISPONIBLE') {
      throw checkinNoDisponible(motivoDeLaCompra(compra, estado) ?? '');
    }
    if (tiquete.idSilla === null || tiquete.numeroSilla === null) {
      throw checkinNoDisponible(MENSAJE_INICIA_DE_NUEVO);
    }
    return tiquete;
  }

  private silla400(mensaje: string): ErrorApi {
    return new ErrorApi(400, CODIGOS_ERROR.VALIDACION, mensaje, [
      { campo: 'silla', mensaje },
    ]);
  }
}
