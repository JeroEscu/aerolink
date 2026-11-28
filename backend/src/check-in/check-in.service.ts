import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { Clase } from '../common/enums/clase.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJE_RESERVA_NO_ENCONTRADA } from '../reservas/mis-viajes.service';
import { ahoraDeLaBase } from '../reservas/operaciones-reserva';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import {
  CompraCheckin,
  cargarCompraCheckin,
  estadoDeLaCompra,
  esEstadoDeResumen,
  motivoDeLaCompra,
  ventanaEnOrigen,
  viajerosCheckin,
} from './consultas-check-in';
import { CorreosCheckinService } from './correos-check-in';
import {
  documentosCoinciden,
  normalizarDocumentoCheckin,
} from './dominio/documento-checkin';
import { mensajeYaHecho, ventanaCheckin } from './dominio/elegibilidad';
import type { BuscarReservaDto } from './dto/buscar-reserva.dto';
import type { IniciarCheckinDto } from './dto/iniciar-check-in.dto';
import type {
  AvanceCheckinDto,
  ResumenCheckinDto,
} from './dto/resumen-check-in.dto';
import { IntentosCheckinService } from './intentos-check-in.service';
import { nombreArchivoPasabordo, PasabordoService } from './pasabordo.service';
import { CargaCheckin, TokenCheckinService } from './token-check-in.service';

export const MENSAJE_DEMASIADOS_INTENTOS =
  'Hiciste demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.';
export const MENSAJE_RESERVA_NO_COINCIDE =
  'El código o el documento no coinciden con una reserva';
export const MENSAJE_SIN_PAGAR = 'Esta reserva aún no está pagada';
export const MENSAJE_RESERVA_CANCELADA = 'Esta reserva fue cancelada';
export const MENSAJE_INICIA_DE_NUEVO =
  'Inicia el check-in otra vez para asignar la silla.';
export const MENSAJE_PASABORDO_NO_ENCONTRADO = 'No encontramos ese pasabordo.';
const MENSAJE_SIN_PERMISO = 'No tienes permiso para realizar esta acción.';

/** `{ pdf, nombre }` de una descarga. */
export interface PasabordoDescargable {
  pdf: Buffer;
  nombre: string;
}

/** Datos que sale de la transacción de «Confirmar». */
interface Confirmado {
  compra: CompraCheckin;
  idsTiquete: string[];
  estado: ReturnType<typeof estadoDeLaCompra>;
}

/**
 * Check-in rápido e identificado (HU-23, CU-26): buscar la reserva, iniciar
 * (verifica y asigna la silla al azar) y confirmar (crea los `CHECKIN`). Las
 * transacciones bloquean en el orden de BD-6: vuelo en modo compartido, la fila
 * `reserva` y las sillas (plan §5). Los correos salen después del COMMIT.
 */
@Injectable()
export class CheckInService {
  private readonly logger = new Logger(CheckInService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly tokens: TokenCheckinService,
    private readonly intentos: IntentosCheckinService,
    private readonly pasabordo: PasabordoService,
    private readonly correos: CorreosCheckinService,
  ) {}

  /**
   * Check-in rápido, paso previo (CK3): con el código de reserva y el documento
   * de alguno de sus viajeros devuelve el resumen y un token de check-in. Solo
   * cuenta como fallo el código o documento que no coincide.
   * @throws ErrorApi 429 `DEMASIADAS_SOLICITUDES`, 404 `RESERVA_NO_COINCIDE`,
   *   409 `RESERVA_SIN_PAGAR`.
   */
  async buscarRapido(
    ip: string,
    dto: BuscarReservaDto,
  ): Promise<ResumenCheckinDto> {
    if (this.intentos.estaBloqueada(ip)) {
      throw this.demasiadosIntentos();
    }
    const manager = this.dataSource.manager;
    const filas: { id_reserva: string }[] = await manager.query(
      `SELECT id_reserva FROM reserva WHERE codigo_reserva = $1`,
      [dto.codigoReserva],
    );
    const compra = filas.length
      ? await cargarCompraCheckin(manager, filas[0].id_reserva)
      : null;
    const documento = normalizarDocumentoCheckin(dto.documento);
    if (
      !compra ||
      !compra.tiquetes.some(
        (t) => normalizarDocumentoCheckin(t.documento) === documento,
      )
    ) {
      this.intentos.registrarFallo(ip);
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.RESERVA_NO_COINCIDE,
        MENSAJE_RESERVA_NO_COINCIDE,
      );
    }
    const ahora = await ahoraDeLaBase(manager);
    const estado = estadoDeLaCompra(compra, ahora);
    if (estado === 'SIN_PAGAR') {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.RESERVA_SIN_PAGAR,
        MENSAJE_SIN_PAGAR,
      );
    }
    if (estado === 'RESERVA_CANCELADA') {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.RESERVA_SIN_PAGAR,
        MENSAJE_RESERVA_CANCELADA,
      );
    }
    return this.resumen(compra, ahora, 'RAPIDO', null, null);
  }

  /**
   * Check-in identificado (CK5, CK12, K7): el resumen de una compra del cliente
   * con el bloque para autocompletar (RV7).
   * @throws ErrorApi 404 si la compra es ajena, inexistente o no es una compra.
   */
  async abrirIdentificado(
    idCliente: string,
    idReserva: string,
  ): Promise<ResumenCheckinDto> {
    const manager = this.dataSource.manager;
    const compra = await cargarCompraCheckin(manager, idReserva);
    if (!compra || compra.idCliente !== idCliente || !compra.pagada) {
      throw this.noEncontrada();
    }
    const ahora = await ahoraDeLaBase(manager);
    const [usuario]: { dni: string | null; correo: string }[] =
      await manager.query(
        `SELECT dni, correo FROM usuario WHERE id_usuario = $1`,
        [idCliente],
      );
    const del = usuario?.dni
      ? compra.tiquetes.find((t) =>
          documentosCoinciden(t.documento, usuario.dni as string),
        )
      : undefined;
    const autocompletar = del
      ? {
          idTiquete: del.idTiquete,
          documento: usuario.dni as string,
          correo: usuario.correo,
        }
      : null;
    return this.resumen(
      compra,
      ahora,
      'IDENTIFICADO',
      idCliente,
      autocompletar,
    );
  }

  /**
   * «Iniciar» (CK1, CK6, CK13, DB2): verifica de forma atómica los bloques,
   * asigna al azar una silla DISPONIBLE de su clase a cada marcado sin silla y
   * devuelve un token nuevo con los tiquetes verificados y sus correos.
   * @throws ErrorApi 409 `CHECKIN_VENCIDO`, 403, 429 (rápido), 400
   *   `DATOS_NO_COINCIDEN`, 409 `CHECKIN_NO_DISPONIBLE`, 409 `SIN_SILLAS`.
   */
  async iniciar(
    ip: string,
    token: string | undefined,
    usuario: UsuarioAutenticado | undefined,
    dto: IniciarCheckinDto,
  ): Promise<AvanceCheckinDto> {
    const carga = await this.tokens.verificar(token);
    this.exigirSesion(carga, usuario);
    if (carga.mod === 'RAPIDO' && this.intentos.estaBloqueada(ip)) {
      throw this.demasiadosIntentos();
    }
    let viajeros;
    try {
      viajeros = await this.dataSource.transaction((manager) =>
        this.iniciarEnTransaccion(manager, carga, dto),
      );
    } catch (error) {
      if (
        carga.mod === 'RAPIDO' &&
        error instanceof ErrorApi &&
        error.codigo === CODIGOS_ERROR.DATOS_NO_COINCIDEN
      ) {
        this.intentos.registrarFallo(ip);
      }
      throw error;
    }
    const tiq = dto.bloques.map((b) => ({ id: b.idTiquete, correo: b.correo }));
    return { token: await this.tokens.emitir({ ...carga, tiq }), viajeros };
  }

  /**
   * «Confirmar» (CK6, CK7): revalida cada tiquete del token y crea un `CHECKIN`
   * CONFIRMADO por tiquete, todo o nada. Los pasabordos salen por correo
   * después del COMMIT.
   * @throws ErrorApi 409 `CHECKIN_VENCIDO`, 403, 409 `CHECKIN_NO_DISPONIBLE`.
   */
  async confirmar(
    token: string | undefined,
    usuario: UsuarioAutenticado | undefined,
  ): Promise<AvanceCheckinDto> {
    const carga = await this.tokens.verificar(token);
    this.exigirSesion(carga, usuario);
    if (!carga.tiq || carga.tiq.length === 0) {
      throw this.noDisponible(MENSAJE_INICIA_DE_NUEVO);
    }
    const confirmado = await this.dataSource.transaction((manager) =>
      this.confirmarEnTransaccion(manager, carga),
    );
    // Ya con el COMMIT hecho: el PDF y el correo no alargan ningún bloqueo (CK9).
    this.correos.enviarPasabordos(confirmado.idsTiquete);
    return {
      token: await this.tokens.emitir(carga),
      viajeros: viajerosCheckin(confirmado.compra, confirmado.estado),
    };
  }

  /**
   * Descarga del pasabordo con el token de check-in (clarificación 2): cualquier
   * tiquete de la reserva del token con `CHECKIN` CONFIRMADO.
   * @throws ErrorApi 409 `CHECKIN_VENCIDO`, 403, 404 si no hay pasabordo vigente.
   */
  async descargarConToken(
    token: string | undefined,
    usuario: UsuarioAutenticado | undefined,
    idTiquete: string,
  ): Promise<PasabordoDescargable> {
    const carga = await this.tokens.verificar(token);
    this.exigirSesion(carga, usuario);
    return this.generarDescarga(idTiquete, { idReserva: carga.res });
  }

  /**
   * Descarga del comprador desde «Mis viajes» (K7).
   * @throws ErrorApi 404 si la compra es ajena o el tiquete no tiene check-in confirmado.
   */
  descargarDelComprador(
    idCliente: string,
    idReserva: string,
    idTiquete: string,
  ): Promise<PasabordoDescargable> {
    return this.generarDescarga(idTiquete, { idReserva, idCliente });
  }

  private async generarDescarga(
    idTiquete: string,
    filtros: { idReserva: string; idCliente?: string },
  ): Promise<PasabordoDescargable> {
    const datos = await this.pasabordo.datosPasabordo(idTiquete, filtros);
    if (!datos) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_PASABORDO_NO_ENCONTRADO,
      );
    }
    return {
      pdf: await this.pasabordo.generarPdf(datos),
      nombre: nombreArchivoPasabordo(datos),
    };
  }

  private async iniciarEnTransaccion(
    manager: EntityManager,
    carga: CargaCheckin,
    dto: IniciarCheckinDto,
  ) {
    await this.bloquearVueloYReserva(manager, carga.res);
    const ahora = await ahoraDeLaBase(manager);
    const compra = await this.cargarOFallar(manager, carga);
    const estado = estadoDeLaCompra(compra, ahora);
    if (estado !== 'DISPONIBLE' && estado !== 'COMPLETO') {
      throw this.noDisponible(motivoDeLaCompra(compra, estado) ?? '');
    }

    const porId = new Map(compra.tiquetes.map((t) => [t.idTiquete, t]));
    for (const [i, bloque] of dto.bloques.entries()) {
      const t = porId.get(bloque.idTiquete);
      if (!t) {
        throw this.datosNoCoinciden(
          'Los datos de un viajero no coinciden con los de la reserva',
          i,
        );
      }
      if (!documentosCoinciden(bloque.documento, t.documento)) {
        throw this.datosNoCoinciden(
          `Los datos de ${t.nombre} no coinciden con los de la reserva`,
          i,
        );
      }
      if (t.hecho) {
        throw this.noDisponible(mensajeYaHecho(t.nombre), i);
      }
    }

    // Quien ya tiene silla la conserva ({check-in sin terminar}).
    const sinSilla = dto.bloques.flatMap((b) => {
      const t = porId.get(b.idTiquete);
      return t && t.idSilla === null ? [t] : [];
    });
    for (const clase of Object.values(Clase)) {
      const deLaClase = sinSilla.filter((t) => t.clase === clase);
      if (deLaClase.length > 0) {
        await this.asignarSillas(
          manager,
          compra.codigoVuelo,
          clase,
          deLaClase.map((t) => t.idTiquete),
        );
      }
    }

    const actualizada = await this.cargarOFallar(manager, carga);
    return viajerosCheckin(actualizada, estadoDeLaCompra(actualizada, ahora));
  }

  /**
   * Una silla DISPONIBLE al azar por tiquete, de su clase (SL4): `SKIP LOCKED`
   * evita esperar a otra compra del mismo vuelo; la silla pasa a OCUPADA y queda
   * en el tiquete en la misma transacción (DB2).
   */
  private async asignarSillas(
    manager: EntityManager,
    codigoVuelo: number,
    clase: Clase,
    idsTiquete: string[],
  ): Promise<void> {
    const sillas: { id_silla: string }[] = await manager.query(
      `SELECT id_silla FROM silla
       WHERE codigo_vuelo = $1 AND clase = $2 AND estado = 'DISPONIBLE'
       ORDER BY random() LIMIT $3
       FOR UPDATE SKIP LOCKED`,
      [codigoVuelo, clase, idsTiquete.length],
    );
    if (sillas.length < idsTiquete.length) {
      this.logger.error(
        `Sin sillas ${clase} disponibles en el vuelo ${codigoVuelo} para ${idsTiquete.length} tiquetes.`,
      );
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.SIN_SILLAS,
        'No hay sillas disponibles para completar el check-in. No se asignó ninguna; intenta de nuevo más tarde.',
      );
    }
    const ids = sillas.map((s) => s.id_silla);
    await manager.query(
      `UPDATE silla SET estado = 'OCUPADA' WHERE id_silla = ANY($1::uuid[])`,
      [ids],
    );
    await manager.query(
      `UPDATE tiquete t SET id_silla = a.id_silla
       FROM unnest($1::uuid[], $2::uuid[]) AS a(id_tiquete, id_silla)
       WHERE t.id_tiquete = a.id_tiquete`,
      [idsTiquete, ids],
    );
  }

  private async confirmarEnTransaccion(
    manager: EntityManager,
    carga: CargaCheckin,
  ): Promise<Confirmado> {
    await this.bloquearVueloYReserva(manager, carga.res);
    const ahora = await ahoraDeLaBase(manager);
    const compra = await this.cargarOFallar(manager, carga);
    const estado = estadoDeLaCompra(compra, ahora);
    if (estado !== 'DISPONIBLE' && estado !== 'COMPLETO') {
      throw this.noDisponible(this.mensajeAlConfirmar(compra, estado));
    }
    const porId = new Map(compra.tiquetes.map((t) => [t.idTiquete, t]));
    const tiquetes = (carga.tiq ?? []).map((v) => {
      const t = porId.get(v.id);
      if (!t) {
        throw this.noDisponible(MENSAJE_INICIA_DE_NUEVO);
      }
      if (t.hecho) {
        throw this.noDisponible(mensajeYaHecho(t.nombre));
      }
      if (t.idSilla === null) {
        throw this.noDisponible(MENSAJE_INICIA_DE_NUEVO);
      }
      return { id: t.idTiquete, correo: v.correo };
    });
    for (const t of tiquetes) {
      await manager.query(
        `INSERT INTO checkin (id_tiquete, id_cliente, modalidad, codigo_qr, correo_pasabordo)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          t.id,
          carga.mod === 'IDENTIFICADO' ? (carga.cli ?? null) : null,
          carga.mod,
          randomBytes(24).toString('base64url'),
          t.correo,
        ],
      );
    }
    const actualizada = await this.cargarOFallar(manager, carga);
    return {
      compra: actualizada,
      idsTiquete: tiquetes.map((t) => t.id),
      estado: estadoDeLaCompra(actualizada, ahora),
    };
  }

  /** CK7: con la ventana cerrada entre un paso y el otro, las sillas siguen asignadas. */
  private mensajeAlConfirmar(
    compra: CompraCheckin,
    estado: ReturnType<typeof estadoDeLaCompra>,
  ): string {
    if (estado === 'CERRADO') {
      const h = horaVuelo(
        ventanaCheckin(compra.salida, compra.tipoVuelo).cierre,
        compra.origen.zona,
        compra.origen.ciudad,
      );
      return `El check-in de este vuelo cerró entre un paso y el otro (${h.fecha} a las ${h.hora}, hora de ${h.ciudad}, ${h.zona}). No se confirmó ningún pasabordo; tus sillas siguen asignadas.`;
    }
    return motivoDeLaCompra(compra, estado) ?? '';
  }

  /**
   * Bloquea en el orden de BD-6: el vuelo en modo compartido (SL4) y después la
   * fila de la reserva. El vuelo de una reserva no cambia, así que se lee antes
   * sin bloquear.
   */
  private async bloquearVueloYReserva(
    manager: EntityManager,
    idReserva: string,
  ): Promise<void> {
    const previas: { codigo_vuelo: number }[] = await manager.query(
      `SELECT codigo_vuelo FROM reserva WHERE id_reserva = $1`,
      [idReserva],
    );
    if (previas.length === 0) {
      throw this.vencido();
    }
    await this.disponibilidad.bloquearVueloCompartido(
      manager,
      previas[0].codigo_vuelo,
    );
    await manager.query(
      `SELECT id_reserva FROM reserva WHERE id_reserva = $1 FOR UPDATE`,
      [idReserva],
    );
  }

  /** Relee la compra del token dentro de la transacción; con el identificado, comprueba el dueño. */
  private async cargarOFallar(
    manager: EntityManager,
    carga: CargaCheckin,
  ): Promise<CompraCheckin> {
    const compra = await cargarCompraCheckin(manager, carga.res);
    if (!compra) {
      throw this.vencido();
    }
    if (carga.mod === 'IDENTIFICADO' && compra.idCliente !== carga.cli) {
      throw this.prohibido();
    }
    return compra;
  }

  /** Con un token IDENTIFICADO, la petición debe traer la sesión del mismo cliente (plan §4.1). */
  private exigirSesion(
    carga: CargaCheckin,
    usuario: UsuarioAutenticado | undefined,
  ): void {
    if (
      carga.mod === 'IDENTIFICADO' &&
      (!usuario ||
        usuario.tipo !== TipoUsuario.CLIENTE ||
        usuario.id !== carga.cli)
    ) {
      throw this.prohibido();
    }
  }

  private async resumen(
    compra: CompraCheckin,
    ahora: Date,
    modalidad: 'RAPIDO' | 'IDENTIFICADO',
    idCliente: string | null,
    autocompletar: ResumenCheckinDto['autocompletar'],
  ): Promise<ResumenCheckinDto> {
    const estado = estadoDeLaCompra(compra, ahora);
    if (!esEstadoDeResumen(estado)) {
      // Solo el identificado de una compra puede llegar aquí si es una reserva sin pagar.
      throw this.noEncontrada();
    }
    const { apertura, cierre } = ventanaEnOrigen(compra);
    return {
      token: await this.tokens.emitir({
        res: compra.idReserva,
        mod: modalidad,
        ...(idCliente ? { cli: idCliente } : {}),
      }),
      modalidad,
      reserva: {
        id: compra.idReserva,
        codigo: compra.codigoReserva,
        clase: compra.clase,
      },
      vuelo: {
        codigo: compra.codigoVuelo,
        tipo: compra.tipoVuelo,
        origen: compra.origen.ciudad,
        destino: compra.destino.ciudad,
        salida: horaVuelo(
          compra.salida,
          compra.origen.zona,
          compra.origen.ciudad,
        ),
        llegada: horaVuelo(
          compra.llegada,
          compra.destino.zona,
          compra.destino.ciudad,
        ),
        duracionMinutos: compra.duracionMinutos,
      },
      estado,
      apertura,
      cierre,
      viajeros: viajerosCheckin(compra, estado),
      autocompletar,
    };
  }

  private demasiadosIntentos(): ErrorApi {
    return new ErrorApi(
      429,
      CODIGOS_ERROR.DEMASIADAS_SOLICITUDES,
      MENSAJE_DEMASIADOS_INTENTOS,
    );
  }

  private noEncontrada(): ErrorApi {
    return new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_RESERVA_NO_ENCONTRADA,
    );
  }

  private prohibido(): ErrorApi {
    return new ErrorApi(403, CODIGOS_ERROR.PROHIBIDO, MENSAJE_SIN_PERMISO);
  }

  /** La reserva del token ya no existe: el token no sirve. */
  private vencido(): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.CHECKIN_VENCIDO,
      'Tu check-in se venció. Busca tu reserva otra vez.',
    );
  }

  /** 409 con el motivo; `bloque` apunta al viajero cuando el motivo es de uno solo. */
  private noDisponible(mensaje: string, bloque?: number): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.CHECKIN_NO_DISPONIBLE,
      mensaje,
      bloque === undefined
        ? undefined
        : [{ campo: `bloques.${bloque}`, mensaje }],
    );
  }

  /** 400 que dice qué bloque no coincide, sin decir cuál campo (CK13). */
  private datosNoCoinciden(mensaje: string, bloque: number): ErrorApi {
    return new ErrorApi(400, CODIGOS_ERROR.DATOS_NO_COINCIDEN, mensaje, [
      { campo: `bloques.${bloque}`, mensaje },
    ]);
  }
}
