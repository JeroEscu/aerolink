import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi, ErrorCampo } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { CorreoService } from '../correo/correo.service';
import { plantillaReservaConfirmada } from '../correo/plantillas/reserva-confirmada';
import { DisponibilidadService } from '../vuelos/disponibilidad.service';
import { sumarDigitos } from '../vuelos/dominio/lote-fuerza-mayor';
import { siguienteCodigoReserva } from './codigo-reserva';
import {
  cabenEnCarrito,
  marcaItem,
  mensajeLimiteComprados,
} from './dominio/reglas-carrito';
import {
  MotivoRetiro,
  motivoRetiro,
  subtotal,
  tiquetesDisponiblesParaComprar,
  tiquetesDisponiblesParaReservar,
  vencimientoReserva,
} from './dominio/reglas-reserva';
import { AgregarCarritoDto } from './dto/agregar-carrito.dto';
import { CambiarItemDto } from './dto/cambiar-item.dto';
import {
  CantidadCarritoDto,
  CarritoDto,
  ContinuacionCarritoDto,
  ItemCarritoDto,
  ItemRetiradoDto,
  VueloContinuacionDto,
} from './dto/carrito.dto';
import { ContinuarCarritoDto } from './dto/continuar-carrito.dto';
import { ReservasCreadasDto } from './dto/reserva.dto';
import { ReservarCarritoDto } from './dto/reservar-carrito.dto';
import { MisViajesService } from './mis-viajes.service';
import {
  MENSAJE_DOCUMENTO_CON_TIQUETE,
  ahoraDeLaBase,
  comprobarVenta,
  documentosConTiquete,
  exigirAdulto,
  exigirMayorDeEdad,
  exigirSinRepetidos,
  filasAfectadas,
  insertarViajerosYTiquetes,
  mensajeLimiteTiquetes,
  mensajePrecioCambiado,
  precioDe,
  reglasViajeros,
  tiquetesPagados,
  tiquetesPagadosPorVuelo,
  tiquetesReservadosVigentes,
} from './operaciones-reserva';
import {
  FilaVueloReserva,
  aVueloReservaDto,
  consultarVuelosReserva,
} from './vuelo-reserva';

export const MENSAJE_MENOR_DE_EDAD_CARRITO =
  'Debes ser mayor de edad para continuar con la compra.';
export const MENSAJE_ITEM_NO_ENCONTRADO =
  'No encontramos ese vuelo en tu carrito.';
export const MENSAJE_ITEM_AUSENTE =
  'Uno de los vuelos ya no está en tu carrito.';

export const mensajeVueloEnCarrito = (
  codigo: number,
  origen: string,
  destino: string,
) =>
  `El vuelo ${codigo} (${origen} → ${destino}) ya está en tu carrito. No se agregó ningún vuelo de este viaje.`;

export const mensajeCarritoLleno = (actuales: number) =>
  `Tu carrito ya tiene ${actuales} vuelos. El máximo es de 10. Quita alguno desde el carrito para poder agregar este viaje.`;

export const mensajeItemNoDisponible = (codigo: number) =>
  `El vuelo ${codigo} ya no está en tu carrito.`;

const MENSAJE_RETIRO: Record<MotivoRetiro, string> = {
  CANCELADO: 'fue cancelado.',
  REALIZADO: 'ya salió.',
  VENTA_CERRADA: 'cerró la venta.',
};

export const mensajeRetirado = (
  codigo: number,
  origen: string,
  destino: string,
  motivo: MotivoRetiro,
) => `Vuelo ${codigo} (${origen} → ${destino}): ${MENSAJE_RETIRO[motivo]}`;

const mensajeVueloNoDisponibleEnCarrito = (codigo: number) =>
  `El vuelo ${codigo} ya no está a la venta. Se quitará de tu carrito.`;

interface FilaItem {
  id_reserva: string;
  codigo_vuelo: number;
  clase: Clase;
  pasajeros: number;
}

interface Retirable {
  fila: FilaItem;
  vuelo: FilaVueloReserva;
  motivo: MotivoRetiro;
}

/**
 * Carrito de compras (HU-17, K1, N1 a N8). Un ítem es una fila `reserva` en
 * estado EN_CARRITO: no aparta cupos ni congela el precio (N1). Reservar desde el
 * carrito pasa cada ítem a RESERVADA en la misma fila (N5).
 *
 * Orden de bloqueo (BD-6): vuelos por código ascendente y luego las filas
 * `reserva` por id ascendente. Agregar solo toma la fila `carrito`; cambiar,
 * quitar y vaciar solo toman filas `reserva`.
 */
@Injectable()
export class CarritoService {
  private readonly logger = new Logger(CarritoService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly misViajes: MisViajesService,
    private readonly correo: CorreoService,
  ) {}

  /**
   * Agrega uno o dos vuelos al carrito (C1, J2): todo o nada. El menor también
   * puede agregar (O4). La fila `carrito` se bloquea para serializar los
   * agregados del mismo cliente y respetar el tope de 10.
   */
  async agregar(
    idCliente: string,
    dto: AgregarCarritoDto,
  ): Promise<CantidadCarritoDto> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(
        `INSERT INTO carrito (id_cliente) VALUES ($1)
         ON CONFLICT (id_cliente) DO NOTHING`,
        [idCliente],
      );
      const [{ id_carrito }]: { id_carrito: string }[] = await manager.query(
        `SELECT id_carrito FROM carrito WHERE id_cliente = $1 FOR UPDATE`,
        [idCliente],
      );
      const ahora = await ahoraDeLaBase(manager);
      const enCarrito: { codigo_vuelo: number }[] = await manager.query(
        `SELECT codigo_vuelo FROM reserva
         WHERE id_carrito = $1 AND estado = 'EN_CARRITO'`,
        [id_carrito],
      );
      const yaEstan = new Set(enCarrito.map((f) => f.codigo_vuelo));
      const filas = await consultarVuelosReserva(
        manager,
        dto.vuelos.map((v) => v.codigo),
      );
      for (const pedido of dto.vuelos) {
        const fila = await comprobarVenta(
          manager,
          filas,
          pedido.codigo,
          pedido.clase,
          dto.pasajeros,
          ahora,
          this.disponibilidad,
        );
        const pagados = await tiquetesPagados(
          manager,
          idCliente,
          pedido.codigo,
        );
        if (dto.pasajeros > tiquetesDisponiblesParaComprar(pagados)) {
          throw new ErrorApi(
            409,
            CODIGOS_ERROR.LIMITE_TIQUETES,
            mensajeLimiteComprados(pedido.codigo, pagados, 'agregar'),
          );
        }
        if (yaEstan.has(pedido.codigo)) {
          throw new ErrorApi(
            409,
            CODIGOS_ERROR.VUELO_EN_CARRITO,
            mensajeVueloEnCarrito(pedido.codigo, fila.origen, fila.destino),
          );
        }
      }
      if (!cabenEnCarrito(enCarrito.length, dto.vuelos.length)) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.CARRITO_LLENO,
          mensajeCarritoLleno(enCarrito.length),
        );
      }
      // `clock_timestamp()` y no `now()`: la ida queda antes que el regreso al ordenar por creación.
      for (const pedido of dto.vuelos) {
        await manager.query(
          `INSERT INTO reserva (id_cliente, codigo_vuelo, estado, id_carrito, clase,
                                cantidad_pasajeros, fecha_creacion)
           VALUES ($1, $2, 'EN_CARRITO', $3, $4, $5, clock_timestamp())`,
          [idCliente, pedido.codigo, id_carrito, pedido.clase, dto.pasajeros],
        );
      }
      return { cantidad: enCarrito.length + dto.vuelos.length };
    });
  }

  /** Ítems del carrito del cliente, sin revisar (C10). */
  async cantidad(idCliente: string): Promise<CantidadCarritoDto> {
    const [{ n }]: { n: number }[] = await this.dataSource.query(
      `SELECT count(*)::int AS n FROM reserva
       WHERE id_cliente = $1 AND estado = 'EN_CARRITO'`,
      [idCliente],
    );
    return { cantidad: n };
  }

  /**
   * Revisa y devuelve el carrito (C2, V11): quita los ítems cuyo vuelo ya no está
   * a la venta y los devuelve en `retirados` una sola vez.
   */
  async ver(idCliente: string): Promise<CarritoDto> {
    return this.dataSource.transaction(async (manager) => {
      const { items, retirables } = await this.revisar(manager, idCliente);
      const retirados = await this.retirar(manager, retirables);
      return { items, retirados };
    });
  }

  /** Cambia la clase o los pasajeros de un ítem y lo devuelve revisado (N7). */
  async cambiar(
    idCliente: string,
    idItem: string,
    dto: CambiarItemDto,
  ): Promise<ItemCarritoDto> {
    return this.dataSource.transaction(async (manager) => {
      const actualizadas = filasAfectadas<{ codigo_vuelo: number }>(
        await manager.query(
          `UPDATE reserva
           SET clase = COALESCE($3, clase),
               cantidad_pasajeros = COALESCE($4, cantidad_pasajeros)
           WHERE id_reserva = $1 AND id_cliente = $2 AND estado = 'EN_CARRITO'
           RETURNING codigo_vuelo`,
          [idItem, idCliente, dto.clase ?? null, dto.pasajeros ?? null],
        ),
      );
      if (actualizadas.length === 0) {
        throw new ErrorApi(
          404,
          CODIGOS_ERROR.NO_ENCONTRADO,
          MENSAJE_ITEM_NO_ENCONTRADO,
        );
      }
      const { items, retirables } = await this.revisar(manager, idCliente, [
        idItem,
      ]);
      if (retirables.length > 0 || items.length === 0) {
        // El vuelo ya no está a la venta: se deshace el cambio y el frontend recarga el carrito.
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.VUELO_NO_DISPONIBLE,
          mensajeVueloNoDisponibleEnCarrito(actualizadas[0].codigo_vuelo),
        );
      }
      return items[0];
    });
  }

  /** Borra un ítem del carrito (B6). 404 si es ajeno, no existe o ya no está EN_CARRITO. */
  async quitar(idCliente: string, idItem: string): Promise<void> {
    const borradas = filasAfectadas<{ id_reserva: string }>(
      await this.dataSource.query(
        `DELETE FROM reserva
         WHERE id_reserva = $1 AND id_cliente = $2 AND estado = 'EN_CARRITO'
         RETURNING id_reserva`,
        [idItem, idCliente],
      ),
    );
    if (borradas.length === 0) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_ITEM_NO_ENCONTRADO,
      );
    }
  }

  /** Borra todos los ítems del carrito; la fila `carrito` se conserva. Un carrito vacío también responde bien. */
  async vaciar(idCliente: string): Promise<void> {
    await this.dataSource.query(
      `DELETE FROM reserva WHERE id_cliente = $1 AND estado = 'EN_CARRITO'`,
      [idCliente],
    );
  }

  /**
   * Comprueba sin bloquear si los ítems elegidos se pueden reservar o pagar
   * (C3): edad, que sigan en el carrito, venta abierta, cupos y J3 de
   * compradas. Devuelve la cotización en el orden del carrito; el primer error
   * corta.
   */
  async continuar(
    idCliente: string,
    dto: ContinuarCarritoDto,
  ): Promise<ContinuacionCarritoDto> {
    const manager = this.dataSource.manager;
    await exigirMayorDeEdad(manager, idCliente, MENSAJE_MENOR_DE_EDAD_CARRITO);
    const ahora = await ahoraDeLaBase(manager);
    const propios: {
      id_reserva: string;
      codigo_vuelo: number;
      estado: string;
    }[] = await manager.query(
      `SELECT id_reserva, codigo_vuelo, estado FROM reserva
       WHERE id_reserva = ANY($1) AND id_cliente = $2`,
      [dto.items, idCliente],
    );
    if (propios.length !== dto.items.length) {
      // Ajeno o inexistente: no se sabe de qué vuelo era, ni se dice de quién es.
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.ITEM_NO_DISPONIBLE,
        MENSAJE_ITEM_AUSENTE,
      );
    }
    const yaNo = propios.find((p) => p.estado !== 'EN_CARRITO');
    if (yaNo) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.ITEM_NO_DISPONIBLE,
        mensajeItemNoDisponible(yaNo.codigo_vuelo),
      );
    }
    const items = await this.leerItems(manager, idCliente, dto.items);
    const filas = await consultarVuelosReserva(
      manager,
      items.map((i) => i.codigo_vuelo),
    );
    const vuelos: VueloContinuacionDto[] = [];
    for (const item of items) {
      const fila = await comprobarVenta(
        manager,
        filas,
        item.codigo_vuelo,
        item.clase,
        item.pasajeros,
        ahora,
        this.disponibilidad,
      );
      const pagados = await tiquetesPagados(
        manager,
        idCliente,
        item.codigo_vuelo,
      );
      if (item.pasajeros > tiquetesDisponiblesParaComprar(pagados)) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.LIMITE_TIQUETES,
          mensajeLimiteComprados(item.codigo_vuelo, pagados, 'comprar'),
        );
      }
      const precio = precioDe(fila, item.clase);
      vuelos.push({
        ...aVueloReservaDto(fila),
        clase: item.clase,
        precioTiquete: precio,
        porcentajeDescuento: fila.promocion ?? 0,
        subtotal: subtotal(precio, item.pasajeros),
        vencimientoEstimado: vencimientoReserva(
          ahora,
          new Date(fila.salida),
          fila.tipo,
        ).toISOString(),
        idItem: item.id_reserva,
        pasajeros: item.pasajeros,
      });
    }
    return { vuelos, total: sumarDigitos(vuelos.map((v) => v.subtotal)) };
  }

  /**
   * Reserva los ítems elegidos (N4): cada uno pasa de EN_CARRITO a RESERVADA en la
   * misma fila, con su código, vencimiento, viajeros y tiquetes. Todo o nada.
   * Los correos salen después del commit y nunca hacen fallar la reserva (J9).
   */
  async reservar(
    idCliente: string,
    dto: ReservarCarritoDto,
  ): Promise<ReservasCreadasDto> {
    // Sin tocar la base: repetidos y adulto de cada ítem. Luego la edad del cliente.
    dto.items.forEach((item, k) => {
      exigirSinRepetidos(item.viajeros, `items.${k}.viajeros`);
    });
    dto.items.forEach((item, k) => {
      exigirAdulto(item.viajeros, `items.${k}.viajeros`);
    });
    await exigirMayorDeEdad(
      this.dataSource.manager,
      idCliente,
      MENSAJE_MENOR_DE_EDAD_CARRITO,
    );

    const { reservas, correoComprador } = await this.dataSource.transaction(
      async (manager) => {
        const ahora = await ahoraDeLaBase(manager);
        const ids = dto.items.map((i) => i.id);
        // Sin bloquear: solo para saber qué vuelos bloquear.
        const previas: { id_reserva: string; codigo_vuelo: number }[] =
          await manager.query(
            `SELECT id_reserva, codigo_vuelo FROM reserva
             WHERE id_reserva = ANY($1) AND id_cliente = $2 AND estado = 'EN_CARRITO'`,
            [ids, idCliente],
          );
        if (previas.length !== ids.length) {
          throw this.itemAusente();
        }
        // BD-6, X16: vuelos por código ascendente y luego las filas `reserva` por id ascendente.
        await this.disponibilidad.bloquearVuelos(
          manager,
          previas.map((p) => p.codigo_vuelo),
        );
        const bloqueadas: FilaItem[] = await manager.query(
          `SELECT id_reserva, codigo_vuelo, clase, cantidad_pasajeros::int AS pasajeros
           FROM reserva
           WHERE id_reserva = ANY($1) AND id_cliente = $2 AND estado = 'EN_CARRITO'
           ORDER BY id_reserva FOR UPDATE`,
          [ids, idCliente],
        );
        const vueloPrevio = new Map(
          previas.map((p) => [p.id_reserva, p.codigo_vuelo]),
        );
        if (
          bloqueadas.length !== ids.length ||
          bloqueadas.some(
            (b) => vueloPrevio.get(b.id_reserva) !== b.codigo_vuelo,
          )
        ) {
          throw this.itemAusente();
        }
        const porId = new Map(bloqueadas.map((b) => [b.id_reserva, b]));
        const filas = await consultarVuelosReserva(
          manager,
          bloqueadas.map((b) => b.codigo_vuelo),
        );

        for (const [k, pedido] of dto.items.entries()) {
          const item = porId.get(pedido.id) as FilaItem;
          if (pedido.viajeros.length !== item.pasajeros) {
            throw new ErrorApi(
              400,
              CODIGOS_ERROR.VALIDACION,
              MENSAJE_VALIDACION,
              [
                {
                  campo: `items.${k}.viajeros`,
                  mensaje: `Registra ${item.pasajeros} ${item.pasajeros === 1 ? 'viajero' : 'viajeros'}, uno por pasajero.`,
                },
              ],
            );
          }
          const fila = await comprobarVenta(
            manager,
            filas,
            item.codigo_vuelo,
            item.clase,
            item.pasajeros,
            ahora,
            this.disponibilidad,
          );
          const reservados = await tiquetesReservadosVigentes(
            manager,
            idCliente,
            item.codigo_vuelo,
          );
          if (item.pasajeros > tiquetesDisponiblesParaReservar(reservados)) {
            throw new ErrorApi(
              409,
              CODIGOS_ERROR.LIMITE_TIQUETES,
              mensajeLimiteTiquetes(item.codigo_vuelo, reservados),
            );
          }
          const conTiquete = await documentosConTiquete(
            manager,
            [item.codigo_vuelo],
            pedido.viajeros,
          );
          const repetidos = conTiquete.get(item.codigo_vuelo) ?? [];
          if (repetidos.length > 0) {
            throw reglasViajeros(
              repetidos.map((i): ErrorCampo => ({
                campo: `items.${k}.viajeros.${i}.documento`,
                mensaje: MENSAJE_DOCUMENTO_CON_TIQUETE,
              })),
            );
          }
          if (
            BigInt(precioDe(fila, item.clase)) !== BigInt(pedido.precioTiquete)
          ) {
            throw new ErrorApi(
              409,
              CODIGOS_ERROR.PRECIO_CAMBIADO,
              mensajePrecioCambiado(item.codigo_vuelo),
            );
          }
        }

        for (const pedido of dto.items) {
          const item = porId.get(pedido.id) as FilaItem;
          const fila = filas.get(item.codigo_vuelo) as FilaVueloReserva;
          const vencimiento = vencimientoReserva(
            ahora,
            new Date(fila.salida),
            fila.tipo,
          );
          const codigo = await siguienteCodigoReserva(manager);
          // Misma fila (N5): nace como reserva en este instante (`fecha_creacion = ahora`).
          await manager.query(
            `UPDATE reserva
             SET estado = 'RESERVADA', codigo_reserva = $2, fecha_creacion = $3,
                 fecha_vencimiento = $4, id_carrito = NULL, clase = NULL,
                 cantidad_pasajeros = NULL
             WHERE id_reserva = $1`,
            [pedido.id, codigo, ahora, vencimiento],
          );
          await insertarViajerosYTiquetes(
            manager,
            pedido.id,
            item.clase,
            precioDe(fila, item.clase),
            fila.promocion ?? 0,
            pedido.viajeros,
          );
        }
        const reservas = [];
        for (const pedido of dto.items) {
          reservas.push(
            await this.misViajes.detalle(idCliente, pedido.id, manager),
          );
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

  private itemAusente(): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.ITEM_NO_DISPONIBLE,
      MENSAJE_ITEM_AUSENTE,
    );
  }

  /** Los ítems EN_CARRITO del cliente (o solo `ids`), en el orden del carrito: el primero que se agregó, arriba. */
  private async leerItems(
    manager: EntityManager,
    idCliente: string,
    ids?: string[],
  ): Promise<FilaItem[]> {
    return manager.query(
      `SELECT id_reserva, codigo_vuelo, clase, cantidad_pasajeros::int AS pasajeros
       FROM reserva
       WHERE id_cliente = $1 AND estado = 'EN_CARRITO'
         AND ($2::uuid[] IS NULL OR id_reserva = ANY($2))
       ORDER BY fecha_creacion, id_reserva`,
      [idCliente, ids ?? null],
    );
  }

  /**
   * Arma los ítems del carrito con precios y cupos de las dos clases y su marca
   * (N8), en un número fijo de consultas (sin N+1). Separa los que ya no están a
   * la venta (V11); no borra nada.
   */
  private async revisar(
    manager: EntityManager,
    idCliente: string,
    ids?: string[],
  ): Promise<{ items: ItemCarritoDto[]; retirables: Retirable[] }> {
    const filasItem = await this.leerItems(manager, idCliente, ids);
    if (filasItem.length === 0) {
      return { items: [], retirables: [] };
    }
    const ahora = await ahoraDeLaBase(manager);
    const codigos = [...new Set(filasItem.map((f) => f.codigo_vuelo))];
    const vuelos = await consultarVuelosReserva(manager, codigos);
    const cupos = await this.disponibilidad.cuposDeVuelos(codigos, manager);
    const pagados = await tiquetesPagadosPorVuelo(manager, idCliente, codigos);
    const items: ItemCarritoDto[] = [];
    const retirables: Retirable[] = [];
    for (const fila of filasItem) {
      const vuelo = vuelos.get(fila.codigo_vuelo);
      if (!vuelo) {
        continue;
      }
      const motivo = motivoRetiro(
        {
          estado: vuelo.estado,
          tipo: vuelo.tipo,
          salida: new Date(vuelo.salida),
        },
        ahora,
      );
      if (motivo) {
        retirables.push({ fila, vuelo, motivo });
        continue;
      }
      const cuposVuelo = cupos.get(fila.codigo_vuelo) as Record<Clase, number>;
      const promocion = vuelo.promocion ?? 0;
      items.push({
        id: fila.id_reserva,
        vuelo: aVueloReservaDto(vuelo),
        clase: fila.clase,
        pasajeros: fila.pasajeros,
        precios: {
          [Clase.ECONOMICA]: {
            costo: vuelo.costo_economica,
            precio: vuelo.precio_economica,
            porcentajeDescuento: promocion,
            cupos: cuposVuelo[Clase.ECONOMICA],
          },
          [Clase.PRIMERA]: {
            costo: vuelo.costo_primera,
            precio: vuelo.precio_primera,
            porcentajeDescuento: promocion,
            cupos: cuposVuelo[Clase.PRIMERA],
          },
        },
        subtotal: subtotal(precioDe(vuelo, fila.clase), fila.pasajeros),
        marca: marcaItem(
          cuposVuelo,
          fila.clase,
          fila.pasajeros,
          pagados.get(fila.codigo_vuelo) ?? 0,
        ),
      });
    }
    return { items, retirables };
  }

  /** Borra los ítems retirables y devuelve solo los que de verdad se borraron (V11). */
  private async retirar(
    manager: EntityManager,
    retirables: Retirable[],
  ): Promise<ItemRetiradoDto[]> {
    if (retirables.length === 0) {
      return [];
    }
    const borradas = filasAfectadas<{ id_reserva: string }>(
      await manager.query(
        `DELETE FROM reserva
         WHERE id_reserva = ANY($1) AND estado = 'EN_CARRITO'
         RETURNING id_reserva`,
        [retirables.map((r) => r.fila.id_reserva)],
      ),
    );
    const ids = new Set(borradas.map((b) => b.id_reserva));
    return retirables
      .filter((r) => ids.has(r.fila.id_reserva))
      .map(({ vuelo, motivo }) => ({
        codigoVuelo: vuelo.codigo_vuelo,
        origen: vuelo.origen,
        destino: vuelo.destino,
        motivo,
        mensaje: mensajeRetirado(
          vuelo.codigo_vuelo,
          vuelo.origen,
          vuelo.destino,
          motivo,
        ),
      }));
  }
}
