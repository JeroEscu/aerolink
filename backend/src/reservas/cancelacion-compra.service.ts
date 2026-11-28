import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { anularCheckinYLiberarSillas } from '../check-in/dominio/anulacion-checkin';
import { CorreoService } from '../correo/correo.service';
import { plantillaCompraCancelada } from '../correo/plantillas/compra-cancelada';
import { bloquearTarjetas } from '../finanzas/dominio/bloqueo-tarjetas';
import { encadenarSaldos } from '../finanzas/dominio/saldos';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import { estadoEfectivo } from '../vuelos/dominio/estado-efectivo';
import { sumarDigitos } from '../vuelos/dominio/solucion-reserva';
import { destinatariosCompra } from './dominio/destinatarios-correo';
import {
  compraCancelable,
  MENSAJE_COMPRA_VUELO_NO_PROGRAMADO,
  mensajeCompraNoCancelablePorHora,
  PREFIJO_COMPRA_NO_CANCELABLE,
  mensajeCompraYaCancelada,
} from './dominio/reglas-reserva';
import { CompraCanceladaDto } from './dto/compra.dto';
import { ReservaDto } from './dto/reserva.dto';
import {
  MENSAJE_RESERVA_NO_ENCONTRADA,
  MisViajesService,
} from './mis-viajes.service';
import { ahoraDeLaBase } from './operaciones-reserva';
import { tarjetaDeCompra } from './tarjeta-de-compra';

interface Cancelada {
  tipo: 'CANCELADA';
  compra: ReservaDto;
  reintegro: CompraCanceladaDto['reintegro'];
  correoComprador: string;
  correosViajeros: string[];
  /** La cancelación anuló algún check-in confirmado (CK11): línea en el correo del comprador. */
  pasabordoAnulado: boolean;
  /** Correos de los viajeros cuyo check-in se anuló. */
  correosPasabordoAnulado: string[];
}

type Resultado = Cancelada | { tipo: 'NO_CANCELABLE'; mensaje: string };

/**
 * Cancelar una compra (HU-18, CU-21, L1 a L3): la compra completa, con el 100 %
 * de reintegro a la tarjeta del PAGO. Una sola transacción (BD-6) que bloquea en
 * el orden de la regla única (X16): vuelo, luego la reserva y luego la tarjeta.
 * Los errores de negocio se devuelven como resultado y se lanzan fuera de la
 * transacción; los correos salen después del COMMIT (F1).
 */
@Injectable()
export class CancelacionCompraService {
  private readonly logger = new Logger(CancelacionCompraService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly misViajes: MisViajesService,
    private readonly correo: CorreoService,
  ) {}

  /**
   * @throws ErrorApi 404 `NO_ENCONTRADO` si es ajena, inexistente o no es una compra.
   * @throws ErrorApi 409 `COMPRA_NO_CANCELABLE` si faltan 1 hora o menos, el vuelo
   *   se canceló o ya salió, o la compra ya estaba cancelada.
   * @throws ErrorApi 409 `CONFLICTO` si no se halla la tarjeta del PAGO.
   */
  async cancelar(
    idCliente: string,
    idReserva: string,
  ): Promise<CompraCanceladaDto> {
    const resultado = await this.dataSource.transaction(
      async (manager): Promise<Resultado> => {
        // Su vuelo y su dueño no cambian: se lee sin bloquear para saber qué vuelo bloquear.
        const previas: { codigo_vuelo: number }[] = await manager.query(
          `SELECT codigo_vuelo FROM reserva
           WHERE id_reserva = $1 AND id_cliente = $2
             AND fecha_pago IS NOT NULL AND estado IN ('PAGADA', 'CANCELADA')`,
          [idReserva, idCliente],
        );
        if (previas.length === 0) {
          throw this.noEncontrada();
        }
        const vuelo = await this.disponibilidad.bloquearVuelo(
          manager,
          previas[0].codigo_vuelo,
        );
        const ahora = await ahoraDeLaBase(manager);
        const filas: { codigo_reserva: string; estado: string }[] =
          await manager.query(
            `SELECT codigo_reserva, estado FROM reserva
             WHERE id_reserva = $1 AND id_cliente = $2
               AND fecha_pago IS NOT NULL AND estado IN ('PAGADA', 'CANCELADA')
             FOR UPDATE`,
            [idReserva, idCliente],
          );
        if (filas.length === 0) {
          throw this.noEncontrada();
        }
        const { codigo_reserva: codigo, estado } = filas[0];
        if (estado === 'CANCELADA') {
          return {
            tipo: 'NO_CANCELABLE',
            mensaje: mensajeCompraYaCancelada(codigo),
          };
        }
        const salida = new Date(vuelo.salida);
        const efectivo = estadoEfectivo(
          { estado: vuelo.estado, salida },
          ahora,
        );
        if (efectivo !== EstadoVuelo.PROGRAMADO) {
          return {
            tipo: 'NO_CANCELABLE',
            mensaje: MENSAJE_COMPRA_VUELO_NO_PROGRAMADO,
          };
        }
        if (!compraCancelable(salida, ahora)) {
          const [origen]: { nombre: string; zona_horaria: string }[] =
            await manager.query(
              `SELECT c.nombre, c.zona_horaria FROM vuelo v
               JOIN ciudad c ON c.id_ciudad = v.id_ciudad_origen
               WHERE v.codigo_vuelo = $1`,
              [vuelo.codigoVuelo],
            );
          return {
            tipo: 'NO_CANCELABLE',
            mensaje: `${PREFIJO_COMPRA_NO_CANCELABLE} ${mensajeCompraNoCancelablePorHora(
              salida,
              origen.zona_horaria,
              origen.nombre,
              ahora,
            )}`,
          };
        }

        // Después de la reserva y antes de la tarjeta: se anula el check-in y se
        // liberan las sillas (CK10, BD-6: vuelos, reservas, sillas, tarjetas).
        const anulados = new Set(
          await anularCheckinYLiberarSillas(manager, [idReserva]),
        );

        const tiquetes: { id_tiquete: string; precio: string }[] =
          await manager.query(
            `SELECT id_tiquete, trunc(precio_pagado)::text AS precio
             FROM tiquete WHERE id_reserva = $1 ORDER BY id_tiquete`,
            [idReserva],
          );
        const monto = sumarDigitos(tiquetes.map((t) => t.precio));
        const tarjeta = await tarjetaDeCompra(
          manager,
          tiquetes.map((t) => t.id_tiquete),
        );
        if (!tarjeta) {
          throw this.sinTarjeta();
        }
        // Después del vuelo y de la reserva, la tarjeta (X16).
        const saldos = await bloquearTarjetas(manager, [tarjeta.idTarjeta]);
        const saldo = saldos.get(tarjeta.idTarjeta);
        if (saldo === undefined) {
          throw this.sinTarjeta();
        }
        const [posterior] = encadenarSaldos(saldo, [monto]);
        await manager.query(
          `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior)
           VALUES ($1, $2, 'REINTEGRO', $3, $4)`,
          [tarjeta.idTarjeta, idReserva, monto, posterior],
        );
        await manager.query(
          `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
          [tarjeta.idTarjeta, posterior],
        );
        await manager.query(
          `UPDATE reserva SET estado = 'CANCELADA', fecha_cancelacion = now()
           WHERE id_reserva = $1`,
          [idReserva],
        );

        const correos: { id_tiquete: string; correo: string }[] =
          await manager.query(
            `SELECT t.id_tiquete, vj.correo FROM tiquete t JOIN viajero vj ON vj.id_viajero = t.id_viajero
           WHERE t.id_reserva = $1`,
            [idReserva],
          );
        const [usuario]: { correo: string }[] = await manager.query(
          `SELECT correo FROM usuario WHERE id_usuario = $1`,
          [idCliente],
        );
        return {
          tipo: 'CANCELADA',
          compra: await this.misViajes.detalle(idCliente, idReserva, manager),
          reintegro: {
            monto,
            tarjeta: { tipo: tarjeta.tipo, ultimos4: tarjeta.ultimos4 },
          },
          correoComprador: usuario.correo,
          correosViajeros: correos.map((c) => c.correo),
          pasabordoAnulado: anulados.size > 0,
          correosPasabordoAnulado: correos
            .filter((c) => anulados.has(c.id_tiquete))
            .map((c) => c.correo),
        };
      },
    );

    if (resultado.tipo === 'NO_CANCELABLE') {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.COMPRA_NO_CANCELABLE,
        resultado.mensaje,
      );
    }
    this.enviarCorreos(resultado);
    return { compra: resultado.compra, reintegro: resultado.reintegro };
  }

  /**
   * L3, F1: un correo al comprador (con monto y tarjeta) y uno a cada viajero
   * (sin ellos), una dirección una sola vez; los que tenían check-in confirmado
   * llevan además «Tu pasabordo quedó anulado» (CK11). Un fallo se registra sin datos
   * personales y no deshace la cancelación.
   */
  private enviarCorreos(r: Cancelada): void {
    const base = {
      codigo: r.compra.codigo,
      vuelo: r.compra.vuelo,
      pasajeros: r.compra.viajeros.map((v) => `${v.nombres} ${v.apellidos}`),
    };
    const { comprador, viajeros } = destinatariosCompra(
      r.correoComprador,
      r.correosViajeros,
    );
    const anulado = (correo: string) =>
      r.correosPasabordoAnulado.some(
        (c) => c.trim().toLowerCase() === correo.trim().toLowerCase(),
      );
    const destinos = [
      {
        para: comprador,
        reintegro: r.reintegro,
        pasabordoAnulado: r.pasabordoAnulado,
      },
      ...viajeros.map((para) => ({
        para,
        reintegro: undefined,
        pasabordoAnulado: anulado(para),
      })),
    ];
    for (const d of destinos) {
      try {
        this.correo.enviar({
          para: d.para,
          ...plantillaCompraCancelada({
            ...base,
            reintegro: d.reintegro,
            pasabordoAnulado: d.pasabordoAnulado,
          }),
        });
      } catch {
        this.logger.error('No se pudo enviar el correo de una cancelación.');
      }
    }
  }

  private noEncontrada(): ErrorApi {
    return new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_RESERVA_NO_ENCONTRADA,
    );
  }

  private sinTarjeta(): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.CONFLICTO,
      'No pudimos hallar la tarjeta del pago para reintegrar. No se canceló nada; intenta de nuevo más tarde.',
    );
  }
}
