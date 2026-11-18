import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoResolucion } from '../common/enums/tipo-resolucion.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { esMayorDeEdad } from '../common/validaciones/fecha-nacimiento';
import { CorreoService } from '../correo/correo.service';
import {
  DatosNoticiaCancelacion,
  NoticiasService,
} from '../noticias/noticias.service';
import {
  textoSalida,
  tituloNoticiaCancelacion,
} from '../noticias/plantillas-noticia';
import { bloquearTarjetas } from '../finanzas/dominio/bloqueo-tarjetas';
import { encadenarSaldos } from '../finanzas/dominio/saldos';
import { formatearCodigoReserva } from '../reservas/codigo-reserva';
import {
  DatosCorreosFuerzaMayor,
  ReservaAfectada,
  TiqueteAfectado,
  armarCorreos,
} from './correos-fuerza-mayor';
import {
  DisponibilidadService,
  MENSAJE_VUELO_NO_ENCONTRADO,
} from './disponibilidad.service';
import { tarjetaDeTiquetesSql } from './dominio/cadena-reserva';
import { CUENTA_COMO_VENTA, cuposClaseSql } from './dominio/cupos';
import { edadEnColombia } from './dominio/edad';
import {
  efectivamenteProgramado,
  estadoEfectivo,
  visibleSegunU2,
} from './dominio/estado-efectivo';
import { HoraVuelo, horaVuelo } from './dominio/hora-vuelo';
import {
  CandidatoLote,
  DocumentosActivosLote,
  OcupacionLote,
  ResolucionLote,
  ReservaLote,
  TiqueteLote,
  accionPermitida,
  agruparTrasladados,
  conjuntoCompleto,
  resumirLote,
  validarLote,
} from './dominio/lote-fuerza-mayor';
import {
  ConfirmarFuerzaMayorDto,
  PantallaFuerzaMayorDto,
  ResultadoFuerzaMayorDto,
} from './dto/fuerza-mayor.dto';
import {
  MENSAJE_VUELO_MODIFICADO,
  MENSAJE_VUELO_NO_EDITABLE,
} from './edicion-vuelo.service';

export const MENSAJE_VUELO_SIN_VENTAS =
  'Este vuelo no tiene ventas ni reservas vigentes. Usa «Cancelar vuelo».';
export const MENSAJE_CUPO_INSUFICIENTE =
  'Algún vuelo nuevo no tiene cupos suficientes para todo el lote.';
export const MENSAJE_SIN_TARJETA =
  'No encontramos la tarjeta del pago de uno de los tiquetes que se reintegran.';

interface FilaVuelo {
  codigo_vuelo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  version: number;
  id_origen: string;
  origen: string;
  zona_origen: string;
  id_destino: string;
  destino: string;
}

/** El vuelo que se cancela, con sus ciudades. */
interface VueloCancelado {
  codigo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  version: number;
  idOrigen: string;
  origen: string;
  zonaOrigen: string;
  idDestino: string;
  destino: string;
}

/** Tiquete por resolver, con lo que necesita la pantalla y la confirmación. */
interface TiqueteCargado extends TiqueteLote {
  idViajero: string;
  /** Porcentaje congelado del tiquete (B5); se copia al trasladarlo (X9). */
  porcentajeDescuento: number;
  tarjetaUltimos4: string | null;
  idTarjeta: string | null;
  viajero: TiqueteLote['viajero'] & {
    nombres: string;
    apellidos: string;
    edad: number;
  };
}

interface ReservaCargada extends ReservaLote {
  comprador: string;
  incluyeMenor: boolean;
  tiquetes: TiqueteCargado[];
}

interface CandidatoCargado extends CandidatoLote {
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  salida: HoraVuelo;
}

/** Cancelación de un vuelo con ventas y resolución de cada tiquete (HU-12; V9 a V12). */
@Injectable()
export class FuerzaMayorService {
  private readonly logger = new Logger(FuerzaMayorService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly noticias: NoticiasService,
    private readonly correo: CorreoService,
  ) {}

  /**
   * Datos de la pantalla (HU12-V1). Lectura con una vista consistente.
   * @throws ErrorApi 404, 409 `VUELO_NO_EDITABLE` o 409 `VUELO_SIN_VENTAS`.
   */
  async obtener(
    codigo: number,
    ahora: Date = new Date(),
  ): Promise<PantallaFuerzaMayorDto> {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const v = await this.cargarVuelo(manager, codigo);
      this.exigirProgramado(v, ahora);
      if (!(await this.disponibilidad.tieneVentas(codigo, manager))) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.VUELO_SIN_VENTAS,
          MENSAJE_VUELO_SIN_VENTAS,
        );
      }
      const reservas = await this.cargarReservas(manager, codigo, ahora);
      const candidatos = await this.cargarCandidatos(manager, v);
      const ocupacion = await this.cargarOcupacion(
        manager,
        [...new Set(reservas.map((r) => r.idCliente))],
        candidatos.map((c) => c.codigo),
      );
      const documentosActivos = await this.cargarDocumentosActivos(
        manager,
        candidatos.map((c) => c.codigo),
      );
      const resumen = await this.disponibilidad.resumenVentas(codigo, manager);
      const tiquetes = reservas.flatMap((r) => r.tiquetes);
      return {
        vuelo: {
          codigo: v.codigo,
          origen: v.origen,
          destino: v.destino,
          tipo: v.tipo,
          salida: horaVuelo(v.salida, v.zonaOrigen, v.origen),
          estado: v.estado,
          version: v.version,
        },
        conteos: {
          tiquetesPagados: tiquetes.length,
          economica: tiquetes.filter((t) => t.clase === Clase.ECONOMICA).length,
          primera: tiquetes.filter((t) => t.clase === Clase.PRIMERA).length,
          reservasConPagados: reservas.length,
          reservasSinPagar: resumen.reservasSinPagar,
        },
        reservas: reservas.map((r) => ({
          idReserva: r.idReserva,
          codigoReserva: r.codigoReserva,
          idCliente: r.idCliente,
          comprador: r.comprador,
          incluyeMenor: r.incluyeMenor,
          tiquetes: r.tiquetes.map((t) => ({
            idTiquete: t.idTiquete,
            clase: t.clase,
            precioPagado: t.precioPagado,
            tarjetaUltimos4: t.tarjetaUltimos4,
            viajero: t.viajero,
          })),
        })),
        candidatos: candidatos.map((c) => ({
          codigo: c.codigo,
          origen: c.origen,
          destino: c.destino,
          tipo: c.tipo,
          salida: c.salida,
          accion: c.accion,
          cupos: { ECONOMICA: c.cupos.ECONOMICA, PRIMERA: c.cupos.PRIMERA },
        })),
        ocupacion,
        documentosActivos,
      };
    });
  }

  /**
   * Cancela el vuelo y aplica el lote en una sola transacción, con el vuelo y
   * los vuelos nuevos bloqueados (V9). Comprueba, en este orden: versión (409
   * `VUELO_MODIFICADO`), estado efectivo (409 `VUELO_NO_EDITABLE`), ventas (409
   * `VUELO_SIN_VENTAS`), que el conjunto de tiquetes sea el actual (409
   * `VUELO_MODIFICADO`), las reglas del lote (400 `VALIDACION`) y el cupo
   * acumulado (409 `CUPO_INSUFICIENTE`). Los correos salen solo después del COMMIT.
   */
  async confirmar(
    codigo: number,
    dto: ConfirmarFuerzaMayorDto,
    ahora: Date = new Date(),
  ): Promise<ResultadoFuerzaMayorDto> {
    const resoluciones: ResolucionLote[] = dto.resoluciones.map((r) => ({
      idTiquete: r.idTiquete,
      tipo: r.tipo,
      codigoVueloNuevo: r.codigoVueloNuevo ?? undefined,
    }));
    const { resultado, correos } = await this.dataSource.transaction(
      async (manager) => {
        // El vuelo y los vuelos nuevos se bloquean juntos, en un solo orden
        // ascendente de código, para que dos cancelaciones cruzadas no se
        // interbloqueen (V9). Los vuelos nuevos salen de la solicitud.
        const codigosNuevos = [
          ...new Set(
            resoluciones
              .filter((r) => r.tipo !== TipoResolucion.REINTEGRAR)
              .map((r) => r.codigoVueloNuevo)
              .filter((c): c is number => c !== undefined),
          ),
        ].sort((a, b) => a - b);
        const aBloquear = [...new Set([codigo, ...codigosNuevos])].sort(
          (a, b) => a - b,
        );
        const bloqueados = await this.disponibilidad.bloquearVuelos(
          manager,
          aBloquear,
        );
        const bloqueado = bloqueados.find((b) => b.codigoVuelo === codigo);
        if (!bloqueado) {
          throw new ErrorApi(
            404,
            CODIGOS_ERROR.NO_ENCONTRADO,
            MENSAJE_VUELO_NO_ENCONTRADO,
          );
        }
        if (bloqueado.version !== dto.version) {
          throw this.modificado();
        }
        this.exigirProgramado(bloqueado, ahora);
        if (!(await this.disponibilidad.tieneVentas(codigo, manager))) {
          throw new ErrorApi(
            409,
            CODIGOS_ERROR.VUELO_SIN_VENTAS,
            MENSAJE_VUELO_SIN_VENTAS,
          );
        }
        const v = await this.cargarVuelo(manager, codigo);
        const reservas = await this.cargarReservas(manager, codigo, ahora);
        if (!conjuntoCompleto(reservas, resoluciones)) {
          throw this.modificado();
        }

        const candidatos = await this.cargarCandidatos(
          manager,
          v,
          codigosNuevos,
        );
        const ocupacion = await this.cargarOcupacion(
          manager,
          [...new Set(reservas.map((r) => r.idCliente))],
          codigosNuevos,
        );
        const documentosActivos = await this.cargarDocumentosActivos(
          manager,
          codigosNuevos,
        );
        const datosLote = {
          reservas,
          candidatos,
          ocupacion,
          documentosActivos,
        };
        const errores = validarLote(datosLote, resoluciones);
        if (errores.validacion.length > 0) {
          throw new ErrorApi(
            400,
            CODIGOS_ERROR.VALIDACION,
            MENSAJE_VALIDACION,
            errores.validacion,
          );
        }
        if (errores.cupo.length > 0) {
          throw new ErrorApi(
            409,
            CODIGOS_ERROR.CUPO_INSUFICIENTE,
            MENSAJE_CUPO_INSUFICIENTE,
            errores.cupo,
          );
        }

        const porId = new Map(
          reservas.flatMap((r) =>
            r.tiquetes.map((t) => [t.idTiquete, { r, t }] as const),
          ),
        );
        for (const res of resoluciones) {
          if (
            res.tipo === TipoResolucion.REINTEGRAR &&
            !porId.get(res.idTiquete)?.t.idTarjeta
          ) {
            throw new ErrorApi(
              409,
              CODIGOS_ERROR.CONFLICTO,
              MENSAJE_SIN_TARJETA,
            );
          }
        }

        // X16: las tarjetas se bloquean (en orden ascendente de id) después de
        // los vuelos y antes de cualquier escritura: un INSERT en
        // `movimiento_financiero` ya toma un bloqueo sobre la tarjeta.
        const reintegros = resoluciones
          .filter((r) => r.tipo === TipoResolucion.REINTEGRAR)
          .map((r) => {
            const { r: reserva, t } = porId.get(r.idTiquete)!;
            return {
              idTarjeta: t.idTarjeta!,
              idReserva: reserva.idReserva,
              monto: t.precioPagado,
            };
          });
        const saldos = await bloquearTarjetas(
          manager,
          reintegros.map((x) => x.idTarjeta),
        );
        if (reintegros.some((x) => !saldos.has(x.idTarjeta))) {
          throw new ErrorApi(409, CODIGOS_ERROR.CONFLICTO, MENSAJE_SIN_TARJETA);
        }

        // 1. El vuelo y sus promociones.
        await manager.query(
          `UPDATE vuelo SET estado = $1, version = version + 1 WHERE codigo_vuelo = $2`,
          [EstadoVuelo.CANCELADO, codigo],
        );
        // En pg, un UPDATE ... RETURNING con TypeORM devuelve [filas, cantidad].
        const promociones: [unknown[], number] = await manager.query(
          `UPDATE promocion SET activa = false
           WHERE codigo_vuelo = $1 AND activa RETURNING id_promocion`,
          [codigo],
        );

        // 2. Reservas nuevas (una por reserva de origen y vuelo nuevo) y sus tiquetes.
        const grupos = agruparTrasladados(reservas, resoluciones);
        const codigosReserva = await this.codigosReservaNuevos(
          manager,
          grupos.length,
        );
        const idPorCodigo = new Map<string, string>();
        if (grupos.length > 0) {
          const nuevas: { id_reserva: string; codigo_reserva: string }[] =
            await manager.query(
              `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, id_reserva_origen,
                                    estado, fecha_pago)
               SELECT u.codigo_reserva, u.id_cliente, u.codigo_vuelo, u.id_origen, 'PAGADA',
                      o.fecha_pago
               FROM unnest($1::varchar[], $2::uuid[], $3::int[], $4::uuid[])
                    AS u(codigo_reserva, id_cliente, codigo_vuelo, id_origen)
               JOIN reserva o ON o.id_reserva = u.id_origen
               RETURNING id_reserva, codigo_reserva`,
              [
                codigosReserva,
                grupos.map((g) => g.idCliente),
                grupos.map((g) => g.codigoVueloNuevo),
                grupos.map((g) => g.idReservaOrigen),
              ],
            );
          for (const n of nuevas) {
            idPorCodigo.set(n.codigo_reserva, n.id_reserva);
          }
          const filas = grupos.flatMap((g, i) =>
            g.idsTiquete.map((idTiquete) => {
              const t = porId.get(idTiquete)!.t;
              return {
                idReserva: idPorCodigo.get(codigosReserva[i])!,
                idViajero: t.idViajero,
                clase: t.clase,
                precio: t.precioPagado,
                porcentaje: t.porcentajeDescuento,
              };
            }),
          );
          await manager.query(
            `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
             SELECT u.id_reserva, u.id_viajero, u.clase, u.precio, u.porcentaje
             FROM unnest($1::uuid[], $2::uuid[], $3::varchar[], $4::numeric[], $5::smallint[])
                  AS u(id_reserva, id_viajero, clase, precio, porcentaje)`,
            [
              filas.map((f) => f.idReserva),
              filas.map((f) => f.idViajero),
              filas.map((f) => f.clase),
              filas.map((f) => f.precio),
              filas.map((f) => f.porcentaje),
            ],
          );
        }

        // 3. Una resolución por tiquete.
        if (resoluciones.length > 0) {
          await manager.query(
            `INSERT INTO resolucion_afectacion (id_tiquete, tipo, codigo_vuelo_nuevo, monto_reintegrado)
             SELECT u.id_tiquete, u.tipo, u.codigo_vuelo_nuevo, u.monto
             FROM unnest($1::uuid[], $2::varchar[], $3::int[], $4::numeric[])
                  AS u(id_tiquete, tipo, codigo_vuelo_nuevo, monto)`,
            [
              resoluciones.map((r) => r.idTiquete),
              resoluciones.map((r) => r.tipo),
              resoluciones.map((r) =>
                r.tipo === TipoResolucion.REINTEGRAR
                  ? null
                  : (r.codigoVueloNuevo ?? null),
              ),
              resoluciones.map((r) =>
                r.tipo === TipoResolucion.REINTEGRAR
                  ? porId.get(r.idTiquete)!.t.precioPagado
                  : null,
              ),
            ],
          );
        }

        // 4. Reintegros (W4, W6): un movimiento por tiquete con su
        // `saldo_posterior` encadenado desde el saldo bloqueado. Las tarjetas van
        // en orden ascendente de id y los movimientos se insertan de uno en uno,
        // para que `numero` siga el orden del encadenamiento. Una tarjeta vencida
        // recibe el reintegro igual (W4).
        const porTarjeta = new Map<string, typeof reintegros>();
        for (const x of reintegros) {
          porTarjeta.set(x.idTarjeta, [
            ...(porTarjeta.get(x.idTarjeta) ?? []),
            x,
          ]);
        }
        for (const idTarjeta of [...porTarjeta.keys()].sort()) {
          const movimientos = porTarjeta.get(idTarjeta)!;
          const posteriores = encadenarSaldos(
            saldos.get(idTarjeta)!,
            movimientos.map((m) => m.monto),
          );
          for (const [i, m] of movimientos.entries()) {
            await manager.query(
              `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior)
               VALUES ($1, $2, 'REINTEGRO', $3, $4)`,
              [idTarjeta, m.idReserva, m.monto, posteriores[i]],
            );
          }
          await manager.query(
            `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
            [idTarjeta, posteriores[posteriores.length - 1]],
          );
        }

        // 5. Reservas RESERVADA vigentes: CANCELADA (las vencidas no se tocan).
        const canceladas: [
          { id_reserva: string; codigo_reserva: string; id_cliente: string }[],
          number,
        ] = await manager.query(
          `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now()
           WHERE codigo_vuelo = $1 AND estado = 'RESERVADA' AND fecha_vencimiento > now()
           RETURNING id_reserva, codigo_reserva, id_cliente`,
          [codigo],
        );

        // 6. La noticia CANCELACION.
        const salidaOrigen = horaVuelo(v.salida, v.zonaOrigen, v.origen);
        const noticia: DatosNoticiaCancelacion = {
          codigoVuelo: codigo,
          origen: v.origen,
          destino: v.destino,
          salida: salidaOrigen,
          motivo: dto.motivo,
        };
        await this.noticias.publicarCancelacion(manager, noticia);

        // Datos de los correos (se envían después del COMMIT).
        const correosDatos = await this.datosCorreos(manager, {
          vuelo: {
            codigoVuelo: codigo,
            origen: v.origen,
            destino: v.destino,
            salida: textoSalida(salidaOrigen),
            motivo: dto.motivo,
          },
          reservas,
          resoluciones,
          grupos,
          codigosReserva,
          candidatos,
          canceladas: canceladas[0],
        });

        const resumen = resumirLote(datosLote, resoluciones);
        const resultado: ResultadoFuerzaMayorDto = {
          codigo,
          estado: EstadoVuelo.CANCELADO,
          version: bloqueado.version + 1,
          motivo: dto.motivo,
          tituloNoticia: tituloNoticiaCancelacion(codigo),
          reprogramados: resumen.reprogramados,
          reubicados: resumen.reubicados,
          reintegrados: resumen.reintegrados,
          totalReintegrado: resumen.totalReintegrado,
          cuposUsados: resumen.cuposUsados,
          reservasNuevas: resumen.reservasNuevas,
          reservasSinPagarCanceladas: canceladas[1],
          promocionesDesactivadas: promociones[1],
        };
        return {
          resultado,
          correos: armarCorreos(correosDatos),
        };
      },
    );

    // Después del COMMIT y nunca si algo falló: correos en segundo plano.
    try {
      for (const c of correos) {
        this.correo.enviar(c);
      }
    } catch {
      this.logger.error(
        `No se pudieron enviar todos los correos de la cancelación del vuelo ${codigo}.`,
      );
    }
    return resultado;
  }

  private exigirProgramado(
    v: { estado: EstadoVuelo; salida: Date },
    ahora: Date,
  ): void {
    if (estadoEfectivo(v, ahora) !== EstadoVuelo.PROGRAMADO) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.VUELO_NO_EDITABLE,
        MENSAJE_VUELO_NO_EDITABLE,
      );
    }
  }

  private modificado(): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.VUELO_MODIFICADO,
      MENSAJE_VUELO_MODIFICADO,
    );
  }

  private async cargarVuelo(
    manager: EntityManager,
    codigo: number,
  ): Promise<VueloCancelado> {
    const filas: FilaVuelo[] = await manager.query(
      `SELECT v.codigo_vuelo, v.tipo, v.estado, v.salida, v.version,
              o.id_ciudad AS id_origen, o.nombre AS origen, o.zona_horaria AS zona_origen,
              d.id_ciudad AS id_destino, d.nombre AS destino
       FROM vuelo v
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       WHERE v.codigo_vuelo = $1`,
      [codigo],
    );
    if (filas.length === 0) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_VUELO_NO_ENCONTRADO,
      );
    }
    const f = filas[0];
    return {
      codigo: f.codigo_vuelo,
      tipo: f.tipo,
      estado: f.estado,
      salida: new Date(f.salida),
      version: f.version,
      idOrigen: f.id_origen,
      origen: f.origen,
      zonaOrigen: f.zona_origen,
      idDestino: f.id_destino,
      destino: f.destino,
    };
  }

  /**
   * Reservas PAGADA del vuelo con sus tiquetes sin resolución (los T' de las
   * reservas derivadas también), con el comprador, el viajero y la tarjeta del
   * PAGO de la cadena `id_reserva_origen`.
   */
  private async cargarReservas(
    manager: EntityManager,
    codigo: number,
    ahora: Date,
  ): Promise<ReservaCargada[]> {
    const filas: {
      id_reserva: string;
      codigo_reserva: string;
      id_cliente: string;
      comprador_nombres: string;
      comprador_apellidos: string;
      id_tiquete: string;
      clase: Clase;
      precio_pagado: string;
      porcentaje_descuento: number;
      id_viajero: string;
      clave_documento: string;
      nombres: string;
      apellidos: string;
      fecha_nacimiento: string;
    }[] = await manager.query(
      `SELECT r.id_reserva, r.codigo_reserva, r.id_cliente,
              u.nombres AS comprador_nombres, u.apellidos AS comprador_apellidos,
              t.id_tiquete, t.clase, trunc(t.precio_pagado)::text AS precio_pagado,
              t.porcentaje_descuento::int AS porcentaje_descuento,
              v.id_viajero, md5(v.tipo_documento || '|' || v.documento) AS clave_documento,
              v.nombres, v.apellidos,
              to_char(v.fecha_nacimiento, 'YYYY-MM-DD') AS fecha_nacimiento
       FROM reserva r
       JOIN usuario u ON u.id_usuario = r.id_cliente
       JOIN tiquete t ON t.id_reserva = r.id_reserva
       JOIN viajero v ON v.id_viajero = t.id_viajero
       WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA'
         AND NOT EXISTS (
           SELECT 1 FROM resolucion_afectacion ra WHERE ra.id_tiquete = t.id_tiquete)
       ORDER BY r.fecha_creacion, r.codigo_reserva, v.apellidos, v.nombres, t.id_tiquete`,
      [codigo],
    );
    const tarjetas = new Map<
      string,
      { id_tarjeta: string; ultimos4: string }
    >();
    if (filas.length > 0) {
      const t: {
        id_tiquete: string;
        id_tarjeta: string;
        ultimos4: string;
      }[] = await manager.query(tarjetaDeTiquetesSql(), [
        filas.map((f) => f.id_tiquete),
      ]);
      for (const x of t) {
        tarjetas.set(x.id_tiquete, x);
      }
    }
    const reservas = new Map<string, ReservaCargada>();
    for (const f of filas) {
      let reserva = reservas.get(f.id_reserva);
      if (!reserva) {
        reserva = {
          idReserva: f.id_reserva,
          codigoReserva: f.codigo_reserva,
          idCliente: f.id_cliente,
          comprador: `${f.comprador_nombres} ${f.comprador_apellidos}`,
          incluyeMenor: false,
          tiquetes: [],
        };
        reservas.set(f.id_reserva, reserva);
      }
      const menor = !esMayorDeEdad(f.fecha_nacimiento, ahora);
      reserva.incluyeMenor ||= menor;
      const tarjeta = tarjetas.get(f.id_tiquete);
      reserva.tiquetes.push({
        idTiquete: f.id_tiquete,
        clase: f.clase,
        precioPagado: f.precio_pagado,
        idViajero: f.id_viajero,
        porcentajeDescuento: f.porcentaje_descuento,
        tarjetaUltimos4: tarjeta?.ultimos4 ?? null,
        idTarjeta: tarjeta?.id_tarjeta ?? null,
        viajero: {
          idViajero: f.id_viajero,
          claveDocumento: f.clave_documento,
          nombres: f.nombres,
          apellidos: f.apellidos,
          menor,
          edad: edadEnColombia(f.fecha_nacimiento, ahora),
        },
      });
    }
    return [...reservas.values()];
  }

  /**
   * Vuelos a los que se puede mover un tiquete: efectivamente PROGRAMADO,
   * visible según U2, distinto del cancelado y con origen o destino en común
   * (V10), con sus cupos por clase. `soloCodigos` limita la consulta a los ya
   * bloqueados por `confirmar`.
   */
  private async cargarCandidatos(
    manager: EntityManager,
    v: VueloCancelado,
    soloCodigos?: number[],
  ): Promise<CandidatoCargado[]> {
    if (soloCodigos && soloCodigos.length === 0) {
      return [];
    }
    const filtro = soloCodigos ? 'AND c.codigo_vuelo = ANY($4::int[])' : '';
    const parametros: unknown[] = [v.codigo, v.idOrigen, v.idDestino];
    if (soloCodigos) {
      parametros.push(soloCodigos);
    }
    const filas: {
      codigo_vuelo: number;
      tipo: TipoVuelo;
      salida: Date;
      id_origen: string;
      id_destino: string;
      origen: string;
      zona_origen: string;
      destino: string;
      cupos_economica: number;
      cupos_primera: number;
    }[] = await manager.query(
      `SELECT c.codigo_vuelo, c.tipo, c.salida,
              c.id_ciudad_origen AS id_origen, c.id_ciudad_destino AS id_destino,
              o.nombre AS origen, o.zona_horaria AS zona_origen, d.nombre AS destino,
              ${cuposClaseSql('c', Clase.ECONOMICA)} AS cupos_economica,
              ${cuposClaseSql('c', Clase.PRIMERA)} AS cupos_primera
       FROM vuelo c
       JOIN ciudad o ON o.id_ciudad = c.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = c.id_ciudad_destino
       WHERE c.codigo_vuelo <> $1
         AND ${efectivamenteProgramado('c')} AND ${visibleSegunU2('c')}
         AND (c.id_ciudad_origen = $2 OR c.id_ciudad_destino = $3)
         ${filtro}
       ORDER BY c.salida, c.codigo_vuelo`,
      parametros,
    );
    const candidatos: CandidatoCargado[] = [];
    for (const f of filas) {
      const accion = accionPermitida(
        { idOrigen: v.idOrigen, idDestino: v.idDestino },
        { idOrigen: f.id_origen, idDestino: f.id_destino },
      );
      if (!accion) {
        continue;
      }
      candidatos.push({
        codigo: f.codigo_vuelo,
        tipo: f.tipo,
        origen: f.origen,
        destino: f.destino,
        salida: horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
        accion,
        cupos: {
          [Clase.ECONOMICA]: f.cupos_economica,
          [Clase.PRIMERA]: f.cupos_primera,
        },
      });
    }
    return candidatos;
  }

  /** Lo que cada comprador del lote ya tiene en los vuelos candidatos (RF-20). */
  private async cargarOcupacion(
    manager: EntityManager,
    idsCliente: string[],
    codigosVuelo: number[],
  ): Promise<OcupacionLote[]> {
    if (idsCliente.length === 0 || codigosVuelo.length === 0) {
      return [];
    }
    const filas: {
      id_cliente: string;
      codigo_vuelo: number;
      tiquetes_pagados: number;
    }[] = await manager.query(
      `SELECT r.id_cliente, r.codigo_vuelo,
              (count(*) FILTER (WHERE r.estado = 'PAGADA'))::int AS tiquetes_pagados
       FROM reserva r
       JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.id_cliente = ANY($1::uuid[]) AND r.codigo_vuelo = ANY($2::int[])
         AND ${CUENTA_COMO_VENTA('r')}
       GROUP BY r.id_cliente, r.codigo_vuelo
       ORDER BY r.codigo_vuelo, r.id_cliente`,
      [idsCliente, codigosVuelo],
    );
    return filas.map((f) => ({
      idCliente: f.id_cliente,
      codigoVuelo: f.codigo_vuelo,
      tiquetesPagados: f.tiquetes_pagados,
    }));
  }

  /**
   * J4: claves de documento (`md5(tipo|documento)`) de los tiquetes que cuentan
   * como venta (PAGADA o RESERVADA vigente) de cualquier cliente en cada vuelo
   * candidato. No expone documentos.
   */
  private async cargarDocumentosActivos(
    manager: EntityManager,
    codigosVuelo: number[],
  ): Promise<DocumentosActivosLote[]> {
    if (codigosVuelo.length === 0) {
      return [];
    }
    const filas: { codigo_vuelo: number; claves: string[] }[] =
      await manager.query(
        `SELECT r.codigo_vuelo,
                array_agg(DISTINCT md5(v.tipo_documento || '|' || v.documento)) AS claves
         FROM reserva r
         JOIN tiquete t ON t.id_reserva = r.id_reserva
         JOIN viajero v ON v.id_viajero = t.id_viajero
         WHERE r.codigo_vuelo = ANY($1::int[]) AND ${CUENTA_COMO_VENTA('r')}
         GROUP BY r.codigo_vuelo
         ORDER BY r.codigo_vuelo`,
        [codigosVuelo],
      );
    return filas.map((f) => ({
      codigoVuelo: f.codigo_vuelo,
      claves: [...f.claves].sort(),
    }));
  }

  /** `cantidad` códigos de reserva consecutivos de `seq_codigo_reserva`. */
  private async codigosReservaNuevos(
    manager: EntityManager,
    cantidad: number,
  ): Promise<string[]> {
    if (cantidad === 0) {
      return [];
    }
    const filas: { n: string }[] = await manager.query(
      `SELECT nextval('seq_codigo_reserva') AS n FROM generate_series(1, $1::int)`,
      [cantidad],
    );
    return filas.map((f) => formatearCodigoReserva(Number(f.n)));
  }

  /** Reúne los correos y nombres que necesitan los mensajes de V11 y V12. */
  private async datosCorreos(
    manager: EntityManager,
    entrada: {
      vuelo: DatosCorreosFuerzaMayor['vuelo'];
      reservas: ReservaCargada[];
      resoluciones: ResolucionLote[];
      grupos: ReturnType<typeof agruparTrasladados>;
      codigosReserva: string[];
      candidatos: CandidatoCargado[];
      canceladas: { codigo_reserva: string; id_cliente: string }[];
    },
  ): Promise<DatosCorreosFuerzaMayor> {
    const idsCliente = [
      ...new Set([
        ...entrada.reservas.map((r) => r.idCliente),
        ...entrada.canceladas.map((c) => c.id_cliente),
      ]),
    ];
    const idsViajero = [
      ...new Set(
        entrada.reservas.flatMap((r) => r.tiquetes.map((t) => t.idViajero)),
      ),
    ];
    const compradores: { id_usuario: string; correo: string }[] =
      idsCliente.length === 0
        ? []
        : await manager.query(
            `SELECT id_usuario, correo FROM usuario WHERE id_usuario = ANY($1::uuid[])`,
            [idsCliente],
          );
    const viajeros: { id_viajero: string; correo: string }[] =
      idsViajero.length === 0
        ? []
        : await manager.query(
            `SELECT id_viajero, correo FROM viajero WHERE id_viajero = ANY($1::uuid[])`,
            [idsViajero],
          );
    const correoComprador = new Map(
      compradores.map((c) => [c.id_usuario, c.correo]),
    );
    const correoViajero = new Map(
      viajeros.map((v) => [v.id_viajero, v.correo]),
    );
    const resolucion = new Map(
      entrada.resoluciones.map((r) => [r.idTiquete, r]),
    );
    const codigoReservaNueva = new Map<string, string>();
    entrada.grupos.forEach((g, i) => {
      for (const id of g.idsTiquete) {
        codigoReservaNueva.set(id, entrada.codigosReserva[i]);
      }
    });
    const candidato = new Map(entrada.candidatos.map((c) => [c.codigo, c]));

    const reservas: ReservaAfectada[] = entrada.reservas.map((r) => {
      const tiquetes: TiqueteAfectado[] = r.tiquetes.map((t) => {
        const res = resolucion.get(t.idTiquete)!;
        const base = {
          viajero: `${t.viajero.nombres} ${t.viajero.apellidos}`,
          clase: t.clase,
          tipo: res.tipo,
          correoViajero: correoViajero.get(t.idViajero) ?? '',
        };
        if (res.tipo === TipoResolucion.REINTEGRAR) {
          return { ...base, monto: t.precioPagado };
        }
        const c = candidato.get(res.codigoVueloNuevo!)!;
        return {
          ...base,
          vueloNuevo: {
            codigo: c.codigo,
            origen: c.origen,
            destino: c.destino,
            salida: textoSalida(c.salida),
            codigoReserva: codigoReservaNueva.get(t.idTiquete)!,
          },
        };
      });
      const conTarjeta = r.tiquetes.find(
        (t) =>
          resolucion.get(t.idTiquete)?.tipo === TipoResolucion.REINTEGRAR &&
          t.tarjetaUltimos4,
      );
      return {
        codigoReserva: r.codigoReserva,
        correoComprador: correoComprador.get(r.idCliente) ?? '',
        tarjetaUltimos4: conTarjeta?.tarjetaUltimos4 ?? undefined,
        tiquetes,
      };
    });
    return {
      vuelo: entrada.vuelo,
      reservas: reservas.filter((r) => r.correoComprador !== ''),
      sinPago: entrada.canceladas
        .map((c) => ({
          codigoReserva: c.codigo_reserva,
          correoComprador: correoComprador.get(c.id_cliente) ?? '',
        }))
        .filter((c) => c.correoComprador !== ''),
    };
  }
}
