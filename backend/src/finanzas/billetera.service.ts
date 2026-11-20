import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { TipoMovimiento } from '../common/enums/tipo-movimiento.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { hoyEnColombia } from '../common/validaciones/fecha-nacimiento';
import {
  BilleteraDto,
  PaginaMovimientosDto,
  RecargaDto,
  TarjetaDto,
} from './dto/billetera.dto';
import { FiltroMovimientosDto } from './dto/filtro-movimientos.dto';
import { bloquearTarjetas } from './dominio/bloqueo-tarjetas';
import { encadenarSaldos } from './dominio/saldos';
import { formatoPesos } from './dominio/formato-pesos';
import { RegistrarTarjetaDto } from './dto/registrar-tarjeta.dto';
import {
  ANIOS_VENCIMIENTO,
  MAX_TARJETAS_VIGENTES,
  SALDO_MAXIMO,
  disponibleParaRecargar,
  esMenor,
  ultimoDiaDelMes,
  vencimientoPasado,
  vencimientoValido,
} from './dominio/reglas-billetera';

export const MENSAJE_MENOR_DE_EDAD =
  'Debes ser mayor de edad para registrar tarjetas y recargar saldo.';
export const MENSAJE_TARJETA_REPETIDA =
  'Ya registraste una tarjeta con ese número.';
export const MENSAJE_LIMITE_TARJETAS = `Ya tienes ${MAX_TARJETAS_VIGENTES} tarjetas vigentes.`;
/** Tamaño fijo de página de movimientos (W5). */
export const TAMANO_PAGINA_MOVIMIENTOS = 10;
export const MENSAJE_TARJETA_NO_ENCONTRADA = 'No se encontró la tarjeta.';
export const MENSAJE_TARJETA_VENCIDA =
  'No se puede recargar una tarjeta vencida.';
export const MENSAJE_VENCIMIENTO_PASADO =
  'La tarjeta ya está vencida. Elige un mes y un año que no hayan pasado.';
export const mensajeVencimientoLejano = (anioMaximo: number) =>
  `Elige un año hasta ${anioMaximo}.`;

interface FilaTarjeta {
  id_tarjeta: string;
  tipo: TarjetaDto['tipo'];
  ultimos4: string;
  titular: string;
  vencimiento: string;
  vencida: boolean;
  saldo: string;
}

/**
 * Columnas de una tarjeta sin el número completo: solo salen sus últimos 4
 * dígitos (W1). `hoy` es el marcador del parámetro con la fecha de hoy en
 * Colombia (X10).
 */
const columnasTarjeta = (hoy: string) => `
  id_tarjeta, tipo, right(numero, 4) AS ultimos4, titular,
  to_char(fecha_vencimiento, 'YYYY-MM') AS vencimiento,
  (fecha_vencimiento < ${hoy}::date) AS vencida,
  trunc(saldo)::text AS saldo`;

const aDto = (f: FilaTarjeta): TarjetaDto => ({
  id: f.id_tarjeta,
  tipo: f.tipo,
  ultimos4: f.ultimos4,
  titular: f.titular,
  vencimiento: f.vencimiento,
  vencida: f.vencida,
  saldo: f.saldo,
});

/**
 * Billetera del cliente (HU-20 a HU-22).
 *
 * Bloqueo de `cliente`: solo lo toma el registro, para serializar el tope de
 * 5 tarjetas vigentes de un mismo cliente. Esa transacción no toca vuelos ni
 * tarjetas existentes, así que no choca con el orden de X16. Una feature
 * futura que bloquee `cliente` después de las tarjetas podría interbloquear.
 */
@Injectable()
export class BilleteraService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async consultar(idCliente: string): Promise<BilleteraDto> {
    const hoy = hoyEnColombia();
    const menorDeEdad = await this.esMenorDeEdad(this.dataSource, idCliente);
    const filas: FilaTarjeta[] = await this.dataSource.query(
      `SELECT ${columnasTarjeta('$2')}
       FROM tarjeta_simulada
       WHERE id_cliente = $1
       ORDER BY (fecha_vencimiento < $2::date) ASC, fecha_vencimiento ASC, id_tarjeta ASC`,
      [idCliente, hoy],
    );
    return { menorDeEdad, tarjetas: filas.map(aDto) };
  }

  async registrar(
    idCliente: string,
    dto: RegistrarTarjetaDto,
  ): Promise<TarjetaDto> {
    // 1. Edad: el menor no abre transacción.
    if (await this.esMenorDeEdad(this.dataSource, idCliente)) {
      throw this.menorDeEdad();
    }
    const hoy = hoyEnColombia();
    this.validarVencimiento(dto.anioVencimiento, dto.mesVencimiento, hoy);

    try {
      return await this.dataSource.transaction(async (manager) => {
        // 2. Serializa los registros del mismo cliente (A20.6). NO KEY UPDATE
        //    no frena a quien solo referencia la fila (reservas, carrito: KEY SHARE).
        await manager.query(
          `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
          [idCliente],
        );
        // 3. Número repetido, vigente o vencido (W1).
        const repetida: unknown[] = await manager.query(
          `SELECT 1 FROM tarjeta_simulada WHERE id_cliente = $1 AND numero = $2`,
          [idCliente, dto.numero],
        );
        if (repetida.length > 0) {
          throw this.tarjetaRepetida();
        }
        // 4. Tope de vigentes (X11).
        const [{ total }]: { total: string }[] = await manager.query(
          `SELECT count(*)::text AS total FROM tarjeta_simulada
           WHERE id_cliente = $1 AND fecha_vencimiento >= $2::date`,
          [idCliente, hoy],
        );
        if (Number(total) >= MAX_TARJETAS_VIGENTES) {
          throw new ErrorApi(
            409,
            CODIGOS_ERROR.LIMITE_TARJETAS,
            MENSAJE_LIMITE_TARJETAS,
          );
        }
        // 5. Tarjeta y, si hay saldo inicial, su RECARGA (W2).
        return this.insertar(manager, idCliente, dto, hoy);
      });
    } catch (error) {
      if (this.esNumeroRepetido(error)) {
        throw this.tarjetaRepetida();
      }
      throw error;
    }
  }

  /**
   * Recarga (CU-24, W3, W6). Orden: edad, propiedad sin bloqueo, bloqueo de la
   * tarjeta (X16), vigencia y tope con la fila bloqueada, INSERT de la RECARGA
   * y UPDATE del saldo: el saldo nunca cambia sin su movimiento.
   */
  async recargar(
    idCliente: string,
    idTarjeta: string,
    monto: number,
  ): Promise<RecargaDto> {
    if (await this.esMenorDeEdad(this.dataSource, idCliente)) {
      throw this.menorDeEdad();
    }
    const hoy = hoyEnColombia();
    return this.dataSource.transaction(async (manager) => {
      // La dueña de la tarjeta no cambia nunca: se comprueba sin bloquear.
      const propia: unknown[] = await manager.query(
        `SELECT 1 FROM tarjeta_simulada WHERE id_tarjeta = $1 AND id_cliente = $2`,
        [idTarjeta, idCliente],
      );
      if (propia.length === 0) {
        throw new ErrorApi(
          404,
          CODIGOS_ERROR.NO_ENCONTRADO,
          MENSAJE_TARJETA_NO_ENCONTRADA,
        );
      }
      const saldos = await bloquearTarjetas(manager, [idTarjeta]);
      const saldoActual = saldos.get(idTarjeta);
      if (saldoActual === undefined) {
        throw new ErrorApi(
          404,
          CODIGOS_ERROR.NO_ENCONTRADO,
          MENSAJE_TARJETA_NO_ENCONTRADA,
        );
      }
      const [{ vencida }]: { vencida: boolean }[] = await manager.query(
        `SELECT (fecha_vencimiento < $2::date) AS vencida
         FROM tarjeta_simulada WHERE id_tarjeta = $1`,
        [idTarjeta, hoy],
      );
      if (vencida) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.TARJETA_VENCIDA,
          MENSAJE_TARJETA_VENCIDA,
        );
      }
      const [saldoNuevo] = encadenarSaldos(saldoActual, [String(monto)]);
      if (BigInt(saldoNuevo) > BigInt(SALDO_MAXIMO)) {
        throw new ErrorApi(
          409,
          CODIGOS_ERROR.SALDO_MAXIMO,
          `La recarga supera el saldo máximo. Una tarjeta no puede tener más de $ ${formatoPesos(SALDO_MAXIMO)}. A esta tarjeta puedes sumarle hasta $ ${formatoPesos(disponibleParaRecargar(saldoActual))}.`,
        );
      }
      const [mov]: { id_movimiento: string; fecha: Date }[] =
        await manager.query(
          `INSERT INTO movimiento_financiero (id_tarjeta, tipo, monto, saldo_posterior)
           VALUES ($1, 'RECARGA', $2, $3)
           RETURNING id_movimiento, fecha`,
          [idTarjeta, monto, saldoNuevo],
        );
      await manager.query(
        `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
        [idTarjeta, saldoNuevo],
      );
      // Un UPDATE ... RETURNING de TypeORM devuelve [filas, cantidad]: se relee.
      const [fila]: FilaTarjeta[] = await manager.query(
        `SELECT ${columnasTarjeta('$2')} FROM tarjeta_simulada WHERE id_tarjeta = $1`,
        [idTarjeta, hoy],
      );
      return {
        tarjeta: aDto(fila),
        movimiento: {
          id: mov.id_movimiento,
          tipo: TipoMovimiento.RECARGA,
          monto: String(monto),
          fecha: new Date(mov.fecha).toISOString(),
          saldoPosterior: saldoNuevo,
          reserva: null,
        },
      };
    });
  }

  /**
   * Movimientos de una tarjeta propia (W5): del más reciente al más antiguo,
   * de 10 en 10, con filtro opcional por tipo. No exige mayoría de edad.
   * Una tarjeta ajena o inexistente da 404 (K7).
   */
  async movimientos(
    idCliente: string,
    idTarjeta: string,
    consulta: FiltroMovimientosDto,
  ): Promise<PaginaMovimientosDto> {
    const propia: unknown[] = await this.dataSource.query(
      `SELECT 1 FROM tarjeta_simulada WHERE id_tarjeta = $1 AND id_cliente = $2`,
      [idTarjeta, idCliente],
    );
    if (propia.length === 0) {
      throw new ErrorApi(
        404,
        CODIGOS_ERROR.NO_ENCONTRADO,
        MENSAJE_TARJETA_NO_ENCONTRADA,
      );
    }
    const pagina = consulta.pagina ?? 1;
    const parametros: unknown[] = [idTarjeta];
    let filtro = '';
    if (consulta.tipo) {
      parametros.push(consulta.tipo);
      filtro = `AND m.tipo = $${parametros.length}`;
    }
    const [{ total }]: { total: string }[] = await this.dataSource.query(
      `SELECT count(*)::text AS total FROM movimiento_financiero m
       WHERE m.id_tarjeta = $1 ${filtro}`,
      parametros,
    );
    const filas: {
      id_movimiento: string;
      tipo: TipoMovimiento;
      monto: string;
      fecha: Date;
      saldo_posterior: string;
      id_reserva: string | null;
      codigo_reserva: string | null;
      origen: string | null;
      destino: string | null;
    }[] = await this.dataSource.query(
      `SELECT m.id_movimiento, m.tipo, trunc(m.monto)::text AS monto, m.fecha,
              trunc(m.saldo_posterior)::text AS saldo_posterior,
              r.id_reserva, r.codigo_reserva, o.nombre AS origen, d.nombre AS destino
       FROM movimiento_financiero m
       LEFT JOIN reserva r ON r.id_reserva = m.id_reserva
       LEFT JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       LEFT JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       LEFT JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       WHERE m.id_tarjeta = $1 ${filtro}
       ORDER BY m.fecha DESC, m.numero DESC
       LIMIT ${TAMANO_PAGINA_MOVIMIENTOS} OFFSET $${parametros.length + 1}`,
      [...parametros, (pagina - 1) * TAMANO_PAGINA_MOVIMIENTOS],
    );
    return {
      elementos: filas.map((f) => ({
        id: f.id_movimiento,
        tipo: f.tipo,
        monto: f.monto,
        fecha: new Date(f.fecha).toISOString(),
        saldoPosterior: f.saldo_posterior,
        reserva:
          f.codigo_reserva === null
            ? null
            : {
                id: f.id_reserva as string,
                codigo: f.codigo_reserva,
                origen: f.origen ?? '',
                destino: f.destino ?? '',
              },
      })),
      total: Number(total),
      pagina,
      tamano: TAMANO_PAGINA_MOVIMIENTOS,
    };
  }

  private async insertar(
    manager: EntityManager,
    idCliente: string,
    dto: RegistrarTarjetaDto,
    hoy: string,
  ): Promise<TarjetaDto> {
    const saldoInicial = dto.saldoInicial ?? 0;
    const filas: FilaTarjeta[] = await manager.query(
      `INSERT INTO tarjeta_simulada
         (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
       VALUES ($1, $2, $3::date, $4, $5, 0)
       RETURNING ${columnasTarjeta('$6')}`,
      [
        idCliente,
        dto.numero,
        ultimoDiaDelMes(dto.anioVencimiento, dto.mesVencimiento),
        dto.titular,
        dto.tipo,
        hoy,
      ],
    );
    const tarjeta = filas[0];
    if (saldoInicial > 0) {
      // El movimiento va antes que el saldo, como en la recarga.
      await manager.query(
        `INSERT INTO movimiento_financiero (id_tarjeta, tipo, monto, saldo_posterior)
         VALUES ($1, 'RECARGA', $2, $2)`,
        [tarjeta.id_tarjeta, saldoInicial],
      );
      await manager.query(
        `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
        [tarjeta.id_tarjeta, saldoInicial],
      );
      tarjeta.saldo = String(saldoInicial);
    }
    return aDto(tarjeta);
  }

  private validarVencimiento(anio: number, mes: number, hoy: string): void {
    if (vencimientoValido(anio, mes, hoy)) {
      return;
    }
    const anioHoy = Number(hoy.slice(0, 4));
    const mensaje =
      anio < anioHoy || vencimientoPasado(anio, mes, hoy)
        ? MENSAJE_VENCIMIENTO_PASADO
        : mensajeVencimientoLejano(anioHoy + ANIOS_VENCIMIENTO);
    throw new ErrorApi(400, CODIGOS_ERROR.VALIDACION, MENSAJE_VALIDACION, [
      { campo: 'vencimiento', mensaje },
    ]);
  }

  /** Lee la fecha de nacimiento (todo cliente la tiene) y calcula la edad. */
  private async esMenorDeEdad(
    ejecutor: DataSource | EntityManager,
    idCliente: string,
  ): Promise<boolean> {
    const filas: { fecha_nacimiento: string }[] = await ejecutor.query(
      `SELECT fecha_nacimiento::text AS fecha_nacimiento
       FROM usuario WHERE id_usuario = $1`,
      [idCliente],
    );
    return esMenor(filas[0].fecha_nacimiento);
  }

  private menorDeEdad(): ErrorApi {
    return new ErrorApi(
      403,
      CODIGOS_ERROR.MENOR_DE_EDAD,
      MENSAJE_MENOR_DE_EDAD,
    );
  }

  private tarjetaRepetida(): ErrorApi {
    return new ErrorApi(
      409,
      CODIGOS_ERROR.TARJETA_REPETIDA,
      MENSAJE_TARJETA_REPETIDA,
    );
  }

  private esNumeroRepetido(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }
    const origen = error.driverError as
      { code?: string; constraint?: string } | undefined;
    return (
      origen?.code === '23505' &&
      origen.constraint === 'uq_tarjeta_cliente_numero'
    );
  }
}
