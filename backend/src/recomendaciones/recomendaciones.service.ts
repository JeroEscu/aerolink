import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { Clase } from '../common/enums/clase.enum';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import {
  Ejecutor,
  FilaVueloRecomendable,
  leerCandidatos,
  leerExclusiones,
  leerHistorial,
  leerUltimaRecomendacion,
  leerVuelosValidos,
  RecomendacionGuardada,
} from './consultas-recomendaciones';
import {
  esNueva,
  periodoCumplido,
  puntuar,
  tieneHistorial,
} from './dominio/puntaje';
import { AvisoRecomendacionesDto } from './dto/aviso-recomendaciones.dto';
import { RecomendacionesDto } from './dto/recomendaciones.dto';
import { SeccionRecomendacionesDto } from './dto/seccion-recomendaciones.dto';
import { VueloRecomendadoDto } from './dto/vuelo-recomendado.dto';

export interface OpcionesCalculo {
  /** «Actualizar» y el script ignoran el periodo de 24 h (RV14, P7a). */
  forzar: boolean;
  /** La recomendación nueva se guarda como vista si se está mostrando ahora. */
  vista: boolean;
  ahora?: Date;
}

export interface ResultadoCalculo {
  /** Hubo cálculo (no lo evitó el periodo ni otro proceso que acababa de calcular). */
  calculado: boolean;
  /** Se guardó una recomendación nueva (RC3). */
  guardada: boolean;
}

/**
 * Recomendaciones del cliente (CU-30, HU-27). Reglas de puntaje y de «nueva»
 * en `dominio/puntaje.ts` (puro); consultas en `consultas-recomendaciones.ts`.
 * Nada de lo que hay aquí envía correo: eso es solo de la tarea interna (RC4).
 */
@Injectable()
export class RecomendacionesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly almacenamiento: AlmacenamientoService,
  ) {}

  /**
   * Calcula la recomendación de un cliente en una transacción (plan §5). El
   * único bloqueo es la fila `cliente`, y va primero (BD-6): quien llegue
   * después relee la fecha de cálculo y, si el periodo no se cumple, sale.
   */
  async calcularParaCliente(
    idCliente: string,
    opciones: OpcionesCalculo,
  ): Promise<ResultadoCalculo> {
    const ahora = opciones.ahora ?? new Date();
    return this.dataSource.transaction(async (manager) => {
      await manager.query(
        `SELECT 1 FROM cliente WHERE id_cliente = $1 FOR NO KEY UPDATE`,
        [idCliente],
      );
      // Relectura en otra sentencia: ve lo que confirmó quien tenía la fila.
      const filas: { fecha: Date | null }[] = await manager.query(
        `SELECT fecha_calculo_recomendacion AS fecha FROM cliente WHERE id_cliente = $1`,
        [idCliente],
      );
      if (filas.length === 0) {
        return { calculado: false, guardada: false };
      }
      const fecha = filas[0].fecha ? new Date(filas[0].fecha) : null;
      if (!opciones.forzar && !periodoCumplido(fecha, ahora)) {
        return { calculado: false, guardada: false };
      }

      let guardada = false;
      const historial = await leerHistorial(manager, idCliente);
      if (tieneHistorial(historial)) {
        // En serie: una transacción usa una sola conexión.
        const candidatos = await leerCandidatos(manager);
        const exclusiones = await leerExclusiones(manager, idCliente);
        const anterior = await leerUltimaRecomendacion(manager, idCliente);
        const elegidos = puntuar(candidatos, historial, exclusiones);
        const anteriores = anterior?.vuelos.map((v) => v.codigo) ?? [];
        if (
          esNueva(
            anteriores,
            elegidos.map((v) => v.codigo),
          )
        ) {
          await this.guardar(manager, idCliente, elegidos, opciones.vista);
          guardada = true;
        }
      }
      await manager.query(
        `UPDATE cliente SET fecha_calculo_recomendacion = $2 WHERE id_cliente = $1`,
        [idCliente, ahora],
      );
      return { calculado: true, guardada };
    });
  }

  /** Abrir `/recomendaciones` (CU-30): calcula si toca, la deja vista y devuelve la lista válida. */
  async abrir(idCliente: string): Promise<RecomendacionesDto> {
    const resultado = await this.calcularParaCliente(idCliente, {
      forzar: false,
      vista: true,
    });
    return this.responder(idCliente, resultado.guardada);
  }

  /** «Actualizar»: fuerza el cálculo (RV14). `nueva` dice si trajo algo distinto (P9a). */
  async actualizar(idCliente: string): Promise<RecomendacionesDto> {
    const resultado = await this.calcularParaCliente(idCliente, {
      forzar: true,
      vista: true,
    });
    return this.responder(idCliente, resultado.guardada);
  }

  /**
   * Sección de Buscar vuelos (P3a): no calcula. `aviso` se lee antes de marcar;
   * la recomendación solo queda vista si hay vuelos válidos que mostrar.
   */
  async seccion(idCliente: string): Promise<SeccionRecomendacionesDto> {
    const ultima = await leerUltimaRecomendacion(this.dataSource, idCliente);
    const vuelos = await this.vuelosValidos(idCliente, ultima);
    const aviso = ultima !== null && !ultima.vista && vuelos.length > 0;
    if (vuelos.length > 0) {
      await this.marcarVista(idCliente);
    }
    return { aviso, vuelos };
  }

  /** Aviso del inicio: última recomendación sin ver con al menos un vuelo válido. */
  async aviso(idCliente: string): Promise<AvisoRecomendacionesDto> {
    const ultima = await leerUltimaRecomendacion(this.dataSource, idCliente);
    if (ultima === null || ultima.vista) {
      return { aviso: false };
    }
    const vuelos = await this.vuelosValidos(idCliente, ultima);
    return { aviso: vuelos.length > 0 };
  }

  /**
   * Vuelos de una recomendación que hoy siguen siendo válidos (P2a), del mayor
   * puntaje al menor y, en empate, por la salida más cercana. Lo usan la página,
   * la sección, el aviso y el correo.
   */
  async vuelosValidos(
    idCliente: string,
    recomendacion: RecomendacionGuardada | null,
    ejecutor: Ejecutor = this.dataSource,
  ): Promise<VueloRecomendadoDto[]> {
    const filas = await this.filasValidas(ejecutor, idCliente, recomendacion);
    return filas.map((f) => this.aDto(f));
  }

  /** Las filas crudas de `vuelosValidos`, ordenadas; las usa el correo. */
  async filasValidas(
    ejecutor: Ejecutor,
    idCliente: string,
    recomendacion: RecomendacionGuardada | null,
  ): Promise<FilaVueloRecomendable[]> {
    if (recomendacion === null || recomendacion.vuelos.length === 0) {
      return [];
    }
    const puntajes = new Map(
      recomendacion.vuelos.map((v) => [v.codigo, v.puntaje]),
    );
    const filas = await leerVuelosValidos(
      ejecutor,
      idCliente,
      recomendacion.vuelos.map((v) => v.codigo),
    );
    return filas.sort(
      (a, b) =>
        (puntajes.get(Number(b.codigo_vuelo)) ?? 0) -
          (puntajes.get(Number(a.codigo_vuelo)) ?? 0) ||
        new Date(a.salida).getTime() - new Date(b.salida).getTime() ||
        Number(a.codigo_vuelo) - Number(b.codigo_vuelo),
    );
  }

  /** Pasa a vista las recomendaciones del cliente sin ver; sin bloqueo (plan §6). */
  async marcarVista(idCliente: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE recomendacion SET vista = true WHERE id_cliente = $1 AND NOT vista`,
      [idCliente],
    );
  }

  private async responder(
    idCliente: string,
    nueva: boolean,
  ): Promise<RecomendacionesDto> {
    // P6a: se evalúa en cada apertura, haya o no una recomendación guardada.
    const historial = await leerHistorial(this.dataSource, idCliente);
    if (!tieneHistorial(historial)) {
      await this.marcarVista(idCliente);
      return { estado: 'SIN_HISTORIAL', vuelos: [], nueva: false };
    }
    const ultima = await leerUltimaRecomendacion(this.dataSource, idCliente);
    const vuelos = await this.vuelosValidos(idCliente, ultima);
    await this.marcarVista(idCliente);
    return {
      estado: vuelos.length > 0 ? 'CON_VUELOS' : 'SIN_VUELOS',
      vuelos,
      nueva,
    };
  }

  private async guardar(
    manager: Ejecutor,
    idCliente: string,
    elegidos: { codigo: number; puntaje: number }[],
    vista: boolean,
  ): Promise<void> {
    const filas = await manager.query<{ id_recomendacion: string }[]>(
      `INSERT INTO recomendacion (id_cliente, vista) VALUES ($1, $2)
       RETURNING id_recomendacion`,
      [idCliente, vista],
    );
    await manager.query(
      `INSERT INTO recomendacion_vuelo (id_recomendacion, codigo_vuelo, puntaje)
       SELECT $1, t.codigo, t.puntaje
         FROM unnest($2::int[], $3::int[]) AS t(codigo, puntaje)`,
      [
        filas[0].id_recomendacion,
        elegidos.map((v) => v.codigo),
        elegidos.map((v) => v.puntaje),
      ],
    );
  }

  /** Tarjeta del vuelo: el «desde» es la económica si tiene cupo y, si no, la primera (D6). */
  aDto(f: FilaVueloRecomendable): VueloRecomendadoDto {
    const conEconomica = Number(f.cupos_economica) > 0;
    return {
      codigo: Number(f.codigo_vuelo),
      tipo: f.tipo,
      origen: f.origen,
      destino: f.destino,
      salida: horaVuelo(new Date(f.salida), f.zona_origen, f.origen),
      claseDesde: conEconomica ? Clase.ECONOMICA : Clase.PRIMERA,
      costoDesde: Number(conEconomica ? f.costo_economica : f.costo_primera),
      promocion: f.promocion,
      precioDesde: Number(conEconomica ? f.precio_economica : f.precio_primera),
      imagenUrl: this.almacenamiento.urlImagenVuelo(f.imagen, f.destino),
    };
  }
}
