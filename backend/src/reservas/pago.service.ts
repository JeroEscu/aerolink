import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { hoyEnColombia } from '../common/validaciones/fecha-nacimiento';
import { CorreoService } from '../correo/correo.service';
import { plantillaCompraConfirmada } from '../correo/plantillas/compra-confirmada';
import { bloquearTarjetas } from '../finanzas/dominio/bloqueo-tarjetas';
import { formatoPesos } from '../finanzas/dominio/formato-pesos';
import { ultimos4 } from '../finanzas/dominio/reglas-billetera';
import { encadenarSaldos } from '../finanzas/dominio/saldos';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import { fechaHoraColombia } from '../vuelos/dominio/hora-vuelo';
import { sumarDigitos } from '../vuelos/dominio/lote-fuerza-mayor';
import { siguienteCodigoReserva } from './codigo-reserva';
import { mensajeLimiteComprados } from './dominio/reglas-carrito';
import {
  abiertoAVenta,
  subtotal,
  tiquetesDisponiblesParaComprar,
} from './dominio/reglas-reserva';
import { CompraConfirmadaDto } from './dto/compra.dto';
import { PagarCarritoDto } from './dto/pagar-carrito.dto';
import { PagarDirectoDto } from './dto/pagar-directo.dto';
import { PagarReservasDto } from './dto/pagar-reservas.dto';
import { ReservaDto } from './dto/reserva.dto';
import { MENSAJE_ITEM_NO_ENCONTRADO } from './carrito.service';
import {
  MENSAJE_RESERVA_NO_ENCONTRADA,
  MisViajesService,
} from './mis-viajes.service';
import {
  MENSAJE_DOCUMENTO_CON_TIQUETE,
  ahoraDeLaBase,
  comprobarVenta,
  documentosConTiquete,
  exigirAdulto,
  exigirMayorDeEdad,
  exigirSinRepetidos,
  insertarViajerosYTiquetes,
  mensajePrecioCambiado,
  mensajeVueloNoDisponible,
  precioDe,
  reglasViajeros,
  tiquetesPagadosPorVuelo,
} from './operaciones-reserva';
import { ViajeroDto } from './dto/viajero.dto';
import { FilaVueloReserva, consultarVuelosReserva } from './vuelo-reserva';

export const MENSAJE_MENOR_DE_EDAD_PAGAR =
  'Debes ser mayor de edad para pagar.';
export const MENSAJE_TARJETA_NO_ENCONTRADA_PAGO = 'No se encontró la tarjeta.';
export const MENSAJE_ITEM_PAGO_AUSENTE =
  'Uno de los vuelos ya no está en tu carrito.';

const NOMBRE_TIPO_TARJETA = { CREDITO: 'Crédito', DEBITO: 'Débito' } as const;

export const mensajeReservaNoPagable = (codigo: string) =>
  `La reserva ${codigo} ya no se puede pagar.`;

export const mensajeReservaVencidaPago = (
  codigo: string,
  vencimiento: Date,
) => {
  const [fecha, hora] = fechaHoraColombia(vencimiento).split(' ');
  return `La reserva ${codigo} ya venció. Superó su plazo de pago (${fecha} a las ${hora}).`;
};

export const mensajeSaldoInsuficiente = (
  tipo: 'CREDITO' | 'DEBITO',
  ultimos: string,
  falta: string,
) =>
  `Tu saldo no alcanza. Con ${NOMBRE_TIPO_TARJETA[tipo]} •••• ${ultimos} te faltan $ ${formatoPesos(falta)} para pagar.`;

export const mensajeTarjetaVencida = (ultimos: string) =>
  `La tarjeta •••• ${ultimos} está vencida. Elige otra tarjeta.`;

export const mensajeItemYaNoEsta = (codigo: number) =>
  `El vuelo ${codigo} ya no está en tu carrito.`;

/** Una reserva que se paga: un vuelo y su monto. */
interface LineaPago {
  codigoVuelo: number;
  /** Total de la reserva, dígitos enteros. */
  total: string;
  /** Datos propios de cada origen para escribir. */
  datos: unknown;
}

interface Preparacion {
  /** Vuelos que se bloquean (BD-6). */
  codigos: number[];
  /** Bloquea las filas `reserva` si las hay y revalida todo menos la tarjeta. Devuelve las líneas en orden ascendente de código de vuelo. */
  validar: (manager: EntityManager, ahora: Date) => Promise<LineaPago[]>;
  /** Deja la reserva PAGADA (estado, viajeros y tiquetes) y devuelve su id. */
  escribir: (
    manager: EntityManager,
    ahora: Date,
    linea: LineaPago,
  ) => Promise<string>;
}

interface FilaBloqueada {
  id_reserva: string;
  codigo_reserva: string | null;
  codigo_vuelo: number;
  estado: string;
  clase: Clase | null;
  pasajeros: number | null;
  fecha_vencimiento: Date | null;
  vencida: boolean;
}

interface TarjetaPago {
  tipo: 'CREDITO' | 'DEBITO';
  numero: string;
  vencida: boolean;
}

/**
 * Pago de una compra (HU-17, K2, K4): desde el carrito, directo desde el resumen
 * o de reservas vigentes. Es una sola transacción, todo o nada (BD-6, X16), con
 * el orden de bloqueo vuelos (código ascendente) → filas `reserva` (id
 * ascendente) → tarjeta. Una sola tarjeta paga todo.
 */
@Injectable()
export class PagoService {
  private readonly logger = new Logger(PagoService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly misViajes: MisViajesService,
    private readonly correo: CorreoService,
  ) {}

  /** Paga ítems del carrito: cada uno pasa de EN_CARRITO a PAGADA en la misma fila (N5). */
  async pagarCarrito(
    idCliente: string,
    dto: PagarCarritoDto,
  ): Promise<CompraConfirmadaDto> {
    dto.items.forEach((item, k) =>
      exigirSinRepetidos(item.viajeros, `items.${k}.viajeros`),
    );
    dto.items.forEach((item, k) =>
      exigirAdulto(item.viajeros, `items.${k}.viajeros`),
    );
    await exigirMayorDeEdad(
      this.dataSource.manager,
      idCliente,
      MENSAJE_MENOR_DE_EDAD_PAGAR,
    );
    await this.exigirTarjetaPropia(idCliente, dto.idTarjeta);
    const ids = dto.items.map((i) => i.id);
    // Sin bloquear: solo para saber qué vuelos bloquear. Ajeno o inexistente: 404.
    const previas: { codigo_vuelo: number }[] =
      await this.dataSource.manager.query(
        `SELECT codigo_vuelo FROM reserva WHERE id_reserva = ANY($1) AND id_cliente = $2`,
        [ids, idCliente],
      );
    if (previas.length !== ids.length) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_ITEM_NO_ENCONTRADO,
      );
    }

    interface DatosItem {
      fila: FilaBloqueada;
      viajeros: ViajeroDto[];
      precio: string;
      k: number;
      vuelo: FilaVueloReserva;
    }
    return this.ejecutar(idCliente, dto.idTarjeta, {
      codigos: previas.map((p) => p.codigo_vuelo),
      validar: async (manager, ahora) => {
        const filas = await this.bloquearReservas(manager, idCliente, ids);
        const porId = new Map(filas.map((f) => [f.id_reserva, f]));
        for (const f of filas) {
          if (f.estado !== 'EN_CARRITO') {
            throw new ErrorApi(
              409,
              CODIGOS_ERROR.ITEM_NO_DISPONIBLE,
              mensajeItemYaNoEsta(f.codigo_vuelo),
            );
          }
        }
        const vuelos = await consultarVuelosReserva(
          manager,
          filas.map((f) => f.codigo_vuelo),
        );
        const pedidos = dto.items
          .map((item, k) => ({
            fila: porId.get(item.id) as FilaBloqueada,
            viajeros: item.viajeros,
            precio: item.precioTiquete,
            k,
          }))
          .sort((a, b) => a.fila.codigo_vuelo - b.fila.codigo_vuelo);
        const pagados = await tiquetesPagadosPorVuelo(
          manager,
          idCliente,
          pedidos.map((p) => p.fila.codigo_vuelo),
        );
        const lineas: LineaPago[] = [];
        for (const p of pedidos) {
          const { fila } = p;
          const pasajeros = fila.pasajeros as number;
          if (p.viajeros.length !== pasajeros) {
            throw new ErrorApi(
              400,
              CODIGOS_ERROR.VALIDACION,
              MENSAJE_VALIDACION,
              [
                {
                  campo: `items.${p.k}.viajeros`,
                  mensaje: `Registra ${pasajeros} ${pasajeros === 1 ? 'viajero' : 'viajeros'}, uno por pasajero.`,
                },
              ],
            );
          }
          const vuelo = await comprobarVenta(
            manager,
            vuelos,
            fila.codigo_vuelo,
            fila.clase as Clase,
            pasajeros,
            ahora,
            this.disponibilidad,
          );
          this.exigirLimite(
            fila.codigo_vuelo,
            pagados.get(fila.codigo_vuelo) ?? 0,
            pasajeros,
          );
          await this.exigirDocumentosLibres(
            manager,
            fila.codigo_vuelo,
            p.viajeros,
            `items.${p.k}.viajeros`,
          );
          this.exigirPrecio(vuelo, fila.clase as Clase, p.precio);
          lineas.push({
            codigoVuelo: fila.codigo_vuelo,
            total: subtotal(p.precio, pasajeros),
            datos: { ...p, vuelo } satisfies DatosItem,
          });
        }
        return lineas;
      },
      escribir: async (manager, ahora, linea) => {
        const { fila, viajeros, precio, vuelo } = linea.datos as DatosItem;
        const codigo = await siguienteCodigoReserva(manager);
        // Misma fila (N5): nace como compra en este instante.
        await manager.query(
          `UPDATE reserva
           SET estado = 'PAGADA', codigo_reserva = $2, fecha_creacion = $3, fecha_pago = $3,
               id_carrito = NULL, clase = NULL, cantidad_pasajeros = NULL
           WHERE id_reserva = $1`,
          [fila.id_reserva, codigo, ahora],
        );
        await insertarViajerosYTiquetes(
          manager,
          fila.id_reserva,
          fila.clase as Clase,
          precio,
          vuelo.promocion ?? 0,
          viajeros,
        );
        return fila.id_reserva;
      },
    });
  }

  /** Compra directa desde el resumen (N3): crea las reservas ya PAGADA, sin pasar por RESERVADA ni EN_CARRITO. */
  async pagarDirecto(
    idCliente: string,
    dto: PagarDirectoDto,
  ): Promise<CompraConfirmadaDto> {
    exigirSinRepetidos(dto.viajeros);
    exigirAdulto(dto.viajeros);
    await exigirMayorDeEdad(
      this.dataSource.manager,
      idCliente,
      MENSAJE_MENOR_DE_EDAD_PAGAR,
    );
    await this.exigirTarjetaPropia(idCliente, dto.idTarjeta);
    const pasajeros = dto.viajeros.length;
    const pedidos = [...dto.vuelos].sort((a, b) => a.codigo - b.codigo);

    return this.ejecutar(idCliente, dto.idTarjeta, {
      codigos: pedidos.map((p) => p.codigo),
      validar: async (manager, ahora) => {
        const vuelos = await consultarVuelosReserva(
          manager,
          pedidos.map((p) => p.codigo),
        );
        const pagados = await tiquetesPagadosPorVuelo(
          manager,
          idCliente,
          pedidos.map((p) => p.codigo),
        );
        const lineas: LineaPago[] = [];
        for (const p of pedidos) {
          const vuelo = await comprobarVenta(
            manager,
            vuelos,
            p.codigo,
            p.clase,
            pasajeros,
            ahora,
            this.disponibilidad,
          );
          this.exigirLimite(p.codigo, pagados.get(p.codigo) ?? 0, pasajeros);
          await this.exigirDocumentosLibres(
            manager,
            p.codigo,
            dto.viajeros,
            'viajeros',
          );
          this.exigirPrecio(vuelo, p.clase, p.precioTiquete);
          lineas.push({
            codigoVuelo: p.codigo,
            total: subtotal(p.precioTiquete, pasajeros),
            datos: { clase: p.clase, precio: p.precioTiquete, vuelo },
          });
        }
        return lineas;
      },
      escribir: async (manager, ahora, linea) => {
        const { clase, precio, vuelo } = linea.datos as {
          clase: Clase;
          precio: string;
          vuelo: FilaVueloReserva;
        };
        const codigo = await siguienteCodigoReserva(manager);
        const [{ id_reserva }]: { id_reserva: string }[] = await manager.query(
          `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, estado,
                                fecha_creacion, fecha_pago)
           VALUES ($1, $2, $3, 'PAGADA', $4, $4)
           RETURNING id_reserva`,
          [codigo, idCliente, linea.codigoVuelo, ahora],
        );
        await insertarViajerosYTiquetes(
          manager,
          id_reserva,
          clase,
          precio,
          vuelo.promocion ?? 0,
          dto.viajeros,
        );
        return id_reserva;
      },
    });
  }

  /** Paga reservas vigentes (Q3): conservan su código y se cobra su precio congelado, sin recalcular (J10). */
  async pagarReservas(
    idCliente: string,
    dto: PagarReservasDto,
  ): Promise<CompraConfirmadaDto> {
    await exigirMayorDeEdad(
      this.dataSource.manager,
      idCliente,
      MENSAJE_MENOR_DE_EDAD_PAGAR,
    );
    await this.exigirTarjetaPropia(idCliente, dto.idTarjeta);
    const previas: { codigo_vuelo: number }[] =
      await this.dataSource.manager.query(
        `SELECT codigo_vuelo FROM reserva
         WHERE id_reserva = ANY($1) AND id_cliente = $2 AND estado <> 'EN_CARRITO'`,
        [dto.reservas, idCliente],
      );
    if (previas.length !== dto.reservas.length) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_RESERVA_NO_ENCONTRADA,
      );
    }

    return this.ejecutar(idCliente, dto.idTarjeta, {
      codigos: previas.map((p) => p.codigo_vuelo),
      validar: async (manager, ahora) => {
        const filas = await this.bloquearReservas(
          manager,
          idCliente,
          dto.reservas,
        );
        for (const f of filas) {
          const codigo = f.codigo_reserva as string;
          if (
            f.estado === 'VENCIDA' ||
            (f.estado === 'RESERVADA' && f.vencida)
          ) {
            throw new ErrorApi(
              409,
              CODIGOS_ERROR.RESERVA_VENCIDA,
              mensajeReservaVencidaPago(
                codigo,
                new Date(f.fecha_vencimiento as Date),
              ),
            );
          }
          if (f.estado !== 'RESERVADA') {
            throw new ErrorApi(
              409,
              CODIGOS_ERROR.RESERVA_NO_PAGABLE,
              mensajeReservaNoPagable(codigo),
            );
          }
        }
        const totales: { id_reserva: string; total: string; n: number }[] =
          await manager.query(
            `SELECT id_reserva, trunc(sum(precio_pagado))::text AS total, count(*)::int AS n
             FROM tiquete WHERE id_reserva = ANY($1) GROUP BY id_reserva`,
            [dto.reservas],
          );
        const total = new Map(totales.map((t) => [t.id_reserva, t]));
        const ordenadas = [...filas].sort(
          (a, b) =>
            a.codigo_vuelo - b.codigo_vuelo ||
            a.id_reserva.localeCompare(b.id_reserva),
        );
        const vuelos = await consultarVuelosReserva(
          manager,
          ordenadas.map((f) => f.codigo_vuelo),
        );
        const pagados = await tiquetesPagadosPorVuelo(
          manager,
          idCliente,
          ordenadas.map((f) => f.codigo_vuelo),
        );
        const acumulados = new Map<number, number>();
        const lineas: LineaPago[] = [];
        for (const f of ordenadas) {
          const vuelo = vuelos.get(f.codigo_vuelo);
          if (
            !vuelo ||
            !abiertoAVenta(
              {
                estado: vuelo.estado,
                tipo: vuelo.tipo,
                salida: new Date(vuelo.salida),
              },
              ahora,
            )
          ) {
            throw new ErrorApi(
              409,
              CODIGOS_ERROR.VUELO_NO_DISPONIBLE,
              mensajeVueloNoDisponible(f.codigo_vuelo),
            );
          }
          const t = total.get(f.id_reserva) as { total: string; n: number };
          const nuevos = (acumulados.get(f.codigo_vuelo) ?? 0) + t.n;
          acumulados.set(f.codigo_vuelo, nuevos);
          this.exigirLimite(
            f.codigo_vuelo,
            pagados.get(f.codigo_vuelo) ?? 0,
            nuevos,
          );
          lineas.push({
            codigoVuelo: f.codigo_vuelo,
            total: t.total,
            datos: f,
          });
        }
        return lineas;
      },
      escribir: async (manager, ahora, linea) => {
        const fila = linea.datos as FilaBloqueada;
        await manager.query(
          `UPDATE reserva SET estado = 'PAGADA', fecha_pago = $2 WHERE id_reserva = $1`,
          [fila.id_reserva, ahora],
        );
        return fila.id_reserva;
      },
    });
  }

  /**
   * Pasos 1 a 7 del pago (plan §6). Los correos salen después del commit; un
   * fallo se registra sin datos personales y no deshace la compra (F1).
   */
  private async ejecutar(
    idCliente: string,
    idTarjeta: string,
    preparacion: Preparacion,
  ): Promise<CompraConfirmadaDto> {
    const resultado = await this.dataSource.transaction(async (manager) => {
      const ahora = await ahoraDeLaBase(manager);
      // BD-6, X16: primero los vuelos por código ascendente; luego (en `validar`) las filas reserva por id; al final la tarjeta.
      await this.disponibilidad.bloquearVuelos(manager, preparacion.codigos);
      const lineas = await preparacion.validar(manager, ahora);
      const total = sumarDigitos(lineas.map((l) => l.total));

      const saldos = await bloquearTarjetas(manager, [idTarjeta]);
      const saldo = saldos.get(idTarjeta);
      if (saldo === undefined) {
        throw this.tarjetaNoEncontrada();
      }
      const [tarjeta]: TarjetaPago[] = await manager.query(
        `SELECT tipo, numero, (fecha_vencimiento < $2::date) AS vencida
         FROM tarjeta_simulada WHERE id_tarjeta = $1`,
        [idTarjeta, hoyEnColombia()],
      );
      const ultimos = ultimos4(tarjeta.numero);
      if (tarjeta.vencida) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.TARJETA_VENCIDA,
          mensajeTarjetaVencida(ultimos),
        );
      }
      if (BigInt(saldo) < BigInt(total)) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.SALDO_INSUFICIENTE,
          mensajeSaldoInsuficiente(
            tarjeta.tipo,
            ultimos,
            (BigInt(total) - BigInt(saldo)).toString(),
          ),
        );
      }

      const ids: string[] = [];
      for (const linea of lineas) {
        ids.push(await preparacion.escribir(manager, ahora, linea));
      }
      const posteriores = encadenarSaldos(
        saldo,
        lineas.map((l) => `-${l.total}`),
      );
      for (const [i, linea] of lineas.entries()) {
        await manager.query(
          `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior)
           VALUES ($1, $2, 'PAGO', $3, $4)`,
          [idTarjeta, ids[i], linea.total, posteriores[i]],
        );
      }
      await manager.query(
        `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
        [idTarjeta, posteriores[posteriores.length - 1]],
      );

      const compras: ReservaDto[] = [];
      const correosViajeros = new Map<string, string[]>();
      for (const id of ids) {
        compras.push(await this.misViajes.detalle(idCliente, id, manager));
        const correos: { correo: string }[] = await manager.query(
          `SELECT vj.correo FROM tiquete t JOIN viajero vj ON vj.id_viajero = t.id_viajero
           WHERE t.id_reserva = $1`,
          [id],
        );
        correosViajeros.set(
          id,
          correos.map((c) => c.correo),
        );
      }
      const [usuario]: { correo: string }[] = await manager.query(
        `SELECT correo FROM usuario WHERE id_usuario = $1`,
        [idCliente],
      );
      return {
        compras,
        total,
        tarjeta: { tipo: tarjeta.tipo, ultimos4: ultimos },
        correoComprador: usuario.correo,
        correosViajeros,
      };
    });

    this.enviarCorreos(
      resultado.compras,
      resultado.correoComprador,
      resultado.correosViajeros,
    );
    return {
      compras: resultado.compras,
      total: resultado.total,
      tarjeta: resultado.tarjeta,
    };
  }

  /**
   * K6: por compra, un correo al comprador (con total) y uno a cada viajero (sin
   * total). Las direcciones se comparan en minúsculas y sin espacios; cada una
   * recibe uno solo, y si coincide con la del comprador, el del comprador.
   */
  private enviarCorreos(
    compras: ReservaDto[],
    correoComprador: string,
    correosViajeros: Map<string, string[]>,
  ): void {
    const normal = (c: string) => c.trim().toLowerCase();
    for (const r of compras) {
      const base = {
        codigo: r.codigo,
        vuelo: r.vuelo,
        clase: r.clase,
        pasajeros: r.viajeros.map((v) => `${v.nombres} ${v.apellidos}`),
      };
      const destinos: { para: string; total?: string }[] = [
        { para: correoComprador, total: r.total },
      ];
      const vistos = new Set([normal(correoComprador)]);
      for (const c of correosViajeros.get(r.id) ?? []) {
        if (!vistos.has(normal(c))) {
          vistos.add(normal(c));
          destinos.push({ para: c });
        }
      }
      for (const d of destinos) {
        try {
          this.correo.enviar({
            para: d.para,
            ...plantillaCompraConfirmada({ ...base, total: d.total }),
          });
        } catch {
          this.logger.error('No se pudo enviar el correo de una compra.');
        }
      }
    }
  }

  /** Bloquea las filas `reserva` del cliente por id ascendente y las devuelve. */
  private async bloquearReservas(
    manager: EntityManager,
    idCliente: string,
    ids: string[],
  ): Promise<FilaBloqueada[]> {
    const filas: FilaBloqueada[] = await manager.query(
      `SELECT id_reserva, codigo_reserva, codigo_vuelo, estado, clase,
              cantidad_pasajeros::int AS pasajeros, fecha_vencimiento,
              (fecha_vencimiento <= now()) AS vencida
       FROM reserva
       WHERE id_reserva = ANY($1) AND id_cliente = $2
       ORDER BY id_reserva FOR UPDATE`,
      [ids, idCliente],
    );
    if (filas.length !== ids.length) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.ITEM_NO_DISPONIBLE,
        MENSAJE_ITEM_PAGO_AUSENTE,
      );
    }
    return filas;
  }

  /** La tarjeta es del cliente; si no, 404 sin decir de quién es (K7). */
  private async exigirTarjetaPropia(
    idCliente: string,
    idTarjeta: string,
  ): Promise<void> {
    const filas: unknown[] = await this.dataSource.manager.query(
      `SELECT 1 FROM tarjeta_simulada WHERE id_tarjeta = $1 AND id_cliente = $2`,
      [idTarjeta, idCliente],
    );
    if (filas.length === 0) {
      throw this.tarjetaNoEncontrada();
    }
  }

  private tarjetaNoEncontrada(): ErrorApi {
    return new ErrorApi(
      404,
      CODIGOS_ERROR.NO_ENCONTRADO,
      MENSAJE_TARJETA_NO_ENCONTRADA_PAGO,
    );
  }

  /** J3: tiquetes ya pagados en el vuelo más los nuevos no pasan de 5. */
  private exigirLimite(codigo: number, pagados: number, nuevos: number): void {
    if (nuevos > tiquetesDisponiblesParaComprar(pagados)) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.LIMITE_TIQUETES,
        mensajeLimiteComprados(codigo, pagados, 'comprar'),
      );
    }
  }

  /** J4: ningún viajero tiene ya un tiquete en ese vuelo. */
  private async exigirDocumentosLibres(
    manager: EntityManager,
    codigo: number,
    viajeros: ViajeroDto[],
    campoBase: string,
  ): Promise<void> {
    const repetidos = (
      await documentosConTiquete(manager, [codigo], viajeros)
    ).get(codigo);
    if (repetidos && repetidos.length > 0) {
      throw reglasViajeros(
        repetidos.map((i): ErrorCampo => ({
          campo: `${campoBase}.${i}.documento`,
          mensaje: MENSAJE_DOCUMENTO_CON_TIQUETE,
        })),
      );
    }
  }

  /** J10: el precio vigente debe ser el que el cliente vio. */
  private exigirPrecio(
    vuelo: FilaVueloReserva,
    clase: Clase,
    precioPedido: string,
  ): void {
    if (BigInt(precioDe(vuelo, clase)) !== BigInt(precioPedido)) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.PRECIO_CAMBIADO,
        mensajePrecioCambiado(vuelo.codigo_vuelo),
      );
    }
  }
}
