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
  contenidoNoticiaCancelacion,
  contenidoNoticiaPromocion,
  contenidoNoticiaVuelo,
  tituloNoticiaCancelacion,
  tituloNoticiaPromocion,
  tituloNoticiaVuelo,
} from '../noticias/plantillas-noticia';
import { formatearCodigoReserva } from '../reservas/codigo-reserva';
import {
  CIUDADES_DEMO,
  CLIENTES_DEMO,
  ClienteDemo,
  DOMINIO_DEMO,
  IMAGENES_DEMO,
  LUGAR_DEMO,
  ReservaDemo,
  SALDO_TARJETA_DEMO,
  VUELOS_DEMO,
  VueloDemo,
  compradoresDemo,
  reservasDemo,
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
  /** Un solo hash argon2 para todos los clientes de prueba (misma contraseña). */
  hash: string;
  claves: Map<string, string>;
  ahora: Date;
}

/** Cliente sembrado: su id y el de su única tarjeta. */
interface ClienteSembrado {
  id: string;
  idTarjeta: string;
}

/**
 * `seed:demo` (BD-5, T5): borra y recrea los datos de vuelos y los clientes
 * `@example.test` con vuelos, ventas, reservas sin pagar, una cancelación por
 * fuerza mayor ya hecha, promociones y noticias de muestra (un cliente por reserva).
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
    const hash = await generarHash(contrasena);
    const claves = await this.subirImagenes(); // paso 2

    let anteriores: string[];
    try {
      // Paso 3: una sola transacción.
      anteriores = await this.dataSource.transaction((manager) =>
        this.recrear(manager, { vuelos, hash, claves, ahora }),
      );
    } catch (error) {
      await this.borrarImagenes([...claves.values()]);
      throw error;
    }

    await this.borrarImagenes(anteriores); // paso 4
    const reservas = reservasDemo();
    const compradores = compradoresDemo(reservas);
    return [
      `Datos de demostración listos: ${vuelos.length} vuelos, ${reservas.length} reservas y ${CLIENTES_DEMO.length + compradores.length} clientes de prueba.`,
      `Clientes: ${CLIENTES_DEMO.map((c) => c.usuario).join(' y ')}, y un comprador por reserva (${compradores[0]?.usuario ?? ''}…) (contraseña: la de DEMO_CONTRASENA).`,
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

    const reservas = reservasDemo();
    await this.crearClientes(m, datos.hash, [
      ...CLIENTES_DEMO,
      ...compradoresDemo(reservas),
    ]);
    const codigos = await this.crearVuelos(m, datos);
    await this.crearReservas(m, codigos, reservas, datos.ahora);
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

  /**
   * Crea los clientes de prueba con una tarjeta de crédito cada uno (saldo
   * `SALDO_TARJETA_DEMO`), en tres sentencias y con un solo hash.
   */
  private async crearClientes(
    m: EntityManager,
    hash: string,
    clientes: readonly ClienteDemo[],
  ): Promise<Map<string, ClienteSembrado>> {
    const col = <T>(f: (c: ClienteDemo) => T): T[] => clientes.map(f);
    const usuarios: { id_usuario: string; usuario: string }[] = await m.query(
      `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, estado, tipo_documento, dni,
                            nombres, apellidos, fecha_nacimiento, codigo_pais_nacimiento,
                            codigo_departamento_nacimiento, codigo_municipio_nacimiento,
                            direccion_facturacion, genero, fecha_aceptacion_datos)
       SELECT 'CLIENTE', u.usuario, u.correo, $1, 'ACTIVO', 'CEDULA_CIUDADANIA', u.dni,
              u.nombres, u.apellidos, u.fecha_nacimiento::date, $2, $3, $4,
              u.direccion, u.genero, now()
       FROM unnest($5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[],
                   $11::text[], $12::text[])
            AS u(usuario, correo, dni, nombres, apellidos, fecha_nacimiento, direccion, genero)
       RETURNING id_usuario, usuario`,
      [
        hash,
        LUGAR_DEMO.pais,
        LUGAR_DEMO.departamento,
        LUGAR_DEMO.municipio,
        col((c) => c.usuario),
        col((c) => c.correo),
        col((c) => c.dni),
        col((c) => c.nombres),
        col((c) => c.apellidos),
        col((c) => c.fechaNacimiento),
        col((c) => c.direccionFacturacion),
        col((c) => c.genero),
      ],
    );
    const idPorUsuario = new Map(
      usuarios.map((u) => [u.usuario, u.id_usuario]),
    );
    const ids = clientes.map((c) => idPorUsuario.get(c.usuario)!);
    await m.query(
      `INSERT INTO cliente (id_cliente, suscrito_noticias)
       SELECT x, false FROM unnest($1::uuid[]) AS x`,
      [ids],
    );
    const tarjetas: { id_tarjeta: string; id_cliente: string }[] =
      await m.query(
        `INSERT INTO tarjeta_simulada (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
       SELECT t.id_cliente, t.numero, DATE '2032-12-31', t.titular, 'CREDITO', $1::numeric
       FROM unnest($2::uuid[], $3::text[], $4::text[]) AS t(id_cliente, numero, titular)
       RETURNING id_tarjeta, id_cliente`,
        [
          SALDO_TARJETA_DEMO,
          ids,
          col((c) => c.numeroTarjeta),
          col((c) => c.titularTarjeta),
        ],
      );
    const tarjetaDe = new Map(
      tarjetas.map((t) => [t.id_cliente, t.id_tarjeta]),
    );
    return new Map(
      clientes.map((c, i) => [
        c.usuario,
        { id: ids[i], idTarjeta: tarjetaDe.get(ids[i])! },
      ]),
    );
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
      if (d.cancelacionSembrada) {
        await m.query(
          `INSERT INTO noticia (tipo, titulo, contenido, fecha_publicacion, codigo_vuelo)
           VALUES ('CANCELACION', $1, $2, $3, $4)`,
          [
            tituloNoticiaCancelacion(codigo),
            contenidoNoticiaCancelacion(
              v.origen.nombre,
              v.destino.nombre,
              salidaHora,
              d.cancelacionSembrada.motivo,
            ),
            new Date(datos.ahora.getTime() - 60_000),
            codigo,
          ],
        );
      }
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
   * Reservas de la semilla (un comprador por reserva), sus viajeros (documento
   * `DEMO000001`…, uno por persona), tiquetes con el precio final del momento,
   * un movimiento PAGO por reserva PAGADA original (el saldo de la tarjeta **no**
   * se descuenta) y la cancelación sembrada: reserva derivada con `id_reserva_origen`,
   * sin PAGO propio, y las resoluciones REUBICAR de la de origen.
   */
  private async crearReservas(
    m: EntityManager,
    codigos: Map<number, number>,
    reservas: ReservaDemo[],
    ahora: Date,
  ): Promise<void> {
    if (reservas.length === 0) {
      return;
    }
    const clientes: { id_usuario: string; usuario: string }[] = await m.query(
      `SELECT id_usuario, usuario FROM usuario
       WHERE tipo = 'CLIENTE' AND lower(correo) LIKE '%' || $1`,
      [DOMINIO_DEMO],
    );
    const idCliente = new Map(clientes.map((c) => [c.usuario, c.id_usuario]));

    // Viajeros: uno por documento (la reserva derivada reutiliza los de su origen).
    const anioMenor = ahora.getUTCFullYear() - 9;
    const porDocumento = new Map<string, boolean>();
    for (const r of reservas) {
      for (const t of r.tiquetes) {
        if (!porDocumento.has(t.documento)) {
          porDocumento.set(t.documento, t.menor);
        }
      }
    }
    const documentos = [...porDocumento.keys()];
    const viajeros: { id_viajero: string; documento: string }[] = await m.query(
      `INSERT INTO viajero (documento, nombres, apellidos, fecha_nacimiento, genero, telefono,
                            correo, nombre_contacto, telefono_contacto)
       SELECT d.documento, 'Viajero', 'Demo ' || right(d.documento, 6),
              CASE WHEN d.menor THEN make_date($2::int, 1, 1) ELSE DATE '1990-01-01' END,
              'PREFIERO_NO_DECIRLO', '3000000000', lower(d.documento) || '${DOMINIO_DEMO}',
              'Contacto Demo', '3000000001'
       FROM unnest($1::text[], $3::boolean[]) AS d(documento, menor)
       RETURNING id_viajero, documento`,
      [documentos, anioMenor, documentos.map((d) => porDocumento.get(d))],
    );
    const idViajero = new Map(viajeros.map((v) => [v.documento, v.id_viajero]));

    // Códigos consecutivos de reserva, en el orden de la lista.
    const numeros: { n: string }[] = await m.query(
      `SELECT nextval('seq_codigo_reserva') AS n FROM generate_series(1, $1::int)`,
      [reservas.length],
    );
    const codigosReserva = numeros.map((f) =>
      formatearCodigoReserva(Number(f.n)),
    );

    // Primero las reservas sin origen y después las derivadas, que apuntan a ellas.
    const posiciones = reservas.map((_, i) => i);
    const idReserva = new Map<number, string>();
    for (const derivadas of [false, true]) {
      const lote = posiciones.filter(
        (i) => (reservas[i].indiceOrigen !== undefined) === derivadas,
      );
      if (lote.length === 0) {
        continue;
      }
      const filas: { id_reserva: string; codigo_reserva: string }[] =
        await m.query(
          `INSERT INTO reserva (codigo_reserva, id_cliente, codigo_vuelo, id_reserva_origen,
                                estado, fecha_vencimiento)
           SELECT x.codigo, x.cliente, x.vuelo, x.origen, x.estado,
                  CASE WHEN x.estado = 'RESERVADA'
                       THEN LEAST(now() + interval '7 days', vu.salida) END
           FROM unnest($1::text[], $2::uuid[], $3::int[], $4::uuid[], $5::text[])
                AS x(codigo, cliente, vuelo, origen, estado)
           JOIN vuelo vu ON vu.codigo_vuelo = x.vuelo
           RETURNING id_reserva, codigo_reserva`,
          [
            lote.map((i) => codigosReserva[i]),
            lote.map((i) => idCliente.get(reservas[i].comprador)),
            lote.map((i) => codigos.get(reservas[i].numeroVuelo)),
            lote.map((i) => {
              const o = reservas[i].indiceOrigen;
              return o === undefined ? null : idReserva.get(o);
            }),
            lote.map((i) => reservas[i].estado),
          ],
        );
      const porCodigo = new Map(
        filas.map((f) => [f.codigo_reserva, f.id_reserva]),
      );
      for (const i of lote) {
        idReserva.set(i, porCodigo.get(codigosReserva[i])!);
      }
      // Tiquetes: los de las originales con el precio final del momento; los de
      // las derivadas copian los de su reserva de origen (V10).
      if (!derivadas) {
        const reservasTiquete: string[] = [];
        const viajerosTiquete: string[] = [];
        const clasesTiquete: Clase[] = [];
        for (const i of lote) {
          for (const t of reservas[i].tiquetes) {
            reservasTiquete.push(idReserva.get(i)!);
            viajerosTiquete.push(idViajero.get(t.documento)!);
            clasesTiquete.push(t.clase);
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
      } else {
        await m.query(
          `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado)
           SELECT x.nueva, t.id_viajero, t.clase, t.precio_pagado
           FROM unnest($1::uuid[], $2::uuid[]) AS x(nueva, origen)
           JOIN tiquete t ON t.id_reserva = x.origen`,
          [
            lote.map((i) => idReserva.get(i)),
            lote.map((i) => idReserva.get(reservas[i].indiceOrigen!)),
          ],
        );
      }
    }

    // Un PAGO por reserva PAGADA original, de la tarjeta de su comprador; el saldo no se descuenta.
    await m.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto)
       SELECT tj.id_tarjeta, r.id_reserva, 'PAGO', sum(t.precio_pagado)
       FROM reserva r
       JOIN tiquete t ON t.id_reserva = r.id_reserva
       JOIN tarjeta_simulada tj ON tj.id_cliente = r.id_cliente
       WHERE r.estado = 'PAGADA' AND r.id_reserva_origen IS NULL
       GROUP BY r.id_reserva, tj.id_tarjeta`,
    );

    // Resoluciones REUBICAR de las reservas cuyo vuelo se canceló por fuerza mayor.
    const reubicadas = posiciones.filter(
      (i) => reservas[i].reubicadaAVuelo !== undefined,
    );
    for (const i of reubicadas) {
      await m.query(
        `INSERT INTO resolucion_afectacion (id_tiquete, tipo, codigo_vuelo_nuevo)
         SELECT id_tiquete, 'REUBICAR', $2::int FROM tiquete WHERE id_reserva = $1::uuid`,
        [idReserva.get(i), codigos.get(reservas[i].reubicadaAVuelo!)],
      );
    }
  }
}
