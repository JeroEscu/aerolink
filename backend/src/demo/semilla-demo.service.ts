import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DataSource, EntityManager } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { Clase } from '../common/enums/clase.enum';
import { generarHash } from '../common/seguridad/contrasenas';
import { esContrasenaValida } from '../common/validaciones/contrasena';
import { CAPACIDAD, ULTIMA_SILLA_PRIMERA } from '../vuelos/constantes-vuelos';
import { horaVuelo } from '../vuelos/dominio/hora-vuelo';
import { precioFinalSql, porcentajeVigenteSql } from '../vuelos/dominio/precio';
import {
  PuntoRuta,
  calcularDuracionMinutos,
  calcularLlegada,
  deducirTipoVuelo,
} from '../vuelos/dominio/ruta';
import {
  contenidoNoticiaPromocion,
  contenidoNoticiaVuelo,
  tituloNoticiaPromocion,
  tituloNoticiaVuelo,
} from '../noticias/plantillas-noticia';
import { formatearCodigoReserva } from '../reservas/codigo-reserva';
import {
  CIUDADES_DEMO,
  CLIENTES_DEMO,
  CLIENTE_COMPRADOR_DEMO,
  DOMINIO_DEMO,
  IMAGENES_DEMO,
  LUGAR_DEMO,
  SALDO_TARJETA_DEMO,
  VUELOS_DEMO,
  VueloDemo,
  documentoDemo,
  lotesDeReservas,
  salidaDemo,
} from './datos-demo';

/** Error esperado de `seed:demo`: el script imprime su mensaje y sale con código 1. */
export class ErrorSemillaDemo extends Error {}

/** `backend/semillas/imagenes`, igual desde `src/` y desde `dist/`. */
export const CARPETA_IMAGENES_DEMO = join(
  __dirname,
  '..',
  '..',
  'semillas',
  'imagenes',
);

/** Tablas de datos de vuelos, de las dependientes a las de las que dependen (plan §8). */
const TABLAS_A_BORRAR = [
  'resolucion_afectacion',
  'movimiento_financiero',
  'tiquete',
  'reserva',
  'viajero',
  'noticia',
  'promocion',
  'silla',
  'vuelo',
] as const;

/** Minutos entre noticias consecutivas, hacia el pasado, para que no tengan la misma fecha. */
const MINUTOS_ENTRE_NOTICIAS = 45;

interface FilaCiudad extends PuntoRuta {
  id_ciudad: string;
  nombre: string;
  zona_horaria: string;
}

interface CiudadDemo extends PuntoRuta {
  id: string;
  nombre: string;
  zona: string;
}

/** Vuelo con todo calculado para insertarlo. */
interface VueloPreparado {
  demo: VueloDemo;
  origen: CiudadDemo;
  destino: CiudadDemo;
  tipo: string;
  salida: Date;
  duracion: number;
  llegada: Date;
}

interface Preparado {
  vuelos: VueloPreparado[];
  hashes: string[];
  claves: Map<string, string>;
  ahora: Date;
}

/**
 * `seed:demo` (BD-5, T5): borra y recrea los datos de vuelos y los clientes
 * `@example.test` con vuelos, ventas, promociones y noticias de muestra.
 * Inserta directo con SQL parametrizado: no usa `NoticiasService` ni
 * `CorreoService`, así que no envía correos. Solo a mano; se niega con
 * `NODE_ENV=production`.
 */
@Injectable()
export class SemillaDemoService {
  private readonly logger = new Logger(SemillaDemoService.name);

  constructor(
    private readonly config: ConfigService,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly almacenamiento: AlmacenamientoService,
  ) {}

  /**
   * Paso 1: se niega, sin tocar nada, con `NODE_ENV=production` o si falta
   * `DEMO_CONTRASENA` o no cumple el formato de SEG-1. Devuelve la contraseña.
   * El mensaje nunca incluye el valor.
   */
  comprobarEntorno(): string {
    if (this.config.get<string>('NODE_ENV') === 'production') {
      throw new ErrorSemillaDemo(
        'seed:demo no se puede ejecutar con NODE_ENV=production.',
      );
    }
    const contrasena = this.config.get<string>('DEMO_CONTRASENA');
    if (!contrasena || contrasena.trim() === '') {
      throw new ErrorSemillaDemo(
        'Falta la variable de entorno DEMO_CONTRASENA (contraseña de los clientes de prueba).',
      );
    }
    if (!esContrasenaValida(contrasena)) {
      throw new ErrorSemillaDemo(
        'DEMO_CONTRASENA no cumple el formato: de 8 a 64 caracteres, con mayúscula, minúscula, número y un carácter especial.',
      );
    }
    return contrasena;
  }

  /** Corre los 4 pasos del plan §8 y devuelve un resumen para imprimir. */
  async ejecutar(ahora: Date = new Date()): Promise<string> {
    const contrasena = this.comprobarEntorno(); // paso 1
    const vuelos = await this.prepararVuelos(ahora);
    const hashes = await Promise.all(
      CLIENTES_DEMO.map(() => generarHash(contrasena)),
    );
    const claves = await this.subirImagenes(); // paso 2

    let anteriores: string[];
    try {
      // Paso 3: una sola transacción.
      anteriores = await this.dataSource.transaction((manager) =>
        this.recrear(manager, { vuelos, hashes, claves, ahora }),
      );
    } catch (error) {
      await this.borrarImagenes([...claves.values()]);
      throw error;
    }

    await this.borrarImagenes(anteriores); // paso 4
    const reservas = lotesDeReservas().length;
    return [
      `Datos de demostración listos: ${vuelos.length} vuelos, ${reservas} reservas pagadas y ${CLIENTES_DEMO.length} clientes de prueba.`,
      `Clientes: ${CLIENTES_DEMO.map((c) => c.usuario).join(' y ')} (contraseña: la de DEMO_CONTRASENA).`,
    ].join('\n');
  }

  /** Busca las ciudades por nombre y calcula tipo, duración, salida y llegada de cada vuelo. */
  private async prepararVuelos(ahora: Date): Promise<VueloPreparado[]> {
    const filas: FilaCiudad[] = await this.dataSource.query(
      `SELECT id_ciudad, nombre, codigo_pais AS "codigoPais", latitud, longitud,
                zona_horaria, habilitada_internacional AS "habilitadaInternacional"
         FROM ciudad WHERE nombre = ANY($1)`,
      [[...CIUDADES_DEMO]],
    );
    const ciudades = new Map<string, CiudadDemo>(
      filas.map((f) => [
        f.nombre,
        {
          id: f.id_ciudad,
          nombre: f.nombre,
          zona: f.zona_horaria,
          codigoPais: f.codigoPais,
          latitud: f.latitud,
          longitud: f.longitud,
          habilitadaInternacional: f.habilitadaInternacional,
        },
      ]),
    );
    const faltan = CIUDADES_DEMO.filter((n) => !ciudades.has(n));
    if (faltan.length > 0) {
      throw new ErrorSemillaDemo(
        `Faltan ciudades en la base: ${faltan.join(', ')}. ¿Se aplicaron las migraciones?`,
      );
    }
    return VUELOS_DEMO.map((demo) => {
      const origen = ciudades.get(demo.origen)!;
      const destino = ciudades.get(demo.destino)!;
      const tipo = deducirTipoVuelo(origen, destino);
      if (!tipo) {
        throw new ErrorSemillaDemo(
          `La ruta ${demo.origen} → ${demo.destino} de la semilla no es válida.`,
        );
      }
      const duracion = calcularDuracionMinutos(origen, destino);
      const salida = salidaDemo(demo, origen.zona, ahora);
      return {
        demo,
        origen,
        destino,
        tipo,
        salida,
        duracion,
        llegada: calcularLlegada(salida, duracion),
      };
    });
  }

  /**
   * Paso 2: sube las 3 imágenes con el servicio de almacenamiento (valida tipo
   * y 2 MB, local o bucket según `STORAGE_MODE`). Si una falla, borra las ya
   * subidas y termina sin tocar la base. Devuelve archivo → clave.
   */
  private async subirImagenes(): Promise<Map<string, string>> {
    const claves = new Map<string, string>();
    for (const archivo of IMAGENES_DEMO) {
      try {
        const buffer = await readFile(join(CARPETA_IMAGENES_DEMO, archivo));
        const { clave } = await this.almacenamiento.guardarImagenVuelo({
          buffer,
          size: buffer.length,
        });
        claves.set(archivo, clave);
      } catch {
        await this.borrarImagenes([...claves.values()]);
        throw new ErrorSemillaDemo(
          `No se pudo subir la imagen de muestra ${archivo}. No se tocó la base de datos.`,
        );
      }
    }
    return claves;
  }

  /** Borra imágenes por clave; un fallo solo se registra, sin claves ni detalles. */
  private async borrarImagenes(claves: string[]): Promise<void> {
    for (const clave of claves) {
      try {
        await this.almacenamiento.borrarImagenVuelo(clave);
      } catch {
        this.logger.warn(
          'No se pudo borrar una imagen de vuelo del almacenamiento.',
        );
      }
    }
  }

  /** Paso 3, dentro de la transacción. Devuelve las claves de imagen de los vuelos anteriores. */
  private async recrear(m: EntityManager, datos: Preparado): Promise<string[]> {
    const filasImagen: { imagen: string }[] = await m.query(
      `SELECT imagen FROM vuelo WHERE imagen IS NOT NULL`,
    );
    const anteriores = filasImagen.map((f) => f.imagen);

    for (const tabla of TABLAS_A_BORRAR) {
      await m.query(`DELETE FROM ${tabla}`);
    }
    await this.borrarClientesDemo(m);

    const { idComprador, idTarjetaComprador } = await this.crearClientes(
      m,
      datos.hashes,
    );
    const codigos = await this.crearVuelos(m, datos);
    await this.crearVentas(m, codigos, idComprador, idTarjetaComprador);
    return anteriores;
  }

  /** Borra los clientes `@example.test` de tipo CLIENTE con sus tarjetas y búsquedas. */
  private async borrarClientesDemo(m: EntityManager): Promise<void> {
    const demo = `SELECT id_usuario FROM usuario
                  WHERE tipo = 'CLIENTE' AND lower(correo) LIKE '%' || $1`;
    await m.query(
      `DELETE FROM tarjeta_simulada WHERE id_cliente IN (${demo})`,
      [DOMINIO_DEMO],
    );
    await m.query(`DELETE FROM busqueda WHERE id_cliente IN (${demo})`, [
      DOMINIO_DEMO,
    ]);
    await m.query(`DELETE FROM cliente WHERE id_cliente IN (${demo})`, [
      DOMINIO_DEMO,
    ]);
    await m.query(
      `DELETE FROM usuario WHERE tipo = 'CLIENTE' AND lower(correo) LIKE '%' || $1`,
      [DOMINIO_DEMO],
    );
  }

  /** Crea los clientes de prueba con una tarjeta de crédito cada uno. */
  private async crearClientes(
    m: EntityManager,
    hashes: string[],
  ): Promise<{ idComprador: string; idTarjetaComprador: string }> {
    let idComprador = '';
    let idTarjetaComprador = '';
    for (const [i, c] of CLIENTES_DEMO.entries()) {
      const usuario: { id_usuario: string }[] = await m.query(
        `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, estado, tipo_documento, dni,
                              nombres, apellidos, fecha_nacimiento, codigo_pais_nacimiento,
                              codigo_departamento_nacimiento, codigo_municipio_nacimiento,
                              direccion_facturacion, genero, fecha_aceptacion_datos)
         VALUES ('CLIENTE', $1, $2, $3, 'ACTIVO', 'CEDULA_CIUDADANIA', $4, $5, $6, $7, $8, $9, $10,
                 $11, $12, now())
         RETURNING id_usuario`,
        [
          c.usuario,
          c.correo,
          hashes[i],
          c.dni,
          c.nombres,
          c.apellidos,
          c.fechaNacimiento,
          LUGAR_DEMO.pais,
          LUGAR_DEMO.departamento,
          LUGAR_DEMO.municipio,
          c.direccionFacturacion,
          c.genero,
        ],
      );
      const id = usuario[0].id_usuario;
      await m.query(
        `INSERT INTO cliente (id_cliente, suscrito_noticias) VALUES ($1, false)`,
        [id],
      );
      const tarjeta: { id_tarjeta: string }[] = await m.query(
        `INSERT INTO tarjeta_simulada (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
         VALUES ($1, $2, '2032-12-31', $3, 'CREDITO', $4)
         RETURNING id_tarjeta`,
        [id, c.numeroTarjeta, c.titularTarjeta, SALDO_TARJETA_DEMO],
      );
      if (c.usuario === CLIENTE_COMPRADOR_DEMO) {
        idComprador = id;
        idTarjetaComprador = tarjeta[0].id_tarjeta;
      }
    }
    return { idComprador, idTarjetaComprador };
  }

  /** Inserta vuelos (en orden), sillas, promociones y noticias. Devuelve número de la tabla → código. */
  private async crearVuelos(
    m: EntityManager,
    datos: Preparado,
  ): Promise<Map<number, number>> {
    const codigos = new Map<number, number>();
    for (const v of datos.vuelos) {
      const d = v.demo;
      const imagen = d.imagen ? (datos.claves.get(d.imagen) ?? null) : null;
      const filas: { codigo_vuelo: number }[] = await m.query(
        `INSERT INTO vuelo (id_ciudad_origen, id_ciudad_destino, tipo, salida, duracion_minutos,
                            llegada, costo_economica, costo_primera, estado, imagen)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING codigo_vuelo`,
        [
          v.origen.id,
          v.destino.id,
          v.tipo,
          v.salida,
          v.duracion,
          v.llegada,
          d.costoEconomica,
          d.costoPrimera,
          d.estado,
          imagen,
        ],
      );
      const codigo = filas[0].codigo_vuelo;
      codigos.set(d.numero, codigo);
      const tipo = v.tipo as keyof typeof CAPACIDAD;
      await m.query(
        `INSERT INTO silla (codigo_vuelo, numero, clase)
         SELECT $1, n, CASE WHEN n <= $2 THEN 'PRIMERA' ELSE 'ECONOMICA' END
         FROM generate_series(1, $3::int) n`,
        [codigo, ULTIMA_SILLA_PRIMERA[tipo], CAPACIDAD[tipo]],
      );

      const salidaHora = horaVuelo(v.salida, v.origen.zona, v.origen.nombre);
      // Noticias en el pasado, más recientes cuanto mayor el número del vuelo.
      const publicada = new Date(
        datos.ahora.getTime() -
          (datos.vuelos.length + 1 - d.numero) *
            MINUTOS_ENTRE_NOTICIAS *
            60_000,
      );
      await m.query(
        `INSERT INTO noticia (tipo, titulo, contenido, fecha_publicacion, codigo_vuelo)
         VALUES ('VUELO', $1, $2, $3, $4)`,
        [
          tituloNoticiaVuelo(v.origen.nombre, v.destino.nombre),
          contenidoNoticiaVuelo(salidaHora, d.costoEconomica),
          publicada,
          codigo,
        ],
      );
      for (const [i, p] of d.promociones.entries()) {
        const promocion: { id_promocion: string }[] = await m.query(
          `INSERT INTO promocion (codigo_vuelo, porcentaje_descuento, activa)
           VALUES ($1, $2, $3) RETURNING id_promocion`,
          [codigo, p.porcentaje, p.activa],
        );
        await m.query(
          `INSERT INTO noticia (tipo, titulo, contenido, fecha_publicacion, codigo_vuelo, id_promocion)
           VALUES ('PROMOCION', $1, $2, $3, $4, $5)`,
          [
            tituloNoticiaPromocion(v.origen.nombre, v.destino.nombre),
            contenidoNoticiaPromocion(p.porcentaje, codigo, salidaHora),
            new Date(publicada.getTime() + (i + 1) * 60_000),
            codigo,
            promocion[0].id_promocion,
          ],
        );
      }
    }
    return codigos;
  }

  /**
   * Reservas PAGADAS de `andres.demo` (de a 5 tiquetes de una clase), sus
   * viajeros (documento `DEMO000001`…), tiquetes con el precio final del momento
   * y un movimiento PAGO por reserva.
   */
  private async crearVentas(
    m: EntityManager,
    codigos: Map<number, number>,
    idComprador: string,
    idTarjeta: string,
  ): Promise<void> {
    const lotes = lotesDeReservas();
    if (lotes.length === 0) {
      return;
    }
    const totalTiquetes = lotes.reduce((s, l) => s + l.cantidad, 0);

    // Viajeros (uno por tiquete) en una sola sentencia.
    const documentos = Array.from({ length: totalTiquetes }, (_, i) =>
      documentoDemo(i + 1),
    );
    const viajeros: { id_viajero: string; documento: string }[] = await m.query(
      `INSERT INTO viajero (documento, nombres, apellidos, fecha_nacimiento, genero, telefono,
                            correo, nombre_contacto, telefono_contacto)
       SELECT d, 'Viajero', 'Demo ' || right(d, 6), DATE '1990-01-01', 'PREFIERO_NO_DECIRLO',
              '3000000000', lower(d) || '${DOMINIO_DEMO}', 'Contacto Demo', '3000000001'
       FROM unnest($1::text[]) AS d
       RETURNING id_viajero, documento`,
      [documentos],
    );
    const idViajero = new Map(viajeros.map((v) => [v.documento, v.id_viajero]));

    // Códigos consecutivos de reserva.
    const numeros: { n: string }[] = await m.query(
      `SELECT nextval('seq_codigo_reserva') AS n FROM generate_series(1, $1::int)`,
      [lotes.length],
    );
    const codigosReserva = numeros.map((f) =>
      formatearCodigoReserva(Number(f.n)),
    );
    const reservas: { id_reserva: string; codigo_reserva: string }[] =
      await m.query(
        `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, estado)
         SELECT x.c, $1::uuid, x.v, 'PAGADA'
         FROM unnest($2::text[], $3::int[]) AS x(c, v)
         RETURNING id_reserva, codigo_reserva`,
        [
          idComprador,
          codigosReserva,
          lotes.map((l) => codigos.get(l.numeroVuelo)),
        ],
      );
    const idReserva = new Map(
      reservas.map((r) => [r.codigo_reserva, r.id_reserva]),
    );

    const reservasTiquete: string[] = [];
    const viajerosTiquete: string[] = [];
    const clasesTiquete: Clase[] = [];
    let consecutivo = 0;
    for (const [i, lote] of lotes.entries()) {
      for (let k = 0; k < lote.cantidad; k += 1) {
        consecutivo += 1;
        reservasTiquete.push(idReserva.get(codigosReserva[i])!);
        viajerosTiquete.push(idViajero.get(documentoDemo(consecutivo))!);
        clasesTiquete.push(lote.clase);
      }
    }
    const porcentaje = porcentajeVigenteSql('vu');
    await m.query(
      `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado)
       SELECT x.r, x.v, x.c,
              CASE x.c WHEN 'PRIMERA' THEN ${precioFinalSql('vu.costo_primera', porcentaje)}
                       ELSE ${precioFinalSql('vu.costo_economica', porcentaje)} END
       FROM unnest($1::uuid[], $2::uuid[], $3::text[]) AS x(r, v, c)
       JOIN reserva rv ON rv.id_reserva = x.r
       JOIN vuelo vu ON vu.codigo_vuelo = rv.codigo_vuelo`,
      [reservasTiquete, viajerosTiquete, clasesTiquete],
    );
    await m.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto)
       SELECT $1::uuid, r.id_reserva, 'PAGO', sum(t.precio_pagado)
       FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.id_cliente = $2::uuid
       GROUP BY r.id_reserva`,
      [idTarjeta, idComprador],
    );
  }
}
