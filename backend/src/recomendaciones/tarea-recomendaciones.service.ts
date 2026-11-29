import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CorreoParaEnviar, CorreoService } from '../correo/correo.service';
import { plantillaRecomendaciones } from '../correo/plantillas/recomendaciones';
import { textoSalida } from '../noticias/plantillas-noticia';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import {
  PERIODO_TAREA_RECOMENDACIONES_MINUTOS,
  RECOMENDACION_CORREO_DIAS,
  RECOMENDACION_DIAS_BUSQUEDAS,
  RECOMENDACION_INACTIVIDAD_HORAS,
  RECOMENDACION_PAUSA_COMPRA_DIAS,
  RECOMENDACION_PERIODO_HORAS,
  TAMANO_TANDA_RECOMENDACIONES,
} from './constantes-recomendaciones';
import {
  leerFechaUltimoPago,
  leerUltimaRecomendacion,
  leerUltimoCorreo,
} from './consultas-recomendaciones';
import {
  debeEnviarCorreo,
  vuelosNuevosParaCorreo,
} from './dominio/condiciones-correo';
import { RecomendacionesService } from './recomendaciones.service';

export interface OpcionesEjecucion {
  /** Ignora el periodo de 24 h del cálculo (el script, P7a). */
  forzar?: boolean;
  ahora?: Date;
}

export interface ResumenTarea {
  /** Clientes a los que se les calculó. */
  calculadas: number;
  /** Recomendaciones nuevas guardadas. */
  guardadas: number;
  /** Correos que se enviaron. */
  correos: number;
}

const UUID_MINIMO = '00000000-0000-0000-0000-000000000000';

/** Clientes con alguna compra que cuente o una búsqueda reciente con origen o destino (P6a). */
const CON_HISTORIAL = `(
  EXISTS (SELECT 1 FROM reserva r JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
           WHERE r.id_cliente = c.id_cliente AND r.estado = 'PAGADA' AND v.estado <> 'CANCELADO')
  OR EXISTS (SELECT 1 FROM busqueda b
              WHERE b.id_cliente = c.id_cliente
                AND b.fecha_hora > $3::timestamptz - ($4::int * interval '1 day')
                AND (b.criterios ->> 'origen' IS NOT NULL OR b.criterios ->> 'destino' IS NOT NULL))
)`;

/**
 * Tarea interna de recomendaciones (RC3, RC4, RV14, RV16, P4a, P10b): cada
 * `PERIODO_TAREA_RECOMENDACIONES_MINUTOS` calcula la recomendación de los
 * clientes con historial cuyo periodo de 24 h se cumplió y envía el correo a
 * quienes cumplen RC4. Es la única vía que envía ese correo. Nunca lanza.
 * Se usa `setInterval` y no `@nestjs/schedule` ni un cron externo (DS1).
 */
@Injectable()
export class TareaRecomendacionesService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(TareaRecomendacionesService.name);
  private temporizador: NodeJS.Timeout | null = null;
  private enCurso = false;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly recomendaciones: RecomendacionesService,
    private readonly correo: CorreoService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    this.temporizador = setInterval(
      () => void this.ejecutarProgramada(),
      PERIODO_TAREA_RECOMENDACIONES_MINUTOS * 60_000,
    );
    // Que el temporizador no mantenga vivo el proceso (pruebas, cierre).
    this.temporizador.unref();
  }

  onModuleDestroy(): void {
    if (this.temporizador) {
      clearInterval(this.temporizador);
      this.temporizador = null;
    }
  }

  /** Corrida del temporizador: si la anterior no terminó, no empieza otra. */
  private async ejecutarProgramada(): Promise<void> {
    if (this.enCurso) {
      return;
    }
    this.enCurso = true;
    try {
      await this.ejecutar();
    } finally {
      this.enCurso = false;
    }
  }

  /**
   * Una corrida completa: cálculo y luego correo. Nunca lanza. Las dos pasadas
   * son seguras si dos procesos corren a la vez (bloqueo de `cliente` y
   * `UPDATE … WHERE NOT notificada_por_correo`).
   */
  async ejecutar(opciones: OpcionesEjecucion = {}): Promise<ResumenTarea> {
    const ahora = opciones.ahora ?? new Date();
    const resumen: ResumenTarea = { calculadas: 0, guardadas: 0, correos: 0 };
    try {
      await this.pasadaCalculo(opciones.forzar ?? false, ahora, resumen);
    } catch {
      this.logger.error('No se pudieron calcular las recomendaciones.');
    }
    try {
      await this.pasadaCorreo(ahora, resumen);
    } catch {
      this.logger.error(
        'No se pudieron enviar los correos de recomendaciones.',
      );
    }
    return resumen;
  }

  /** ACTIVOS y BLOQUEADOS con historial y periodo cumplido (P10b), por tandas con cursor. */
  private async pasadaCalculo(
    forzar: boolean,
    ahora: Date,
    resumen: ResumenTarea,
  ): Promise<void> {
    let cursor = UUID_MINIMO;
    for (;;) {
      const ids: { id_cliente: string }[] = await this.dataSource.query(
        `SELECT c.id_cliente
           FROM cliente c JOIN usuario u ON u.id_usuario = c.id_cliente
          WHERE u.estado IN ('ACTIVO', 'BLOQUEADO') AND NOT u.eliminado
            AND c.id_cliente > $1::uuid
            AND ($2::boolean OR c.fecha_calculo_recomendacion IS NULL
                 OR c.fecha_calculo_recomendacion <= $3::timestamptz - ($5::int * interval '1 hour'))
            AND ${CON_HISTORIAL}
          ORDER BY c.id_cliente
          LIMIT ${TAMANO_TANDA_RECOMENDACIONES}`,
        [
          cursor,
          forzar,
          ahora,
          RECOMENDACION_DIAS_BUSQUEDAS,
          RECOMENDACION_PERIODO_HORAS,
        ],
      );
      for (const { id_cliente } of ids) {
        try {
          const r = await this.recomendaciones.calcularParaCliente(id_cliente, {
            forzar,
            vista: false,
            ahora,
          });
          if (r.calculado) {
            resumen.calculadas += 1;
          }
          if (r.guardada) {
            resumen.guardadas += 1;
          }
        } catch {
          this.logger.error(
            'No se pudo calcular la recomendación de un cliente.',
          );
        }
      }
      if (ids.length < TAMANO_TANDA_RECOMENDACIONES) {
        return;
      }
      cursor = ids[ids.length - 1].id_cliente;
    }
  }

  /** Solo ACTIVOS (RV16) cuya última recomendación está sin enviar y sin ver (P4a). */
  private async pasadaCorreo(
    ahora: Date,
    resumen: ResumenTarea,
  ): Promise<void> {
    let cursor = UUID_MINIMO;
    for (;;) {
      const ids: { id_cliente: string }[] = await this.dataSource.query(
        `SELECT c.id_cliente
           FROM cliente c JOIN usuario u ON u.id_usuario = c.id_cliente
          WHERE u.estado = 'ACTIVO' AND NOT u.eliminado
            AND c.id_cliente > $1::uuid
            AND u.fecha_ultima_actividad < $2::timestamptz - ($3::int * interval '1 hour')
            AND COALESCE((SELECT NOT x.vista AND NOT x.notificada_por_correo
                            FROM recomendacion x WHERE x.id_cliente = c.id_cliente
                           ORDER BY x.fecha_generacion DESC, x.id_recomendacion DESC LIMIT 1), false)
            AND NOT EXISTS (SELECT 1 FROM reserva r
                             WHERE r.id_cliente = c.id_cliente
                               AND r.fecha_pago > $2::timestamptz - ($4::int * interval '1 day'))
            AND NOT EXISTS (SELECT 1 FROM recomendacion n
                             WHERE n.id_cliente = c.id_cliente
                               AND n.fecha_notificacion > $2::timestamptz - ($5::int * interval '1 day'))
          ORDER BY c.id_cliente
          LIMIT ${TAMANO_TANDA_RECOMENDACIONES}`,
        [
          cursor,
          ahora,
          RECOMENDACION_INACTIVIDAD_HORAS,
          RECOMENDACION_PAUSA_COMPRA_DIAS,
          RECOMENDACION_CORREO_DIAS,
        ],
      );
      for (const { id_cliente } of ids) {
        try {
          const correo = await this.prepararCorreo(id_cliente, ahora);
          if (correo !== null) {
            // Después del COMMIT: un fallo del envío no deshace nada (F1).
            this.correo.enviar(correo);
            resumen.correos += 1;
          }
        } catch {
          this.logger.error('No se pudo preparar el correo de un cliente.');
        }
      }
      if (ids.length < TAMANO_TANDA_RECOMENDACIONES) {
        return;
      }
      cursor = ids[ids.length - 1].id_cliente;
    }
  }

  /**
   * En una transacción con `cliente` bloqueado vuelve a comprobar todo, marca
   * la recomendación como notificada y arma el correo. Devuelve `null` si no
   * toca enviar o si otro proceso ya la marcó.
   */
  private async prepararCorreo(
    idCliente: string,
    ahora: Date,
  ): Promise<CorreoParaEnviar | null> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(
        `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
        [idCliente],
      );
      const usuarios: {
        estado: string;
        correo: string;
        nombres: string | null;
        fecha_ultima_actividad: Date;
      }[] = await manager.query(
        `SELECT estado, correo, nombres, fecha_ultima_actividad
           FROM usuario WHERE id_usuario = $1 AND NOT eliminado`,
        [idCliente],
      );
      const usuario = usuarios[0];
      const ultima = await leerUltimaRecomendacion(manager, idCliente);
      if (!usuario || ultima === null) {
        return null;
      }
      // En serie: una transacción usa una sola conexión.
      const fechaUltimoPago = await leerFechaUltimoPago(manager, idCliente);
      const ultimoCorreo = await leerUltimoCorreo(manager, idCliente);
      const filas = await this.recomendaciones.filasValidas(
        manager,
        idCliente,
        ultima,
      );
      const nuevos = vuelosNuevosParaCorreo(
        filas.map((f) => Number(f.codigo_vuelo)),
        ultimoCorreo?.vuelos.map((v) => v.codigo) ?? [],
      );
      const enviar = debeEnviarCorreo({
        ahora,
        clienteActivo: usuario.estado === 'ACTIVO',
        ultimaNotificada: ultima.notificadaPorCorreo,
        ultimaVista: ultima.vista,
        fechaUltimaActividad: new Date(usuario.fecha_ultima_actividad),
        fechaUltimoPago,
        fechaUltimoCorreo: ultimoCorreo?.fechaNotificacion ?? null,
        vuelosNuevosParaCorreo: nuevos.length,
      });
      if (!enviar) {
        return null;
      }
      // Con TypeORM 1.1, `UPDATE … RETURNING` devuelve [filas, cantidad].
      const [marcadas]: [{ id_recomendacion: string }[], number] =
        await manager.query(
          `UPDATE recomendacion
              SET notificada_por_correo = true, fecha_notificacion = $2
            WHERE id_recomendacion = $1 AND NOT notificada_por_correo
        RETURNING id_recomendacion`,
          [ultima.id, ahora],
        );
      if (marcadas.length === 0) {
        return null;
      }
      const base = this.config
        .getOrThrow<string>('FRONTEND_URL')
        .replace(/\/+$/, '');
      const { asunto, html } = plantillaRecomendaciones({
        nombre: usuario.nombres?.trim() || 'cliente',
        urlRecomendaciones: `${base}/recomendaciones`,
        vuelos: filas.map((f) => {
          const dto = this.recomendaciones.aDto(f);
          return {
            origen: dto.origen,
            destino: dto.destino,
            salida: textoSalida(
              horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
            ),
            claseDesde: dto.claseDesde,
            costoDesde: dto.costoDesde,
            promocion: dto.promocion,
            precioDesde: dto.precioDesde,
            urlVuelo: `${base}/vuelos/${dto.codigo}`,
          };
        }),
      });
      return { para: usuario.correo, asunto, html };
    });
  }
}
