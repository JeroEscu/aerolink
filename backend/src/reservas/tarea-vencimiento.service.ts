import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PERIODO_TAREA_VENCIMIENTO_MINUTOS } from './constantes-reservas';

/**
 * CU-19: cada `PERIODO_TAREA_VENCIMIENTO_MINUTOS` guarda como VENCIDA las
 * reservas RESERVADA cuyo vencimiento ya pasó (J8). La evaluación perezosa de
 * «vigente» (V5) ya cubre el intervalo entre corridas: una reserva vencida no
 * cuenta en cupos, J3, J4 ni en la lista aunque la tarea no haya corrido.
 *
 * No bloquea vuelos: una vencida ya no contaba como venta, así que sus cupos no
 * cambian. En READ COMMITTED, si una cancelación tiene la fila, PostgreSQL
 * vuelve a evaluar el `WHERE` y no pisa una reserva recién cancelada. No envía
 * correo. Se usa `setInterval` y no `@nestjs/schedule` para no agregar una
 * dependencia.
 */
@Injectable()
export class TareaVencimientoService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(TareaVencimientoService.name);
  private temporizador: NodeJS.Timeout | null = null;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  onApplicationBootstrap(): void {
    this.temporizador = setInterval(
      () => void this.registrarVencidas(),
      PERIODO_TAREA_VENCIMIENTO_MINUTOS * 60_000,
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
   * Pasa a VENCIDA las RESERVADA con vencimiento pasado. Idempotente: una
   * segunda corrida no encuentra nada. Nunca lanza; devuelve cuántas cambió.
   */
  async registrarVencidas(): Promise<number> {
    try {
      const resultado: unknown = await this.dataSource.query(
        `UPDATE reserva SET estado = 'VENCIDA'
         WHERE estado = 'RESERVADA' AND fecha_vencimiento <= now()
         RETURNING id_reserva`,
      );
      // En pg, un UPDATE ... RETURNING con TypeORM devuelve [filas, cantidad].
      const filas = Array.isArray(resultado) ? (resultado[0] as unknown) : [];
      return Array.isArray(filas) ? filas.length : 0;
    } catch {
      // Sin datos de la base ni de las reservas en el mensaje.
      this.logger.error('No se pudieron marcar las reservas como vencidas.');
      return 0;
    }
  }
}
