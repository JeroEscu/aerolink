import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { Genero } from '../common/enums/genero.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { CorreoService } from '../correo/correo.service';
import { plantillaReservaConfirmada } from '../correo/plantillas/reserva-confirmada';
import { esMenor } from '../finanzas/dominio/reglas-billetera';
import { MAX_TIQUETES_POR_CLIENTE_Y_VUELO } from '../vuelos/constantes-vuelos';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import { CUENTA_COMO_VENTA } from '../vuelos/dominio/cupos';
import { sumarDigitos } from '../vuelos/dominio/lote-fuerza-mayor';
import { siguienteCodigoReserva } from './codigo-reserva';
import {
  abiertoAVenta,
  claveDocumento,
  documentosRepetidos,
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
  FilaVueloReserva,
  aVueloReservaDto,
  consultarVuelosReserva,
} from './vuelo-reserva';

export const MENSAJE_MENOR_DE_EDAD_RESERVAR =
  'Debes ser mayor de edad para reservar.';
export const MENSAJE_DOCUMENTO_REPETIDO =
  'Este documento ya está en otro viajero de esta reserva.';
export const MENSAJE_DOCUMENTO_CON_TIQUETE =
  'Este documento ya tiene un tiquete en este vuelo';
export const MENSAJE_SIN_ADULTO =
  'Debe viajar al menos una persona mayor de edad.';
export const MENSAJE_REGLAS_VIAJEROS =
  'Revisa los viajeros: no cumplen las reglas de la reserva.';

const NOMBRE_CLASE: Record<Clase, string> = {
  [Clase.ECONOMICA]: 'Económica',
  [Clase.PRIMERA]: 'Primera',
};

export const mensajeVueloNoDisponible = (codigo: number) =>
  `El vuelo ${codigo} ya no está a la venta. Elige otro vuelo con «Cambiar vuelo».`;

export const mensajeCupoInsuficiente = (
  codigo: number,
  cantidad: number,
  clase: Clase,
) =>
  `El vuelo ${codigo} ya no tiene ${cantidad} ${cantidad === 1 ? 'cupo' : 'cupos'} en clase ${NOMBRE_CLASE[clase]}.`;

export const mensajeLimiteTiquetes = (codigo: number, reservados: number) => {
  const quedan = tiquetesDisponiblesParaReservar(reservados);
  if (quedan === 0) {
    return `No puedes reservar más tiquetes en el vuelo ${codigo}.`;
  }
  return `Superas el límite de ${MAX_TIQUETES_POR_CLIENTE_Y_VUELO} tiquetes. Ya tienes ${reservados} ${reservados === 1 ? 'tiquete reservado' : 'tiquetes reservados'} en el vuelo ${codigo}. Solo puedes reservar ${quedan} más.`;
};

export const mensajePrecioCambiado = (codigo: number) =>
  `El precio del vuelo ${codigo} cambió. Revisa el total nuevo antes de confirmar.`;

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
    await this.exigirMayorDeEdad(manager, idCliente);
    const ahora = await this.ahoraDeLaBase(manager);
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
    this.exigirSinRepetidos(dto.viajeros);
    const manager = this.dataSource.manager;
    const errores: ErrorCampo[] = [];
    const conTiquete = await this.indicesConTiquete(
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
      throw this.reglasViajeros(errores);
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
    this.exigirSinRepetidos(dto.viajeros);
    if (!hayAdulto(dto.viajeros, new Date())) {
      throw this.reglasViajeros([
        { campo: 'viajeros', mensaje: MENSAJE_SIN_ADULTO },
      ]);
    }
    await this.exigirMayorDeEdad(this.dataSource.manager, idCliente);

    const { reservas, correoComprador } = await this.dataSource.transaction(
      async (manager) => {
        const ahora = await this.ahoraDeLaBase(manager);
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
          const conTiquete = await this.indicesConTiquete(
            manager,
            [pedido.codigo],
            dto.viajeros,
          );
          const repetidos = conTiquete.get(pedido.codigo) ?? [];
          if (repetidos.length > 0) {
            throw this.reglasViajeros(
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
            vencimiento: new Date(r.fechaVencimiento),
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
    const fila = filas.get(codigo);
    if (
      !fila ||
      !abiertoAVenta(
        { estado: fila.estado, tipo: fila.tipo, salida: new Date(fila.salida) },
        ahora,
      )
    ) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.VUELO_NO_DISPONIBLE,
        mensajeVueloNoDisponible(codigo),
      );
    }
    const cupos = await this.disponibilidad.cuposDisponibles(codigo, manager);
    if (cupos[clase] < pasajeros) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.CUPO_INSUFICIENTE,
        mensajeCupoInsuficiente(codigo, pasajeros, clase),
      );
    }
    const [{ n }]: { n: number }[] = await manager.query(
      `SELECT count(*)::int AS n
       FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.id_cliente = $1 AND r.codigo_vuelo = $2
         AND r.estado = 'RESERVADA' AND r.fecha_vencimiento > now()`,
      [idCliente, codigo],
    );
    if (pasajeros > tiquetesDisponiblesParaReservar(n)) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.LIMITE_TIQUETES,
        mensajeLimiteTiquetes(codigo, n),
      );
    }
    return fila;
  }

  /**
   * J4: índices de los viajeros cuyo documento (tipo y número) ya tiene un
   * tiquete que cuenta como venta en cada vuelo, de cualquier cliente. No dice
   * de quién es.
   */
  private async indicesConTiquete(
    manager: EntityManager,
    codigosVuelo: number[],
    viajeros: ViajeroDto[],
  ): Promise<Map<number, number[]>> {
    const filas: { codigo_vuelo: number; tipo: string; documento: string }[] =
      await manager.query(
        `SELECT DISTINCT r.codigo_vuelo, d.tipo, d.documento
         FROM unnest($2::text[], $3::text[]) AS d(tipo, documento)
         JOIN viajero vj ON vj.tipo_documento = d.tipo AND vj.documento = d.documento
         JOIN tiquete t ON t.id_viajero = vj.id_viajero
         JOIN reserva r ON r.id_reserva = t.id_reserva
         WHERE r.codigo_vuelo = ANY($1) AND ${CUENTA_COMO_VENTA('r')}`,
        [
          codigosVuelo,
          viajeros.map((v) => v.tipoDocumento),
          viajeros.map((v) => v.documento),
        ],
      );
    const claves = viajeros.map(claveDocumento);
    const porVuelo = new Map<number, number[]>();
    for (const f of filas) {
      const clave = claveDocumento({
        tipoDocumento: f.tipo,
        documento: f.documento,
      });
      const indices = porVuelo.get(f.codigo_vuelo) ?? [];
      claves.forEach((c, i) => {
        if (c === clave) {
          indices.push(i);
        }
      });
      porVuelo.set(f.codigo_vuelo, indices);
    }
    return porVuelo;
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
    const precio = precioDe(fila, clase);
    for (const v of viajeros) {
      const [{ id_viajero }]: { id_viajero: string }[] = await manager.query(
        `INSERT INTO viajero (tipo_documento, documento, nombres, apellidos, fecha_nacimiento,
                              genero, genero_otro, telefono, correo, nombre_contacto,
                              telefono_contacto, id_cliente)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
                 (SELECT c.id_cliente FROM usuario u
                  JOIN cliente c ON c.id_cliente = u.id_usuario
                  WHERE u.tipo = 'CLIENTE' AND u.tipo_documento = $12 AND u.dni = $13))
         RETURNING id_viajero`,
        [
          v.tipoDocumento,
          v.documento,
          v.nombres,
          v.apellidos,
          v.fechaNacimiento,
          v.genero,
          v.genero === Genero.OTRO ? (v.generoOtro ?? null) : null,
          v.telefono,
          v.correo,
          v.nombreContacto,
          v.telefonoContacto,
          // Parámetros aparte para la búsqueda del cliente: Postgres no admite un tipo distinto para $1 y $2.
          v.tipoDocumento,
          v.documento,
        ],
      );
      await manager.query(
        `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
         VALUES ($1, $2, $3, $4, $5)`,
        [id_reserva, id_viajero, clase, precio, fila.promocion ?? 0],
      );
    }
    return id_reserva;
  }

  /** El documento no se repite dentro de la reserva (X13): 400 en el viajero repetido. */
  private exigirSinRepetidos(viajeros: ViajeroDto[]): void {
    const repetidos = documentosRepetidos(viajeros);
    if (repetidos.length > 0) {
      throw new ErrorApi(
        400,
        CODIGOS_ERROR.VALIDACION,
        MENSAJE_VALIDACION,
        repetidos.map((i) => ({
          campo: `viajeros.${i}.documento`,
          mensaje: MENSAJE_DOCUMENTO_REPETIDO,
        })),
      );
    }
  }

  private reglasViajeros(errores: ErrorCampo[]): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.REGLAS_VIAJEROS,
      MENSAJE_REGLAS_VIAJEROS,
      errores,
    );
  }

  /** Solo un cliente mayor de edad reserva (J5, O4). */
  private async exigirMayorDeEdad(
    manager: EntityManager,
    idCliente: string,
  ): Promise<void> {
    const filas: { fecha_nacimiento: string }[] = await manager.query(
      `SELECT fecha_nacimiento::text AS fecha_nacimiento
       FROM usuario WHERE id_usuario = $1`,
      [idCliente],
    );
    if (esMenor(filas[0].fecha_nacimiento)) {
      throw new ErrorApi(
        403,
        CODIGOS_ERROR.MENOR_DE_EDAD,
        MENSAJE_MENOR_DE_EDAD_RESERVAR,
      );
    }
  }

  /** Un solo «ahora», el de la base, para toda la operación (riesgo 4). */
  private async ahoraDeLaBase(manager: EntityManager): Promise<Date> {
    const [{ ahora }]: { ahora: Date }[] = await manager.query(
      `SELECT now() AS ahora`,
    );
    return new Date(ahora);
  }
}

/** Precio por tiquete de la clase, con la promoción vigente. */
function precioDe(fila: FilaVueloReserva, clase: Clase): string {
  return clase === Clase.ECONOMICA
    ? fila.precio_economica
    : fila.precio_primera;
}
