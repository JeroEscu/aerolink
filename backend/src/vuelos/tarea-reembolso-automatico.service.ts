import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { TipoResolucion } from '../common/enums/tipo-resolucion.enum';
import { CorreoParaEnviar, CorreoService } from '../correo/correo.service';
import {
  motivoDeContenidoCancelacion,
  textoSalida,
} from '../noticias/plantillas-noticia';
import { PERIODO_TAREA_REEMBOLSO_MINUTOS } from './constantes-vuelos';
import { armarCorreos } from './correos-fuerza-mayor';
import { horaVuelo } from './dominio/hora-vuelo';
import { pendienteVencidaSql } from './dominio/pendiente-solucion';
import {
  aplicarReembolsos,
  bloquearReservas,
  cargarTiquetesReserva,
  ReservaCargada,
} from './reembolso-fuerza-mayor';

/** Reservas que se leen por tanda; las siguientes se leen con un cursor por id. */
const TAMANO_TANDA = 100;

/**
 * E7: cada `PERIODO_TAREA_REEMBOLSO_MINUTOS` reembolsa las reservas pendientes
 * de solución cuyo plazo ya venció, a la tarjeta del PAGO de su cadena y con
 * `automatica = true`. Una transacción por reserva: bloquea la fila `reserva`,
 * la vuelve a leer en otra sentencia (si el comprador o el administrador ya la
 * resolvieron, la salta) y reembolsa todos sus tiquetes. No bloquea vuelos: un
 * reembolso no cambia cupos de un vuelo PROGRAMADO (plan §5.5). Nunca lanza.
 * Se usa `setInterval` y no `@nestjs/schedule` para no agregar una dependencia.
 */
@Injectable()
export class TareaReembolsoAutomaticoService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(TareaReembolsoAutomaticoService.name);
  private temporizador: NodeJS.Timeout | null = null;

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly correo: CorreoService,
  ) {}

  onApplicationBootstrap(): void {
    this.temporizador = setInterval(
      () => void this.reembolsarVencidas(),
      PERIODO_TAREA_REEMBOLSO_MINUTOS * 60_000,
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

  /**
   * Reembolsa las reservas pendientes con `ahora >= plazo`. Idempotente: una
   * segunda corrida no encuentra nada. Nunca lanza; devuelve cuántas reservas
   * reembolsó. Un fallo en una reserva no afecta a las demás ni deja nada a
   * medias en ella; se registra sin datos personales.
   */
  async reembolsarVencidas(ahora: Date = new Date()): Promise<number> {
    let procesadas = 0;
    let cursor = '00000000-0000-0000-0000-000000000000';
    try {
      for (;;) {
        const ids: { id_reserva: string }[] = await this.dataSource.query(
          `SELECT r.id_reserva
           FROM reserva r
           JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
           WHERE ${pendienteVencidaSql('r', 'v', '$1::timestamptz')}
             AND r.id_reserva > $2::uuid
           ORDER BY r.id_reserva
           LIMIT ${TAMANO_TANDA}`,
          [ahora, cursor],
        );
        for (const { id_reserva } of ids) {
          if (await this.reembolsar(id_reserva, ahora)) {
            procesadas += 1;
          }
        }
        if (ids.length < TAMANO_TANDA) {
          break;
        }
        cursor = ids[ids.length - 1].id_reserva;
      }
    } catch {
      this.logger.error('No se pudieron buscar las reservas vencidas.');
    }
    return procesadas;
  }

  /** Una reserva en su propia transacción; `true` si la reembolsó. Nunca lanza. */
  private async reembolsar(idReserva: string, ahora: Date): Promise<boolean> {
    try {
      const correos = await this.dataSource.transaction(async (manager) => {
        await bloquearReservas(manager, [idReserva]);
        // Relectura en otra sentencia: ve lo que confirmó quien tenía la fila.
        const vigente: unknown[] = await manager.query(
          `SELECT 1
           FROM reserva r
           JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
           WHERE r.id_reserva = $1
             AND ${pendienteVencidaSql('r', 'v', '$2::timestamptz')}`,
          [idReserva, ahora],
        );
        if (vigente.length === 0) {
          return null;
        }
        const reservas = await cargarTiquetesReserva(
          manager,
          { idReserva },
          ahora,
        );
        if (reservas.length === 0) {
          return null;
        }
        await aplicarReembolsos(manager, reservas, { automatica: true });
        return this.armarCorreosAutomaticos(manager, reservas[0]);
      });
      if (correos === null) {
        return false;
      }
      try {
        for (const c of correos) {
          this.correo.enviar(c);
        }
      } catch {
        this.logger.error(
          'No se pudieron enviar todos los correos de un reembolso automático.',
        );
      }
      return true;
    } catch {
      this.logger.error('No se pudo reembolsar una reserva vencida.');
      return false;
    }
  }

  /** Correo 3, versión automática (E8): al comprador y a cada viajero con otro correo. */
  private async armarCorreosAutomaticos(
    manager: EntityManager,
    reserva: ReservaCargada,
  ): Promise<CorreoParaEnviar[]> {
    const compradores: { correo: string }[] = await manager.query(
      `SELECT correo FROM usuario WHERE id_usuario = $1`,
      [reserva.idCliente],
    );
    const correoComprador = compradores[0]?.correo ?? '';
    const tarjeta = reserva.tiquetes[0]?.tarjeta;
    if (correoComprador === '' || !tarjeta) {
      return [];
    }
    const vuelos: {
      codigo_vuelo: number;
      salida: Date;
      origen: string;
      zona_origen: string;
      destino: string;
    }[] = await manager.query(
      `SELECT v.codigo_vuelo, v.salida, o.nombre AS origen,
              o.zona_horaria AS zona_origen, d.nombre AS destino
       FROM reserva r
       JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       WHERE r.id_reserva = $1`,
      [reserva.idReserva],
    );
    const v = vuelos[0];
    if (!v) {
      return [];
    }
    const noticias: { contenido: string }[] = await manager.query(
      `SELECT contenido FROM noticia WHERE codigo_vuelo = $1 AND tipo = 'CANCELACION'`,
      [v.codigo_vuelo],
    );
    const motivo = noticias[0]
      ? (motivoDeContenidoCancelacion(noticias[0].contenido) ?? '')
      : '';
    const viajeros: { id_viajero: string; correo: string }[] =
      await manager.query(
        `SELECT id_viajero, correo FROM viajero WHERE id_viajero = ANY($1::uuid[])`,
        [reserva.tiquetes.map((t) => t.idViajero)],
      );
    const correoViajero = new Map(
      viajeros.map((x) => [x.id_viajero, x.correo]),
    );
    return armarCorreos({
      vuelo: {
        codigoVuelo: v.codigo_vuelo,
        origen: v.origen,
        destino: v.destino,
        salida: textoSalida(
          horaVuelo(new Date(v.salida), v.zona_origen, v.origen),
        ),
        motivo,
      },
      automatico: true,
      reservas: [
        {
          codigoReserva: reserva.codigoReserva,
          correoComprador,
          tarjetaUltimos4: tarjeta.ultimos4,
          tiquetes: reserva.tiquetes.map((t) => ({
            viajero: `${t.viajero.nombres} ${t.viajero.apellidos}`,
            clase: t.clase,
            tipo: TipoResolucion.REINTEGRAR,
            monto: t.precioPagado,
            correoViajero: correoViajero.get(t.idViajero) ?? '',
          })),
        },
      ],
      sinPago: [],
    });
  }
}
