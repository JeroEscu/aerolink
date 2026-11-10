import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { criteriosParaGuardar } from './dominio/criterios-busqueda';
import { BuscarVuelosDto } from './dto/buscar-vuelos.dto';

/**
 * Guarda las búsquedas de los clientes con sesión (U6, `Busqueda.registrar()`).
 * Solo la primera página, con al menos un criterio distinto de los valores por
 * defecto y distinto de los de la última búsqueda del cliente. Un fallo se
 * registra sin datos personales y no se propaga: los resultados se muestran igual.
 */
@Injectable()
export class RegistroBusquedasService {
  private readonly logger = new Logger(RegistroBusquedasService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** @returns `true` si se insertó una fila; nunca lanza. */
  async registrar(
    idCliente: string,
    consulta: BuscarVuelosDto,
  ): Promise<boolean> {
    try {
      if ((consulta.pagina ?? 1) !== 1) {
        return false;
      }
      const criterios = criteriosParaGuardar(consulta);
      if (!criterios) {
        return false;
      }
      const json = JSON.stringify(criterios);
      const filas: unknown = await this.dataSource.query(
        `INSERT INTO busqueda (id_cliente, criterios)
         SELECT $1, $2::jsonb
         WHERE NOT EXISTS (
           SELECT 1 FROM (
             SELECT criterios FROM busqueda
             WHERE id_cliente = $1
             ORDER BY fecha_hora DESC
             LIMIT 1
           ) ultima
           WHERE ultima.criterios = $2::jsonb
         )
         RETURNING id_busqueda`,
        [idCliente, json],
      );
      // Con TypeORM 1.1, `query` de un INSERT ... RETURNING puede devolver [filas, cantidad].
      return this.huboFila(filas);
    } catch (error) {
      // Sin criterios, id ni mensaje del error: pueden traer datos personales (SEG-3).
      this.logger.error(
        `No se pudo guardar una búsqueda (${error instanceof Error ? error.name : 'error'}).`,
      );
      return false;
    }
  }

  private huboFila(resultado: unknown): boolean {
    if (!Array.isArray(resultado)) {
      return false;
    }
    const primera: unknown = resultado[0];
    return Array.isArray(primera) ? primera.length > 0 : resultado.length > 0;
  }
}
