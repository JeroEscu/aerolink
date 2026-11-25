import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { Clase } from '../common/enums/clase.enum';
import { EstadoVuelo } from '../common/enums/estado-vuelo.enum';
import { TipoResolucion } from '../common/enums/tipo-resolucion.enum';
import { TipoTarjeta } from '../common/enums/tipo-tarjeta.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { CODIGOS_ERROR } from '../common/errores/codigos-error';
import { ErrorApi } from '../common/errores/error-api';
import { MENSAJE_VALIDACION } from '../common/errores/fabrica-errores-validacion';
import { CorreoService } from '../correo/correo.service';
import {
  motivoDeContenidoCancelacion,
  textoSalida,
} from '../noticias/plantillas-noticia';
import { formatearCodigoReserva } from '../reservas/codigo-reserva';
import { MENSAJE_RESERVA_NO_ENCONTRADA } from '../reservas/mis-viajes.service';
import { MAX_TIQUETES_POR_CLIENTE_Y_VUELO } from './constantes-vuelos';
import {
  DatosCorreosFuerzaMayor,
  TiqueteAfectado,
  armarCorreos,
} from './correos-fuerza-mayor';
import { DisponibilidadService } from './disponibilidad.service';
import { CUENTA_COMO_VENTA, cuposClaseSql } from './dominio/cupos';
import {
  efectivamenteProgramado,
  visibleSegunU2,
} from './dominio/estado-efectivo';
import { HoraVuelo, horaVuelo } from './dominio/hora-vuelo';
import {
  enPlazo,
  plazoSolucion,
  sinResolucionSql,
} from './dominio/pendiente-solucion';
import {
  CandidatoSolucion,
  DatosSolucion,
  DocumentosActivosSolucion,
  MENSAJE_SOLUCION_INCOMPLETA,
  OcupacionSolucion,
  SolucionTiquete,
  CAMPO_SOLUCIONES,
  accionPermitida,
  agruparTrasladados,
  conjuntoCompleto,
  resumirSolucion,
  validarSolucion,
} from './dominio/solucion-reserva';
import {
  ConfirmarSolucionDto,
  PaginaSolucionDto,
  ResultadoSolucionDto,
} from './dto/solucion.dto';
import {
  ReservaCargada,
  aplicarReembolsos,
  cargarTiquetesReserva,
  MENSAJE_SIN_TARJETA,
} from './reembolso-fuerza-mayor';

export const MENSAJE_NO_NECESITA_SOLUCION =
  'Esta compra no necesita una solución.';
export const MENSAJE_YA_RESUELTA = 'Esta compra ya tiene solución.';
export const MENSAJE_CUPO_INSUFICIENTE =
  'Algún vuelo nuevo no tiene cupos suficientes para tu solución.';

const NOMBRE_TARJETA: Record<TipoTarjeta, string> = {
  [TipoTarjeta.CREDITO]: 'Crédito',
  [TipoTarjeta.DEBITO]: 'Débito',
};

/** Texto de la clarificación 1 de la 020 (también lo usa la tarea de reembolso automático). */
export function mensajePlazoVencido(
  tipo: TipoTarjeta,
  ultimos4: string,
): string {
  return `Se venció el plazo para elegir. Reembolsaremos todo a ${NOMBRE_TARJETA[tipo]} •••• ${ultimos4} en los próximos minutos.`;
}

interface FilaContexto {
  codigo_reserva: string;
  codigo_vuelo: number;
  tipo: TipoVuelo;
  estado: EstadoVuelo;
  salida: Date;
  id_origen: string;
  origen: string;
  zona_origen: string;
  id_destino: string;
  destino: string;
  sin_resolucion: boolean;
}

/** El vuelo cancelado de la reserva, con sus ciudades. */
interface VueloCancelado {
  codigo: number;
  tipo: TipoVuelo;
  salida: Date;
  idOrigen: string;
  origen: string;
  zonaOrigen: string;
  idDestino: string;
  destino: string;
}

interface CandidatoCargado extends CandidatoSolucion {
  tipo: TipoVuelo;
  origen: string;
  destino: string;
  salida: HoraVuelo;
}

/** Reserva pendiente de solución, ya comprobada, con su vuelo y su tarjeta. */
interface Pendiente {
  reserva: ReservaCargada;
  vuelo: VueloCancelado;
  tarjeta: { tipo: TipoTarjeta; ultimos4: string };
  plazo: Date;
}

/**
 * Página y confirmación de la solución que elige el comprador (HU-12; E6, V10).
 * Todo o nada, en una sola transacción. Orden de bloqueo (X16, plan §5.4):
 * vuelos nuevos por código → la fila `reserva` → relectura aparte → validación →
 * escrituras → tarjetas de los reembolsos. El vuelo cancelado no se bloquea: es
 * estado final.
 */
@Injectable()
export class SolucionFuerzaMayorService {
  private readonly logger = new Logger(SolucionFuerzaMayorService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly disponibilidad: DisponibilidadService,
    private readonly correo: CorreoService,
  ) {}

  /**
   * Datos de la página (E10): el vuelo cancelado, el motivo, el plazo, la tarjeta,
   * los viajeros y los candidatos. Lectura con una vista consistente.
   * @throws ErrorApi 404, 409 `SOLUCION_NO_DISPONIBLE` o 409 `PLAZO_VENCIDO`.
   */
  async obtener(
    idReserva: string,
    idCliente: string,
    ahora: Date = new Date(),
  ): Promise<PaginaSolucionDto> {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const { reserva, vuelo, tarjeta, plazo } = await this.cargarPendiente(
        manager,
        idReserva,
        idCliente,
        ahora,
      );
      const candidatos = await this.cargarCandidatos(manager, vuelo);
      const codigos = candidatos.map((c) => c.codigo);
      const ocupacion = await this.cargarOcupacion(manager, idCliente, codigos);
      const documentos = await this.cargarDocumentosActivos(manager, codigos);
      const motivo = await this.cargarMotivo(manager, vuelo.codigo);

      const previos = new Map(
        ocupacion.map((o) => [o.codigoVuelo, o.tiquetesPagados]),
      );
      const activos = new Map(
        documentos.map((d) => [d.codigoVuelo, new Set(d.claves)]),
      );
      return {
        idReserva: reserva.idReserva,
        codigoReserva: reserva.codigoReserva,
        vuelo: {
          codigo: vuelo.codigo,
          origen: vuelo.origen,
          destino: vuelo.destino,
          tipo: vuelo.tipo,
          salida: horaVuelo(vuelo.salida, vuelo.zonaOrigen, vuelo.origen),
        },
        motivo,
        plazo: plazo.toISOString(),
        tarjeta: { tipo: tarjeta.tipo, ultimos4: tarjeta.ultimos4 },
        incluyeMenor: reserva.incluyeMenor,
        viajeros: reserva.tiquetes.map((t) => ({
          idTiquete: t.idTiquete,
          nombres: t.viajero.nombres,
          apellidos: t.viajero.apellidos,
          menor: t.viajero.menor,
          edad: t.viajero.edad,
          clase: t.clase,
          precioPagado: t.precioPagado,
          vuelosNoDisponibles: codigos.filter(
            (c) =>
              (previos.get(c) ?? 0) >= MAX_TIQUETES_POR_CLIENTE_Y_VUELO ||
              (activos.get(c)?.has(t.viajero.claveDocumento) ?? false),
          ),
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
        ocupacion: ocupacion.map((o) => ({
          codigoVuelo: o.codigoVuelo,
          tiquetesPagados: o.tiquetesPagados,
        })),
      };
    });
  }

  /**
   * Aplica la solución de toda la reserva en una sola transacción. Comprueba, en
   * este orden: la reserva es del cliente y PAGADA (404), el vuelo está
   * CANCELADO y la reserva sin resoluciones (409 `SOLUCION_NO_DISPONIBLE`), el
   * plazo (409 `PLAZO_VENCIDO`), el conjunto de tiquetes (400), las reglas (400
   * `VALIDACION`) y el cupo acumulado (409 `CUPO_INSUFICIENTE`). El correo sale
   * solo después del COMMIT. Una colisión con la única de `resolucion_afectacion`
   * (23505) es 409 `SOLUCION_NO_DISPONIBLE`.
   */
  async confirmar(
    idReserva: string,
    idCliente: string,
    dto: ConfirmarSolucionDto,
    ahora: Date = new Date(),
  ): Promise<ResultadoSolucionDto> {
    const soluciones: SolucionTiquete[] = dto.soluciones.map((s) => ({
      idTiquete: s.idTiquete,
      tipo: s.tipo,
      codigoVueloNuevo:
        s.tipo === TipoResolucion.REINTEGRAR
          ? undefined
          : (s.codigoVueloNuevo ?? undefined),
    }));
    const codigosNuevos = [
      ...new Set(
        soluciones
          .map((s) => s.codigoVueloNuevo)
          .filter((c): c is number => c !== undefined),
      ),
    ].sort((a, b) => a - b);

    let hecho: { resultado: ResultadoSolucionDto; correos: CorreosPendientes };
    try {
      hecho = await this.dataSource.transaction((manager) =>
        this.aplicar(
          manager,
          idReserva,
          idCliente,
          soluciones,
          codigosNuevos,
          ahora,
        ),
      );
    } catch (error) {
      if (esUnicaRepetida(error)) {
        throw yaResuelta();
      }
      throw error;
    }

    // Después del COMMIT y nunca si algo falló: correos en segundo plano.
    try {
      for (const c of hecho.correos) {
        this.correo.enviar(c);
      }
    } catch {
      this.logger.error(
        'No se pudieron enviar todos los correos de la solución de una reserva.',
      );
    }
    return hecho.resultado;
  }

  private async aplicar(
    manager: EntityManager,
    idReserva: string,
    idCliente: string,
    soluciones: SolucionTiquete[],
    codigosNuevos: number[],
    ahora: Date,
  ): Promise<{ resultado: ResultadoSolucionDto; correos: CorreosPendientes }> {
    // 1. Vuelos nuevos, en orden ascendente de código (X16).
    if (codigosNuevos.length > 0) {
      await this.disponibilidad.bloquearVuelos(manager, codigosNuevos);
    }
    // 2. La reserva: es la barrera única contra el comprador (doble envío) y la
    // tarea de reembolso (plan §4.B).
    const bloqueadas: { id_reserva: string }[] = await manager.query(
      `SELECT id_reserva FROM reserva
       WHERE id_reserva = $1 AND id_cliente = $2 AND estado = 'PAGADA'
       FOR UPDATE`,
      [idReserva, idCliente],
    );
    if (bloqueadas.length === 0) {
      throw noEncontrada();
    }
    // 3. Relectura en otra sentencia: ve lo que confirmó quien tenía la fila.
    const { reserva, vuelo, tarjeta } = await this.cargarPendiente(
      manager,
      idReserva,
      idCliente,
      ahora,
    );
    if (!conjuntoCompleto(reserva, soluciones)) {
      throw new ErrorApi(400, CODIGOS_ERROR.VALIDACION, MENSAJE_VALIDACION, [
        { campo: CAMPO_SOLUCIONES, mensaje: MENSAJE_SOLUCION_INCOMPLETA },
      ]);
    }

    const candidatos = await this.cargarCandidatos(
      manager,
      vuelo,
      codigosNuevos,
    );
    const ocupacion = await this.cargarOcupacion(
      manager,
      idCliente,
      codigosNuevos,
    );
    const documentosActivos = await this.cargarDocumentosActivos(
      manager,
      codigosNuevos,
    );
    const datos: DatosSolucion = {
      reserva,
      candidatos,
      ocupacion,
      documentosActivos,
    };
    const errores = validarSolucion(datos, soluciones);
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
        errores.cupo[0]?.mensaje ?? MENSAJE_CUPO_INSUFICIENTE,
        errores.cupo,
      );
    }

    // 4. Reservas nuevas (una por vuelo nuevo) y sus tiquetes (V10, X9).
    const porId = new Map(reserva.tiquetes.map((t) => [t.idTiquete, t]));
    const grupos = agruparTrasladados(reserva, soluciones);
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
          const t = porId.get(idTiquete)!;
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

    // 5. Resoluciones de los tiquetes trasladados (`automatica = false`).
    const trasladadas = soluciones.filter(
      (s) => s.tipo !== TipoResolucion.REINTEGRAR,
    );
    if (trasladadas.length > 0) {
      await manager.query(
        `INSERT INTO resolucion_afectacion (id_tiquete, tipo, codigo_vuelo_nuevo, automatica)
         SELECT u.id_tiquete, u.tipo, u.codigo_vuelo_nuevo, false
         FROM unnest($1::uuid[], $2::varchar[], $3::int[])
              AS u(id_tiquete, tipo, codigo_vuelo_nuevo)`,
        [
          trasladadas.map((s) => s.idTiquete),
          trasladadas.map((s) => s.tipo),
          trasladadas.map((s) => s.codigoVueloNuevo ?? null),
        ],
      );
    }

    // 6. Reembolsos: resolución REINTEGRAR, REINTEGRO por tiquete y saldo. Las
    // tarjetas se bloquean aquí, después de los vuelos y de la reserva (X16).
    const idsReintegro = new Set(
      soluciones
        .filter((s) => s.tipo === TipoResolucion.REINTEGRAR)
        .map((s) => s.idTiquete),
    );
    const reembolso = await aplicarReembolsos(
      manager,
      [
        {
          idReserva: reserva.idReserva,
          tiquetes: reserva.tiquetes.filter((t) =>
            idsReintegro.has(t.idTiquete),
          ),
        },
      ],
      { automatica: false },
    );

    const resumen = resumirSolucion(datos, soluciones);
    const motivo = await this.cargarMotivo(manager, vuelo.codigo);
    const correos = await this.armarCorreosSolucion(manager, {
      reserva,
      vuelo,
      motivo,
      soluciones,
      candidatos,
      grupos,
      codigosReserva,
      tarjetaUltimos4: idsReintegro.size > 0 ? tarjeta.ultimos4 : undefined,
    });

    return {
      resultado: {
        idReserva: reserva.idReserva,
        codigoReserva: reserva.codigoReserva,
        reprogramados: resumen.reprogramados,
        reubicados: resumen.reubicados,
        reembolsados: resumen.reintegrados,
        totalReembolsado: reembolso.total,
        reservasNuevas: grupos.map((g, i) => ({
          id: idPorCodigo.get(codigosReserva[i])!,
          codigoReserva: codigosReserva[i],
          codigoVuelo: g.codigoVueloNuevo,
        })),
      },
      correos,
    };
  }

  /**
   * Reserva PAGADA del cliente, pendiente de solución y dentro del plazo, con su
   * vuelo cancelado y la tarjeta del PAGO. No bloquea nada: quien necesita la
   * fila bloqueada la bloquea antes y llama aquí para la relectura.
   */
  private async cargarPendiente(
    manager: EntityManager,
    idReserva: string,
    idCliente: string,
    ahora: Date,
  ): Promise<Pendiente> {
    const filas: FilaContexto[] = await manager.query(
      `SELECT r.codigo_reserva, v.codigo_vuelo, v.tipo, v.estado, v.salida,
              o.id_ciudad AS id_origen, o.nombre AS origen, o.zona_horaria AS zona_origen,
              d.id_ciudad AS id_destino, d.nombre AS destino,
              ${sinResolucionSql('r')} AS sin_resolucion
       FROM reserva r
       JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       WHERE r.id_reserva = $1 AND r.id_cliente = $2 AND r.estado = 'PAGADA'`,
      [idReserva, idCliente],
    );
    if (filas.length === 0) {
      throw noEncontrada();
    }
    const f = filas[0];
    if (f.estado !== EstadoVuelo.CANCELADO) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.SOLUCION_NO_DISPONIBLE,
        MENSAJE_NO_NECESITA_SOLUCION,
      );
    }
    if (!f.sin_resolucion) {
      throw yaResuelta();
    }
    const reservas = await cargarTiquetesReserva(manager, { idReserva }, ahora);
    const reserva = reservas[0];
    if (!reserva || reserva.tiquetes.length === 0) {
      throw yaResuelta();
    }
    const tarjeta = reserva.tiquetes[0].tarjeta;
    if (!tarjeta) {
      throw new ErrorApi(409, CODIGOS_ERROR.CONFLICTO, MENSAJE_SIN_TARJETA);
    }
    const salida = new Date(f.salida);
    const plazo = plazoSolucion(salida, f.tipo);
    if (!enPlazo(plazo, ahora)) {
      throw new ErrorApi(
        409,
        CODIGOS_ERROR.PLAZO_VENCIDO,
        mensajePlazoVencido(tarjeta.tipo, tarjeta.ultimos4),
      );
    }
    return {
      reserva,
      vuelo: {
        codigo: f.codigo_vuelo,
        tipo: f.tipo,
        salida,
        idOrigen: f.id_origen,
        origen: f.origen,
        zonaOrigen: f.zona_origen,
        idDestino: f.id_destino,
        destino: f.destino,
      },
      tarjeta: { tipo: tarjeta.tipo, ultimos4: tarjeta.ultimos4 },
      plazo,
    };
  }

  /** Texto del motivo, de la noticia CANCELACION del vuelo. */
  private async cargarMotivo(
    manager: EntityManager,
    codigoVuelo: number,
  ): Promise<string | null> {
    const filas: { contenido: string }[] = await manager.query(
      `SELECT contenido FROM noticia WHERE codigo_vuelo = $1 AND tipo = 'CANCELACION'`,
      [codigoVuelo],
    );
    return filas[0] ? motivoDeContenidoCancelacion(filas[0].contenido) : null;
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

  /** Lo que el comprador ya tiene pagado en los vuelos candidatos (RF-20). */
  private async cargarOcupacion(
    manager: EntityManager,
    idCliente: string,
    codigosVuelo: number[],
  ): Promise<OcupacionSolucion[]> {
    if (codigosVuelo.length === 0) {
      return [];
    }
    const filas: { codigo_vuelo: number; tiquetes_pagados: number }[] =
      await manager.query(
        `SELECT r.codigo_vuelo,
                (count(*) FILTER (WHERE r.estado = 'PAGADA'))::int AS tiquetes_pagados
         FROM reserva r
         JOIN tiquete t ON t.id_reserva = r.id_reserva
         WHERE r.id_cliente = $1 AND r.codigo_vuelo = ANY($2::int[])
           AND ${CUENTA_COMO_VENTA('r')}
         GROUP BY r.codigo_vuelo
         ORDER BY r.codigo_vuelo`,
        [idCliente, codigosVuelo],
      );
    return filas.map((f) => ({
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
  ): Promise<DocumentosActivosSolucion[]> {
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

  /** Correo 3 (E8, V12): la solución al comprador y a cada viajero con otro correo. */
  private async armarCorreosSolucion(
    manager: EntityManager,
    entrada: {
      reserva: ReservaCargada;
      vuelo: VueloCancelado;
      motivo: string | null;
      soluciones: SolucionTiquete[];
      candidatos: CandidatoCargado[];
      grupos: ReturnType<typeof agruparTrasladados>;
      codigosReserva: string[];
      tarjetaUltimos4?: string;
    },
  ): Promise<CorreosPendientes> {
    const { reserva } = entrada;
    const compradores: { correo: string }[] = await manager.query(
      `SELECT correo FROM usuario WHERE id_usuario = $1`,
      [reserva.idCliente],
    );
    const correoComprador = compradores[0]?.correo ?? '';
    if (correoComprador === '') {
      return [];
    }
    const viajeros: { id_viajero: string; correo: string }[] =
      await manager.query(
        `SELECT id_viajero, correo FROM viajero WHERE id_viajero = ANY($1::uuid[])`,
        [reserva.tiquetes.map((t) => t.idViajero)],
      );
    const correoViajero = new Map(
      viajeros.map((v) => [v.id_viajero, v.correo]),
    );
    const solucion = new Map(entrada.soluciones.map((s) => [s.idTiquete, s]));
    const candidato = new Map(entrada.candidatos.map((c) => [c.codigo, c]));
    const codigoReservaNueva = new Map<string, string>();
    entrada.grupos.forEach((g, i) => {
      for (const id of g.idsTiquete) {
        codigoReservaNueva.set(id, entrada.codigosReserva[i]);
      }
    });

    const tiquetes: TiqueteAfectado[] = reserva.tiquetes.map((t) => {
      const s = solucion.get(t.idTiquete)!;
      const base = {
        viajero: `${t.viajero.nombres} ${t.viajero.apellidos}`,
        clase: t.clase,
        tipo: s.tipo,
        correoViajero: correoViajero.get(t.idViajero) ?? '',
      };
      if (s.tipo === TipoResolucion.REINTEGRAR) {
        return { ...base, monto: t.precioPagado };
      }
      const c = candidato.get(s.codigoVueloNuevo!)!;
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
    const datos: DatosCorreosFuerzaMayor = {
      vuelo: {
        codigoVuelo: entrada.vuelo.codigo,
        origen: entrada.vuelo.origen,
        destino: entrada.vuelo.destino,
        salida: textoSalida(
          horaVuelo(
            entrada.vuelo.salida,
            entrada.vuelo.zonaOrigen,
            entrada.vuelo.origen,
          ),
        ),
        motivo: entrada.motivo ?? '',
      },
      reservas: [
        {
          codigoReserva: reserva.codigoReserva,
          correoComprador,
          tarjetaUltimos4: entrada.tarjetaUltimos4,
          tiquetes,
        },
      ],
      sinPago: [],
    };
    return armarCorreos(datos);
  }
}

type CorreosPendientes = ReturnType<typeof armarCorreos>;

function noEncontrada(): ErrorApi {
  return new ErrorApi(
    404,
    CODIGOS_ERROR.NO_ENCONTRADO,
    MENSAJE_RESERVA_NO_ENCONTRADA,
  );
}

function yaResuelta(): ErrorApi {
  return new ErrorApi(
    409,
    CODIGOS_ERROR.SOLUCION_NO_DISPONIBLE,
    MENSAJE_YA_RESUELTA,
  );
}

/** Choque con `UNIQUE (id_tiquete)` de `resolucion_afectacion` (plan §4.B.3). */
function esUnicaRepetida(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }
  const origen = error.driverError as { code?: string } | undefined;
  return origen?.code === '23505';
}
