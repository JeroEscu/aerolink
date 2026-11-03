import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PERIODO_TAREA_REALIZADO_MINUTOS } from './constantes-vuelos';

/**
 * CU-15: cada `PERIODO_TAREA_REALIZADO_MINUTOS` guarda como REALIZADO los
 * vuelos PROGRAMADO con salida pasada y aumenta su `version` (V4, V7). La
 * evaluación perezosa de `estadoEfectivo` ya cubre el intervalo entre corridas.
 * Se usa `setInterval` y no `@nestjs/schedule` para no agregar una dependencia.
 */
@Injectable()
export class TareaRealizadoService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(TareaRealizadoService.name);
  private temporizador: NodeJS.Timeout | null = null;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  onApplicationBootstrap(): void {
    this.temporizador = setInterval(
      () => void this.registrarRealizados(),
      PERIODO_TAREA_REALIZADO_MINUTOS * 60_000,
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
   * Pasa a REALIZADO los PROGRAMADO con salida pasada. Idempotente: una segunda
   * corrida no encuentra nada. Nunca lanza; devuelve cuántos cambió.
   */
  async registrarRealizados(): Promise<number> {
    try {
      const resultado: unknown = await this.dataSource.query(
        `UPDATE vuelo SET estado = 'REALIZADO', version = version + 1
         WHERE estado = 'PROGRAMADO' AND salida <= now()
         RETURNING codigo_vuelo`,
      );
      // En pg, un UPDATE ... RETURNING con TypeORM devuelve [filas, cantidad].
      const filas = Array.isArray(resultado) ? (resultado[0] as unknown) : [];
      return Array.isArray(filas) ? filas.length : 0;
    } catch {
      this.logger.error('No se pudieron marcar los vuelos como realizados.');
      return 0;
    }
  }
}
