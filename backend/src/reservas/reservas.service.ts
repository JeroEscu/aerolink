import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { CorreoService } from '../correo/correo.service';
import { plantillaReservaConfirmada } from '../correo/plantillas/reserva-confirmada';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import { sumarDigitos } from '../vuelos/dominio/lote-fuerza-mayor';
import { siguienteCodigoReserva } from './codigo-reserva';
import {
  hayAdulto,
  subtotal,
  tiquetesDisponiblesParaReservar,
  vencimientoReserva,
} from './dominio/reglas-reserva';
import { ConfirmarReservaDto } from './dto/confirmar-reserva.dto';
import { CotizacionDto } from './dto/cotizacion.dto';
import { CotizarReservaDto } from './dto/cotizar-reserva.dto';
import { ReservasCreadasDto } from './dto/reserva.dto';
import { ValidarViajerosDto } from './dto/validar-viajeros.dto';
import { ViajeroDto } from './dto/viajero.dto';
import { MisViajesService } from './mis-viajes.service';
import {
  MENSAJE_DOCUMENTO_CON_TIQUETE,
  MENSAJE_SIN_ADULTO,
  ahoraDeLaBase,
  comprobarVenta,
  documentosConTiquete,
  exigirAdulto,
  exigirMayorDeEdad,
  exigirSinRepetidos,
  insertarViajerosYTiquetes,
  mensajeLimiteTiquetes,
  mensajePrecioCambiado,
  precioDe,
  reglasViajeros,
  tiquetesReservadosVigentes,
} from './operaciones-reserva';
import {
  FilaVueloReserva,
  aVueloReservaDto,
  consultarVuelosReserva,
} from './vuelo-reserva';

// Las reglas y mensajes viven en `operaciones-reserva`; se reexportan para no cambiar los imports existentes.
export {
  MENSAJE_DOCUMENTO_CON_TIQUETE,
  MENSAJE_DOCUMENTO_REPETIDO,
  MENSAJE_REGLAS_VIAJEROS,
  MENSAJE_SIN_ADULTO,
  mensajeCupoInsuficiente,
  mensajeLimiteTiquetes,
  mensajePrecioCambiado,
  mensajeVueloNoDisponible,
} from './operaciones-reserva';

export const MENSAJE_MENOR_DE_EDAD_RESERVAR =
  'Debes ser mayor de edad para reservar.';

/**
 * Reservar tiquetes (HU-15, CU-17): cotizar, validar viajeros y confirmar.
 *
 * Confirmar es una sola transacción (BD-6): bloquea los vuelos por código
 * ascendente (X16) y, con las filas bloqueadas, revalida venta, cupos, J3, J4 y
 * precio antes de crear nada. El bloqueo del vuelo serializa a todos los que
 * reservan ese vuelo, así J3 (el mismo cliente) y J4 (cualquiera) no se cruzan.
 */
@Injectable()
export class ReservasService {
  private readonly logger = new Logger(ReservasService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly misViajes: MisViajesService,
    private readonly correo: CorreoService,
  ) {}

  /**
   * Comprueba sin bloquear qué costaría reservar (R1.6): edad, y por vuelo en el
   * orden de la petición, venta abierta, cupos de la clase y J3. El primer
   * error corta.
   */
  async cotizar(
    idCliente: string,
    dto: CotizarReservaDto,
  ): Promise<CotizacionDto> {
    const manager = this.dataSource.manager;
    await exigirMayorDeEdad(manager, idCliente, MENSAJE_MENOR_DE_EDAD_RESERVAR);
    const ahora = await ahoraDeLaBase(manager);
    const filas = await consultarVuelosReserva(
      manager,
      dto.vuelos.map((v) => v.codigo),
    );
    const vuelos: CotizacionDto['vuelos'] = [];
    for (const pedido of dto.vuelos) {
      const fila = await this.comprobarVuelo(
        manager,
        idCliente,
        filas,
        pedido.codigo,
        pedido.clase,
        dto.pasajeros,
        ahora,
      );
      const precio = precioDe(fila, pedido.clase);
      vuelos.push({
        ...aVueloReservaDto(fila),
        clase: pedido.clase,
        precioTiquete: precio,
        porcentajeDescuento: fila.promocion ?? 0,
        subtotal: subtotal(precio, dto.pasajeros),
        vencimientoEstimado: vencimientoReserva(
          ahora,
          new Date(fila.salida),
          fila.tipo,
        ).toISOString(),
      });
    }
    return { vuelos, total: sumarDigitos(vuelos.map((v) => v.subtotal)) };
  }

  /**
   * Valida los viajeros (N8, R2): documento repetido dentro de la reserva (400),
   * y J4 y la falta de un adulto (409 `REGLAS_VIAJEROS`, ambos a la vez).
   */
  async validarViajeros(dto: ValidarViajerosDto): Promise<void> {
    exigirSinRepetidos(dto.viajeros);
    const manager = this.dataSource.manager;
    const errores: ErrorCampo[] = [];
    const conTiquete = await documentosConTiquete(
      manager,
      dto.vuelos,
      dto.viajeros,
    );
    for (const i of [...new Set([...conTiquete.values()].flat())].sort(
      (a, b) => a - b,
    )) {
      errores.push({
        campo: `viajeros.${i}.documento`,
        mensaje: MENSAJE_DOCUMENTO_CON_TIQUETE,
      });
    }
    if (!hayAdulto(dto.viajeros, new Date())) {
      errores.push({ campo: 'viajeros', mensaje: MENSAJE_SIN_ADULTO });
    }
    if (errores.length > 0) {
      throw reglasViajeros(errores);
    }
  }

  /**
   * Confirma la reserva (R3): una reserva RESERVADA por vuelo, o ninguna. El
   * correo sale después del commit y nunca hace fallar la reserva (J9).
   */
  async confirmar(
    idCliente: string,
    dto: ConfirmarReservaDto,
  ): Promise<ReservasCreadasDto> {
    // Sin tocar la base: repetidos y adulto. Luego la edad del cliente.
    exigirSinRepetidos(dto.viajeros);
    exigirAdulto(dto.viajeros);
    await exigirMayorDeEdad(
      this.dataSource.manager,
      idCliente,
      MENSAJE_MENOR_DE_EDAD_RESERVAR,
    );

    const { reservas, correoComprador } = await this.dataSource.transaction(
      async (manager) => {
        const ahora = await ahoraDeLaBase(manager);
        const codigos = dto.vuelos.map((v) => v.codigo);
        // BD-6, X16: vuelos bloqueados por código ascendente antes de leer o escribir.
        await this.disponibilidad.bloquearVuelos(manager, codigos);
        const filas = await consultarVuelosReserva(manager, codigos);

        for (const pedido of dto.vuelos) {
          const fila = await this.comprobarVuelo(
            manager,
            idCliente,
            filas,
            pedido.codigo,
            pedido.clase,
            dto.viajeros.length,
            ahora,
          );
          const conTiquete = await documentosConTiquete(
            manager,
            [pedido.codigo],
            dto.viajeros,
          );
          const repetidos = conTiquete.get(pedido.codigo) ?? [];
          if (repetidos.length > 0) {
            throw reglasViajeros(
              repetidos.map((i) => ({
                campo: `viajeros.${i}.documento`,
                mensaje: MENSAJE_DOCUMENTO_CON_TIQUETE,
              })),
            );
          }
          if (
            BigInt(precioDe(fila, pedido.clase)) !==
            BigInt(pedido.precioTiquete)
          ) {
            throw new ErrorApi(
              409,
              CODIGOS_ERROR.PRECIO_CAMBIADO,
              mensajePrecioCambiado(pedido.codigo),
            );
          }
        }

        const ids: string[] = [];
        for (const pedido of dto.vuelos) {
          const fila = filas.get(pedido.codigo) as FilaVueloReserva;
          ids.push(
            await this.crearReserva(
              manager,
              idCliente,
              ahora,
              fila,
              pedido.clase,
              dto.viajeros,
            ),
          );
        }
        const reservas = [];
        for (const id of ids) {
          reservas.push(await this.misViajes.detalle(idCliente, id, manager));
        }
        const [usuario]: { correo: string }[] = await manager.query(
          `SELECT correo FROM usuario WHERE id_usuario = $1`,
          [idCliente],
        );
        return { reservas, correoComprador: usuario.correo };
      },
    );

    // La reserva ya está confirmada: un fallo del correo no la deshace (J9).
    for (const r of reservas) {
      try {
        this.correo.enviar({
          para: correoComprador,
          ...plantillaReservaConfirmada({
            codigo: r.codigo,
            vuelo: r.vuelo,
            clase: r.clase,
            pasajeros: r.viajeros.map((v) => `${v.nombres} ${v.apellidos}`),
            total: r.total,
            vencimiento: new Date(r.fechaVencimiento as string),
          }),
        });
      } catch {
        this.logger.error('No se pudo enviar el correo de una reserva.');
      }
    }
    return { reservas };
  }

  /** El vuelo existe y está a la venta, tiene cupos en la clase y no rompe J3. */
  private async comprobarVuelo(
    manager: EntityManager,
    idCliente: string,
    filas: Map<number, FilaVueloReserva>,
    codigo: number,
    clase: Clase,
    pasajeros: number,
    ahora: Date,
  ): Promise<FilaVueloReserva> {
    const fila = await comprobarVenta(
      manager,
      filas,
      codigo,
      clase,
      pasajeros,
      ahora,
      this.disponibilidad,
    );
    const n = await tiquetesReservadosVigentes(manager, idCliente, codigo);
    if (pasajeros > tiquetesDisponiblesParaReservar(n)) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.LIMITE_TIQUETES,
        mensajeLimiteTiquetes(codigo, n),
      );
    }
    return fila;
  }

  /** Inserta la reserva, un viajero por tiquete (B2) y sus tiquetes con el precio congelado (J10, B5). */
  private async crearReserva(
    manager: EntityManager,
    idCliente: string,
    ahora: Date,
    fila: FilaVueloReserva,
    clase: Clase,
    viajeros: ViajeroDto[],
  ): Promise<string> {
    const codigo = await siguienteCodigoReserva(manager);
    const vencimiento = vencimientoReserva(
      ahora,
      new Date(fila.salida),
      fila.tipo,
    );
    const [{ id_reserva }]: { id_reserva: string }[] = await manager.query(
      `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, estado,
                            fecha_creacion, fecha_vencimiento)
       VALUES ($1, $2, $3, 'RESERVADA', $4, $5)
       RETURNING id_reserva`,
      [codigo, idCliente, fila.codigo_vuelo, ahora, vencimiento],
    );
    await insertarViajerosYTiquetes(
      manager,
      id_reserva,
      clase,
      precioDe(fila, clase),
      fila.promocion ?? 0,
      viajeros,
    );
    return id_reserva;
  }
}
