import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { anularCheckinYLiberarSillas } from '../check-in/dominio/anulacion-checkin';
import { CorreoService } from '../correo/correo.service';
import {
  DatosNoticiaCancelacion,
  NoticiasService,
} from '../noticias/noticias.service';
import {
  textoSalida,
  tituloNoticiaCancelacion,
} from '../noticias/plantillas-noticia';
import {
  DatosCorreosCancelacion,
  armarCorreosCancelacion,
} from './correos-fuerza-mayor';
import {
  DisponibilidadService,
  MENSAJE_VUELO_NO_ENCONTRADO,
} from './disponibilidad.service';
import { estadoEfectivo } from './dominio/estado-efectivo';
import { horaVuelo } from './dominio/hora-vuelo';
import { textoMotivo } from './dominio/motivos-fuerza-mayor';
import { enPlazo, plazoSolucion } from './dominio/pendiente-solucion';
import {
  ConfirmarFuerzaMayorDto,
  ResultadoFuerzaMayorDto,
} from './dto/fuerza-mayor.dto';
import {
  MENSAJE_VUELO_MODIFICADO,
  MENSAJE_VUELO_NO_EDITABLE,
} from './edicion-vuelo.service';
import {
  ReservaCargada,
  ResultadoReembolsos,
  aplicarReembolsos,
  bloquearReservas,
  cargarTiquetesReserva,
} from './reembolso-fuerza-mayor';

export const MENSAJE_VUELO_SIN_VENTAS =
  'Este vuelo no tiene ventas ni reservas vigentes. Usa «Cancelar vuelo».';

interface FilaVuelo {
  codigo_vuelo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  version: number;
  origen: string;
  zona_origen: string;
  destino: string;
}

/** El vuelo que se cancela, con sus ciudades. */
interface VueloCancelado {
  codigo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  version: number;
  origen: string;
  zonaOrigen: string;
  destino: string;
}

/**
 * Cancelación de un vuelo con ventas por fuerza mayor (HU-12; E5 a E8). El
 * administrador solo elige el motivo: la solución de cada reserva la elige el
 * comprador (`SolucionFuerzaMayorService`) o, vencido el plazo, el sistema
 * reembolsa (`TareaReembolsoAutomaticoService`). Si al cancelar ya no queda
 * tiempo para elegir, el reembolso es inmediato y va en esta misma transacción.
 */
@Injectable()
export class FuerzaMayorService {
  private readonly logger = new Logger(FuerzaMayorService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly noticias: NoticiasService,
    private readonly correo: CorreoService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Cancela el vuelo en una sola transacción con el vuelo bloqueado. Comprueba,
   * en este orden: versión (409 `VUELO_MODIFICADO`), estado efectivo (409
   * `VUELO_NO_EDITABLE`) y ventas (409 `VUELO_SIN_VENTAS`). No guarda
   * resoluciones, salvo sin ventana: ahí reembolsa todos los tiquetes pagados.
   * Siempre bloquea las reservas pagadas del vuelo y anula su check-in y libera
   * sus sillas (CK11); el orden es vuelo → reservas → sillas → tarjetas (BD-6).
   * `fecha_cancelacion` de las reservas sin pagar, `noticia.fecha_publicacion`
   * y la `fecha` de las resoluciones del reembolso inmediato salen del mismo
   * `now()` de esta transacción (la 019 lo usa para reconocer V11; plan §5.3).
   * Los correos salen solo después del COMMIT.
   */
  async confirmar(
    codigo: number,
    dto: ConfirmarFuerzaMayorDto,
    ahora: Date = new Date(),
  ): Promise<ResultadoFuerzaMayorDto> {
    const motivo = textoMotivo(dto.motivo, dto.otroMotivo);
    const { resultado, correos } = await this.dataSource.transaction(
      async (manager) => {
        const [bloqueado] = await this.disponibilidad.bloquearVuelos(manager, [
          codigo,
        ]);
        if (!bloqueado) {
          throw new ErrorApi(
            404,
            CODIGOS_ERROR.NO_ENCONTRADO,
            MENSAJE_VUELO_NO_ENCONTRADO,
          );
        }
        if (bloqueado.version !== dto.version) {
          throw new ErrorApi(
            409,
            CODIGOS_ERROR.VUELO_MODIFICADO,
            MENSAJE_VUELO_MODIFICADO,
          );
        }
        if (estadoEfectivo(bloqueado, ahora) !== EstadoVuelo.PROGRAMADO) {
          throw new ErrorApi(
            409,
            CODIGOS_ERROR.VUELO_NO_EDITABLE,
            MENSAJE_VUELO_NO_EDITABLE,
          );
        }
        if (!(await this.disponibilidad.tieneVentas(codigo, manager))) {
          throw new ErrorApi(
            409,
            CODIGOS_ERROR.VUELO_SIN_VENTAS,
            MENSAJE_VUELO_SIN_VENTAS,
          );
        }
        const v = await this.cargarVuelo(manager, codigo);
        const plazo = plazoSolucion(v.salida, v.tipo);
        const sinVentana = !enPlazo(plazo, ahora);

        // 1. Reservas pagadas con tiquetes sin resolución. Siempre se bloquean (en
        // orden de id, después del vuelo) y se vuelven a leer en otra sentencia,
        // para ver lo que haya confirmado quien las tenía bloqueadas (plan §4.B).
        let reservas = await cargarTiquetesReserva(
          manager,
          { codigoVuelo: codigo },
          ahora,
        );
        let reembolso: ResultadoReembolsos = {
          reservas: 0,
          tiquetes: 0,
          total: '0',
        };
        let anulados = new Set<string>();
        if (reservas.length > 0) {
          const idsReserva = reservas.map((r) => r.idReserva);
          await bloquearReservas(manager, idsReserva);
          reservas = await cargarTiquetesReserva(
            manager,
            { codigoVuelo: codigo },
            ahora,
          );
          // Después de las reservas y antes de las tarjetas: se anula el check-in
          // y se liberan las sillas de todo el vuelo (CK11, BD-6).
          anulados = new Set(
            await anularCheckinYLiberarSillas(
              manager,
              reservas.map((r) => r.idReserva),
            ),
          );
          if (sinVentana) {
            reembolso = await aplicarReembolsos(manager, reservas, {
              automatica: true,
            });
          }
        }

        // 2. El vuelo y sus promociones.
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

        // 3. Reservas RESERVADA vigentes: CANCELADA (las vencidas no se tocan).
        const canceladas: [
          { id_reserva: string; codigo_reserva: string; id_cliente: string }[],
          number,
        ] = await manager.query(
          `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now()
           WHERE codigo_vuelo = $1 AND estado = 'RESERVADA' AND fecha_vencimiento > now()
           RETURNING id_reserva, codigo_reserva, id_cliente`,
          [codigo],
        );

        // 4. La noticia CANCELACION.
        const salidaOrigen = horaVuelo(v.salida, v.zonaOrigen, v.origen);
        const noticia: DatosNoticiaCancelacion = {
          codigoVuelo: codigo,
          origen: v.origen,
          destino: v.destino,
          salida: salidaOrigen,
          motivo,
        };
        await this.noticias.publicarCancelacion(manager, noticia);

        // 5. Datos de los correos (se envían después del COMMIT).
        const datosCorreos = await this.datosCorreos(manager, {
          vuelo: {
            codigoVuelo: codigo,
            origen: v.origen,
            destino: v.destino,
            salida: textoSalida(salidaOrigen),
            motivo,
          },
          reservas,
          plazo,
          sinVentana,
          canceladas: canceladas[0],
          anulados,
        });

        const resultado: ResultadoFuerzaMayorDto = {
          codigo,
          estado: EstadoVuelo.CANCELADO,
          version: bloqueado.version + 1,
          motivo,
          tituloNoticia: tituloNoticiaCancelacion(codigo),
          sinVentana,
          compradoresAvisados: new Set(reservas.map((r) => r.idCliente)).size,
          reservasPendientes: sinVentana ? 0 : reservas.length,
          reservasReembolsadas: reembolso.reservas,
          tiquetesReembolsados: reembolso.tiquetes,
          totalReembolsado: reembolso.total,
          reservasSinPagarCanceladas: canceladas[1],
          promocionesDesactivadas: promociones[1],
        };
        return { resultado, correos: armarCorreosCancelacion(datosCorreos) };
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

  private async cargarVuelo(
    manager: EntityManager,
    codigo: number,
  ): Promise<VueloCancelado> {
    const filas: FilaVuelo[] = await manager.query(
      `SELECT v.codigo_vuelo, v.tipo, v.estado, v.salida, v.version,
              o.nombre AS origen, o.zona_horaria AS zona_origen, d.nombre AS destino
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
      origen: f.origen,
      zonaOrigen: f.zona_origen,
      destino: f.destino,
    };
  }

  /** Reúne los correos y nombres que necesitan los mensajes de E8 y V11. */
  private async datosCorreos(
    manager: EntityManager,
    entrada: {
      vuelo: DatosCorreosCancelacion['vuelo'];
      reservas: ReservaCargada[];
      plazo: Date;
      sinVentana: boolean;
      canceladas: { codigo_reserva: string; id_cliente: string }[];
      /** `id_tiquete` cuyo check-in se anuló (CK11). */
      anulados: Set<string>;
    },
  ): Promise<DatosCorreosCancelacion> {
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
    const conComprador = entrada.reservas.filter(
      (r) => (correoComprador.get(r.idCliente) ?? '') !== '',
    );
    /** Lo que cambia en los correos de una reserva cuyo check-in se anuló (CK11). */
    const pasabordos = (r: ReservaCargada) => {
      const deLaReserva = r.tiquetes.filter((t) =>
        entrada.anulados.has(t.idTiquete),
      );
      return {
        pasabordoAnulado: deLaReserva.length > 0,
        correosPasabordoAnulado: deLaReserva.map(
          (t) => correoViajero.get(t.idViajero) ?? '',
        ),
      };
    };
    const base = this.config
      .getOrThrow<string>('FRONTEND_URL')
      .replace(/\/+$/, '');

    return {
      vuelo: entrada.vuelo,
      urlBase: base,
      pendientes: entrada.sinVentana
        ? []
        : conComprador.map((r) => ({
            idReserva: r.idReserva,
            codigoReserva: r.codigoReserva,
            correoComprador: correoComprador.get(r.idCliente)!,
            plazo: entrada.plazo,
            ...pasabordos(r),
            viajeros: r.tiquetes.map((t) => ({
              viajero: `${t.viajero.nombres} ${t.viajero.apellidos}`,
              clase: t.clase,
              correo: correoViajero.get(t.idViajero) ?? '',
            })),
          })),
      reembolsadas: entrada.sinVentana
        ? conComprador.flatMap((r) => {
            const tarjeta = r.tiquetes[0]?.tarjeta;
            if (!tarjeta) {
              return [];
            }
            return [
              {
                codigoReserva: r.codigoReserva,
                correoComprador: correoComprador.get(r.idCliente)!,
                monto: r.tiquetes
                  .reduce((s, t) => s + BigInt(t.precioPagado), 0n)
                  .toString(),
                tarjeta: { tipo: tarjeta.tipo, ultimos4: tarjeta.ultimos4 },
                correosViajeros: r.tiquetes.map(
                  (t) => correoViajero.get(t.idViajero) ?? '',
                ),
                ...pasabordos(r),
              },
            ];
          })
        : [],
      sinPago: entrada.canceladas
        .map((c) => ({
          codigoReserva: c.codigo_reserva,
          correoComprador: correoComprador.get(c.id_cliente) ?? '',
        }))
        .filter((c) => c.correoComprador !== ''),
    };
  }
}
