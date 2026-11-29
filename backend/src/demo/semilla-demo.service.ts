import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DataSource, EntityManager } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { CARPETA_IMAGENES_SEMILLA } from '../almacenamiento/imagenes-predeterminadas';
import { Clase } from '../common/enums/clase.enum';
import { generarHash } from '../common/seguridad/contrasenas';
import { esContrasenaValida } from '../common/validaciones/contrasena';
import { encadenarSaldos } from '../finanzas/dominio/saldos';
import {
  CAPACIDAD,
  ULTIMA_SILLA_PRIMERA,
  VISIBILIDAD_HORAS,
} from '../vuelos/constantes-vuelos';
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
  ACTIVIDAD_RECOMENDACIONES_DEMO,
  ADMIN_DEMO,
  CLIENTE_RECOMENDACIONES_DEMO,
  CIUDADES_DEMO,
  CLIENTE_MENSAJES_DEMO,
  CLIENTE_COMPRADOR_DEMO,
  CLIENTES_DEMO,
  ClienteDemo,
  DOMINIO_DEMO,
  IMAGENES_DEMO,
  DIAS_RECARGA_DEMO,
  LAURA,
  LUGAR_DEMO,
  MENSAJES_DEMO,
  RECARGA_INICIAL_DEMO,
  ReservaDemo,
  TiqueteSembradoDemo,
  VUELOS_DEMO,
  VueloDemo,
  compraCheckInDemo,
  compradoresDemo,
  fechaCancelacionDemo,
  fechaNacimientoDemo,
  reservasDemo,
  salidaDemo,
  vencimientoTarjetaDemo,
} from './datos-demo';

/** Error esperado de `seed:demo`: el script imprime su mensaje y sale con código 1. */
export class ErrorSemillaDemo extends Error {}

/** Tablas de datos de vuelos, de las dependientes a las de las que dependen (plan §8). */
const TABLAS_A_BORRAR = [
  'recomendacion_vuelo',
  'recomendacion',
  'checkin',
  'resolucion_afectacion',
  'movimiento_financiero',
  'tiquete',
  'reserva',
  'carrito',
  'viajero',
  'tarjeta_simulada',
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

/** Cliente sembrado: su id y el de la tarjeta con la que paga (la primera con RECARGA); `null` si no tiene tarjetas (mateo.demo, 016). */
interface ClienteSembrado {
  id: string;
  idTarjeta: string | null;
}

/**
 * `seed:demo` (BD-5, T5): borra y recrea los datos de vuelos y los clientes
 * `@example.test` con vuelos, ventas, reservas sin pagar, una cancelación por
 * fuerza mayor ya resuelta por su comprador, otra pendiente de solución y otra
 * reembolsada automáticamente (020), promociones y noticias de muestra (un cliente
 * por reserva).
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
      `Clientes: ${CLIENTES_DEMO.map((c) => c.usuario).join(', ')}, y un comprador por reserva (${compradores[0]?.usuario ?? ''}…) (contraseña: la de DEMO_CONTRASENA).`,
      `Z3: ${LAURA.usuario} (reservas, compras, carrito, tarjeta vencida) y mateo.demo (menor de edad).`,
      `Mensajes: ${CLIENTE_MENSAJES_DEMO} tiene un mensaje respondido y uno pendiente; responde ${ADMIN_DEMO.usuario} (administrador de demostración: se crea solo si no existe, con la contraseña de DEMO_CONTRASENA, y no se borra al repetir la semilla).`,
      `Recomendaciones: ${CLIENTE_RECOMENDACIONES_DEMO} tiene 2 compras de hace ${ACTIVIDAD_RECOMENDACIONES_DEMO.diasDesdeCompras} días, 3 búsquedas y ${ACTIVIDAD_RECOMENDACIONES_DEMO.horasSinActividad} h sin actividad. Corre \`npm run recomendaciones:generar\` con MAIL_MODE=consola para ver su correo en la terminal (con brevo no se envía: es @example.test); en la página, entra como ${CLIENTE_RECOMENDACIONES_DEMO}. Para ver un correo real, ejecuta el script con una cuenta tuya con historial, 24 h sin actividad y MAIL_MODE=brevo (envía correos reales).`,
      `Fuerza mayor: ${CLIENTE_COMPRADOR_DEMO} tiene una compra con solución elegida, una pendiente de elegir y una reembolsada automáticamente.`,
      ...(await this.resumenCheckIn(reservas)),
    ].join('\n');
  }

  /**
   * Check-in (022, CL3): vuelos a 3 días (aún no habilitado), a 20 h con una
   * compra pagada de 3 viajeros (abierto) y a 40 min (cerrado), con el código
   * de reserva y el documento de los 3 viajeros para probar `/check-in`.
   */
  private async resumenCheckIn(reservas: ReservaDemo[]): Promise<string[]> {
    const compra = compraCheckInDemo(reservas);
    const documentos = compra.tiquetes.map((t) => t.documento);
    const filas: { codigo_reserva: string }[] = await this.dataSource.query(
      `SELECT DISTINCT r.codigo_reserva
       FROM reserva r
       JOIN tiquete t ON t.id_reserva = r.id_reserva
       JOIN viajero v ON v.id_viajero = t.id_viajero
       WHERE r.estado = 'PAGADA' AND r.id_reserva_origen IS NULL
         AND v.documento = ANY($1)`,
      [documentos],
    );
    return [
      'Check-in: vuelo en 3 días (aún no habilitado), vuelo en 20 h (abierto) y vuelo en 40 min (cerrado).',
      `Check-in abierto: reserva ${filas[0]?.codigo_reserva ?? '(no encontrada)'} con los documentos ${documentos.join(', ')}.`,
    ];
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
        const buffer = await readFile(join(CARPETA_IMAGENES_SEMILLA, archivo));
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

    // Clarificación 11: se borran las tarjetas, los movimientos, los viajeros y
    // los carritos de todos los clientes, no solo los de prueba.
    for (const tabla of TABLAS_A_BORRAR) {
      await m.query(`DELETE FROM ${tabla}`);
    }
    await this.borrarClientesDemo(m);
    // Las recomendaciones se borraron con los vuelos: que todos vuelvan a calcular (026).
    await m.query(`UPDATE cliente SET fecha_calculo_recomendacion = NULL`);

    const reservas = reservasDemo();
    const clientes = await this.crearClientes(
      m,
      datos.hash,
      [...CLIENTES_DEMO, ...compradoresDemo(reservas)],
      datos.ahora,
    );
    const codigos = await this.crearVuelos(m, datos);
    await this.crearReservas(m, codigos, reservas, clientes, datos.ahora);
    await this.crearMensajes(m, datos, clientes);
    await this.crearActividadRecomendaciones(m, datos, clientes);
    return anteriores;
  }

  /**
   * Actividad de `sofia.demo` (026, plan §8): sus compras quedan con `fecha_pago` de hace
   * más de 7 días (también el PAGO de su billetera), tiene tres búsquedas de los últimos 90
   * días y su última actividad fue hace 48 h. Así `recomendaciones:generar` le calcula y le
   * envía el correo (en `brevo` se omite: es `@example.test`).
   */
  private async crearActividadRecomendaciones(
    m: EntityManager,
    datos: Preparado,
    clientes: Map<string, ClienteSembrado>,
  ): Promise<void> {
    const idCliente = clientes.get(CLIENTE_RECOMENDACIONES_DEMO)?.id;
    if (!idCliente) {
      throw new ErrorSemillaDemo(
        `Falta el cliente ${CLIENTE_RECOMENDACIONES_DEMO} para sembrar las recomendaciones.`,
      );
    }
    const actividad = ACTIVIDAD_RECOMENDACIONES_DEMO;
    const horas = (n: number): number => n * 3_600_000;
    const pago = new Date(
      datos.ahora.getTime() - horas(24 * actividad.diasDesdeCompras),
    );
    await m.query(
      `WITH fechas AS (
         SELECT mf.id_reserva,
                $2::timestamptz + row_number() OVER (ORDER BY mf.numero) * interval '1 minute' AS f
         FROM movimiento_financiero mf JOIN reserva r ON r.id_reserva = mf.id_reserva
         WHERE r.id_cliente = $1 AND mf.tipo = 'PAGO'
       ), reservas AS (
         UPDATE reserva r SET fecha_creacion = f.f, fecha_pago = f.f
         FROM fechas f WHERE r.id_reserva = f.id_reserva
         RETURNING r.id_reserva
       )
       UPDATE movimiento_financiero mf SET fecha = f.f
       FROM fechas f WHERE mf.id_reserva = f.id_reserva AND mf.tipo = 'PAGO'`,
      [idCliente, pago],
    );
    for (const b of actividad.busquedas) {
      await m.query(
        `INSERT INTO busqueda (id_cliente, criterios, fecha_hora)
         SELECT $1, jsonb_build_object('origen', o.id_ciudad::text, 'destino', d.id_ciudad::text),
                $4::timestamptz
         FROM ciudad o, ciudad d WHERE o.nombre = $2 AND d.nombre = $3`,
        [
          idCliente,
          b.origen,
          b.destino,
          new Date(datos.ahora.getTime() - horas(24 * b.haceDias)),
        ],
      );
    }
    await m.query(
      `UPDATE usuario SET fecha_ultima_actividad = $2 WHERE id_usuario = $1`,
      [
        idCliente,
        new Date(datos.ahora.getTime() - horas(actividad.horasSinActividad)),
      ],
    );
  }

  /**
   * Borra los mensajes y luego los clientes `@example.test` de tipo CLIENTE con sus
   * búsquedas (las tarjetas ya se borraron). Los mensajes se borran en una sola
   * sentencia (la FK entre respuesta y original se comprueba al final) y solo los de
   * estos clientes; los de clientes reales no se tocan.
   */
  private async borrarClientesDemo(m: EntityManager): Promise<void> {
    const demo = `SELECT id_usuario FROM usuario
                  WHERE tipo = 'CLIENTE' AND lower(correo) LIKE '%' || $1`;
    await m.query(`DELETE FROM mensaje WHERE id_cliente IN (${demo})`, [
      DOMINIO_DEMO,
    ]);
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
   * Muro de `camila.demo` (024, CL3): un mensaje respondido por `admin.demo`, con la
   * respuesta ya vista, y uno PENDIENTE.
   */
  private async crearMensajes(
    m: EntityManager,
    datos: Preparado,
    clientes: Map<string, ClienteSembrado>,
  ): Promise<void> {
    const idCliente = clientes.get(CLIENTE_MENSAJES_DEMO)?.id;
    if (!idCliente) {
      throw new ErrorSemillaDemo(
        `Falta el cliente ${CLIENTE_MENSAJES_DEMO} para sembrar los mensajes.`,
      );
    }
    const hace = (horas: number): Date =>
      new Date(datos.ahora.getTime() - horas * 3_600_000);
    const idAdmin = MENSAJES_DEMO.some((x) => x.respuesta)
      ? await this.administradorDemo(m, datos.hash)
      : null;
    for (const mensaje of MENSAJES_DEMO) {
      const [original]: { id_mensaje: string }[] = await m.query(
        `INSERT INTO mensaje (id_cliente, contenido, fecha_hora, estado)
         VALUES ($1, $2, $3, $4) RETURNING id_mensaje`,
        [
          idCliente,
          mensaje.contenido,
          hace(mensaje.haceHoras),
          mensaje.respuesta ? 'RESPONDIDO' : 'PENDIENTE',
        ],
      );
      if (mensaje.respuesta) {
        await m.query(
          `INSERT INTO mensaje (id_cliente, id_administrador, id_mensaje_original, contenido,
                                fecha_hora, estado, fecha_vista)
           VALUES ($1, $2, $3, $4, $5, 'RESPONDIDO', $6)`,
          [
            idCliente,
            idAdmin,
            original.id_mensaje,
            mensaje.respuesta.contenido,
            hace(mensaje.respuesta.haceHoras),
            hace(mensaje.respuesta.vistaHaceHoras),
          ],
        );
      }
    }
  }

  /**
   * `admin.demo` (D2): devuelve el existente o lo crea ACTIVO con registro completo y la
   * contraseña de `DEMO_CONTRASENA`. Si el usuario o el correo ya los usa otra cuenta que no
   * es un administrador, se detiene.
   */
  private async administradorDemo(
    m: EntityManager,
    hash: string,
  ): Promise<string> {
    const existentes: { id_usuario: string; tipo: string }[] = await m.query(
      `SELECT id_usuario, tipo FROM usuario
       WHERE lower(usuario) = lower($1) OR lower(correo) = lower($2)`,
      [ADMIN_DEMO.usuario, ADMIN_DEMO.correo],
    );
    if (existentes.length > 0) {
      if (existentes.length > 1 || existentes[0].tipo !== 'ADMINISTRADOR') {
        throw new ErrorSemillaDemo(
          `El usuario o el correo de ${ADMIN_DEMO.usuario} ya los usa otra cuenta que no es el administrador de demostración.`,
        );
      }
      return existentes[0].id_usuario;
    }
    const [{ id_usuario }]: { id_usuario: string }[] = await m.query(
      `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, estado, tipo_documento, dni,
                            nombres, apellidos, fecha_nacimiento, codigo_pais_nacimiento,
                            codigo_departamento_nacimiento, codigo_municipio_nacimiento,
                            genero, fecha_aceptacion_datos)
       VALUES ('ADMINISTRADOR', $1, $2, $3, 'ACTIVO', $4, $5, $6, $7, $8::date, $9, $10, $11, $12, now())
       RETURNING id_usuario`,
      [
        ADMIN_DEMO.usuario,
        ADMIN_DEMO.correo,
        hash,
        ADMIN_DEMO.tipoDocumento,
        ADMIN_DEMO.dni,
        ADMIN_DEMO.nombres,
        ADMIN_DEMO.apellidos,
        ADMIN_DEMO.fechaNacimiento,
        LUGAR_DEMO.pais,
        LUGAR_DEMO.departamento,
        LUGAR_DEMO.municipio,
        ADMIN_DEMO.genero,
      ],
    );
    return id_usuario;
  }

  /**
   * Crea los clientes de prueba con sus tarjetas, en pocas sentencias y con un
   * solo hash. Cada tarjeta vigente recibe una RECARGA inicial (W2, clarificación
   * 12) y su saldo es exactamente ese movimiento; la vencida queda sin
   * movimientos.
   */
  private async crearClientes(
    m: EntityManager,
    hash: string,
    clientes: readonly ClienteDemo[],
    ahora: Date,
  ): Promise<Map<string, ClienteSembrado>> {
    const col = <T>(f: (c: ClienteDemo) => T): T[] => clientes.map(f);
    const usuarios: { id_usuario: string; usuario: string }[] = await m.query(
      `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, estado, tipo_documento, dni,
                            nombres, apellidos, fecha_nacimiento, codigo_pais_nacimiento,
                            codigo_departamento_nacimiento, codigo_municipio_nacimiento,
                            direccion_facturacion, genero, fecha_aceptacion_datos)
       SELECT 'CLIENTE', u.usuario, u.correo, $1, 'ACTIVO', u.tipo_documento, u.dni,
              u.nombres, u.apellidos, u.fecha_nacimiento::date, $2, $3, $4,
              u.direccion, u.genero, now()
       FROM unnest($5::text[], $6::text[], $7::text[], $8::text[], $9::text[], $10::text[],
                   $11::text[], $12::text[], $13::text[])
            AS u(usuario, correo, dni, nombres, apellidos, fecha_nacimiento, direccion, genero,
                 tipo_documento)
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
        col((c) => fechaNacimientoDemo(c, ahora)),
        col((c) => c.direccionFacturacion),
        col((c) => c.genero),
        col((c) => c.tipoDocumento),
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

    // Tarjetas: todas con saldo 0; las que tienen RECARGA se actualizan después.
    const planas = clientes.flatMap((c, i) =>
      c.tarjetas.map((t) => ({ cliente: c, idCliente: ids[i], tarjeta: t })),
    );
    const tarjetas: {
      id_tarjeta: string;
      id_cliente: string;
      numero: string;
    }[] = await m.query(
      `INSERT INTO tarjeta_simulada (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
         SELECT t.id_cliente, t.numero, t.vencimiento::date, t.titular, t.tipo, 0
         FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[])
              AS t(id_cliente, numero, vencimiento, titular, tipo)
         RETURNING id_tarjeta, id_cliente, numero`,
      [
        planas.map((x) => x.idCliente),
        planas.map((x) => x.tarjeta.numero),
        planas.map((x) => vencimientoTarjetaDemo(x.tarjeta, ahora)),
        planas.map((x) => x.tarjeta.titular),
        planas.map((x) => x.tarjeta.tipo),
      ],
    );
    const idTarjeta = new Map(
      tarjetas.map((t) => [`${t.id_cliente}|${t.numero}`, t.id_tarjeta]),
    );
    const conRecarga = planas.filter((x) => x.tarjeta.recarga);
    const idsRecarga = conRecarga.map((x) =>
      idTarjeta.get(`${x.idCliente}|${x.tarjeta.numero}`)!,
    );
    const fechaRecarga = new Date(
      ahora.getTime() - DIAS_RECARGA_DEMO * 24 * 3_600_000,
    );
    await m.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, tipo, monto, saldo_posterior, fecha)
       SELECT x, 'RECARGA', $2::numeric, $2::numeric, $3::timestamptz FROM unnest($1::uuid[]) AS x`,
      [idsRecarga, RECARGA_INICIAL_DEMO, fechaRecarga],
    );
    await m.query(
      `UPDATE tarjeta_simulada SET saldo = $2::numeric WHERE id_tarjeta = ANY($1::uuid[])`,
      [idsRecarga, RECARGA_INICIAL_DEMO],
    );

    return new Map(
      clientes.map((c, i) => {
        // Paga con la primera tarjeta con RECARGA (la vencida no se usa).
        const pagadora = c.tarjetas.find((t) => t.recarga);
        return [
          c.usuario,
          {
            id: ids[i],
            idTarjeta: pagadora
              ? idTarjeta.get(`${ids[i]}|${pagadora.numero}`)!
              : null,
          },
        ];
      }),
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
            fechaCancelacionDemo(datos.ahora),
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
   * Reservas de la semilla (un comprador por reserva, salvo las de `laura.demo`),
   * sus viajeros (uno por tiquete, B2; los demás con documento `DEMO000001`… y
   * tipo OTRO), tiquetes con el precio final y el porcentaje del momento, los
   * carritos con sus ítems (sin tiquetes) y un movimiento PAGO por reserva PAGADA
   * original, en orden cronológico por tarjeta, con `saldo_posterior` encadenado
   * y el saldo final de cada tarjeta (W2, W6). Cada cancelación sembrada agrega la
   * reserva derivada con `id_reserva_origen`, sin PAGO propio y con la
   * `fecha_pago` de su origen, y las resoluciones REUBICAR de la de origen (las
   * eligió el comprador). La reserva pendiente no lleva resoluciones y la
   * reembolsada automáticamente, REINTEGRAR automáticas con sus REINTEGRO (020).
   * Fechas: J6 para las RESERVADA y las VENCIDA; las PAGADA se crean y se pagan
   * a la vez, un día antes de ahora o dos días antes de la salida (lo primero).
   */
  private async crearReservas(
    m: EntityManager,
    codigos: Map<number, number>,
    reservas: ReservaDemo[],
    clientes: Map<string, ClienteSembrado>,
    ahora: Date,
  ): Promise<void> {
    if (reservas.length === 0) {
      return;
    }
    const datosCliente = new Map(
      [...CLIENTES_DEMO, ...compradoresDemo(reservas)].map((c) => [
        c.usuario,
        c,
      ]),
    );

    // Viajeros: uno por tiquete original; la derivada reutiliza los de su origen (V10).
    const anioMenor = ahora.getUTCFullYear() - 9;
    const nuevos = new Map<
      number,
      { id: string; tiquete: TiqueteSembradoDemo; comprador: string }
    >();
    for (const r of reservas) {
      if (r.indiceOrigen !== undefined) {
        continue;
      }
      for (const t of r.tiquetes) {
        if (!nuevos.has(t.numeroViajero)) {
          nuevos.set(t.numeroViajero, {
            id: randomUUID(),
            tiquete: t,
            comprador: r.comprador,
          });
        }
      }
    }
    const lista = [...nuevos.values()];
    const filaViajero = (v: (typeof lista)[number]) => {
      const t = v.tiquete;
      const c = datosCliente.get(v.comprador)!;
      return t.esComprador
        ? {
            nombres: c.nombres,
            apellidos: c.apellidos,
            nacimiento: fechaNacimientoDemo(c, ahora),
            genero: c.genero as string,
            correo: c.correo,
            idCliente: clientes.get(v.comprador)!.id,
          }
        : {
            nombres: 'Viajero',
            apellidos: `Demo ${t.documento.slice(-6)}`,
            nacimiento: t.menor ? `${anioMenor}-01-01` : '1990-01-01',
            genero: 'PREFIERO_NO_DECIRLO',
            correo: `${t.documento.toLowerCase()}${DOMINIO_DEMO}`,
            idCliente: null,
          };
    };
    const filasViajero = lista.map(filaViajero);
    if (lista.length > 0) {
      await m.query(
        `INSERT INTO viajero (id_viajero, tipo_documento, documento, nombres, apellidos,
                              fecha_nacimiento, genero, telefono, correo, nombre_contacto,
                              telefono_contacto, id_cliente)
         SELECT v.id, v.tipo, v.documento, v.nombres, v.apellidos, v.nacimiento::date, v.genero,
                '3000000000', v.correo, 'Contacto Demo', '3000000001', v.id_cliente
         FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[],
                     $7::text[], $8::text[], $9::uuid[])
              AS v(id, tipo, documento, nombres, apellidos, nacimiento, genero, correo, id_cliente)`,
        [
          lista.map((v) => v.id),
          lista.map((v) => v.tiquete.tipoDocumento),
          lista.map((v) => v.tiquete.documento),
          filasViajero.map((f) => f.nombres),
          filasViajero.map((f) => f.apellidos),
          filasViajero.map((f) => f.nacimiento),
          filasViajero.map((f) => f.genero),
          filasViajero.map((f) => f.correo),
          filasViajero.map((f) => f.idCliente),
        ],
      );
    }
    const idViajero = new Map([...nuevos.entries()].map(([n, v]) => [n, v.id]));

    // Carritos: uno por cliente con ítems EN_CARRITO (B6).
    const conCarrito = [
      ...new Set(
        reservas
          .filter((r) => r.estado === 'EN_CARRITO')
          .map((r) => r.comprador),
      ),
    ];
    const idCarrito = new Map<string, string>();
    if (conCarrito.length > 0) {
      const filas: { id_carrito: string; id_cliente: string }[] = await m.query(
        `INSERT INTO carrito (id_cliente) SELECT x FROM unnest($1::uuid[]) AS x
           RETURNING id_carrito, id_cliente`,
        [conCarrito.map((u) => clientes.get(u)!.id)],
      );
      for (const u of conCarrito) {
        idCarrito.set(
          u,
          filas.find((f) => f.id_cliente === clientes.get(u)!.id)!.id_carrito,
        );
      }
    }

    // Códigos consecutivos solo para las que no son ítems del carrito (N5).
    const conCodigo = reservas
      .map((r, i) => (r.estado === 'EN_CARRITO' ? -1 : i))
      .filter((i) => i >= 0);
    const numeros: { n: string }[] = await m.query(
      `SELECT nextval('seq_codigo_reserva') AS n FROM generate_series(1, $1::int)`,
      [conCodigo.length],
    );
    const codigoDe = new Map(
      conCodigo.map((i, k) => [
        i,
        formatearCodigoReserva(Number(numeros[k].n)),
      ]),
    );

    // Primero las reservas sin origen y después las derivadas, que apuntan a ellas.
    const posiciones = reservas.map((_, i) => i);
    const idReserva = new Map<number, string>(
      posiciones.map((i) => [i, randomUUID()]),
    );
    for (const derivadas of [false, true]) {
      const lote = posiciones.filter(
        (i) => (reservas[i].indiceOrigen !== undefined) === derivadas,
      );
      if (lote.length === 0) {
        continue;
      }
      await m.query(
        `INSERT INTO reserva (id_reserva, codigo_reserva, id_cliente, codigo_vuelo,
                              id_reserva_origen, estado, id_carrito, clase, cantidad_pasajeros,
                              fecha_creacion, fecha_pago, fecha_vencimiento)
         SELECT x.id, x.codigo, x.cliente, x.vuelo, x.origen, x.estado, x.carrito, x.clase,
                x.cantidad, c.creacion,
                CASE WHEN x.estado = 'PAGADA' THEN COALESCE(po.fecha_pago, c.creacion) END,
                CASE WHEN x.estado IN ('RESERVADA', 'VENCIDA')
                     THEN LEAST(c.creacion + interval '24 hours',
                                vu.salida - (CASE vu.tipo WHEN 'NACIONAL' THEN $7::int
                                                          ELSE $8::int END) * interval '1 hour')
                END
         FROM unnest($1::uuid[], $2::text[], $3::uuid[], $4::int[], $5::uuid[], $6::text[],
                     $10::uuid[], $11::text[], $12::int[], $13::int[])
              AS x(id, codigo, cliente, vuelo, origen, estado, carrito, clase, cantidad, hace)
         JOIN vuelo vu ON vu.codigo_vuelo = x.vuelo
         LEFT JOIN reserva po ON po.id_reserva = x.origen
         CROSS JOIN LATERAL (
           SELECT CASE
                    WHEN x.estado = 'PAGADA' AND x.origen IS NULL
                      THEN LEAST($9::timestamptz - interval '1 day', vu.salida - interval '2 days')
                    WHEN x.estado = 'PAGADA' THEN $9::timestamptz
                    WHEN x.hace IS NOT NULL THEN $9::timestamptz - x.hace * interval '1 minute'
                    ELSE $9::timestamptz - interval '1 hour'
                  END AS creacion) c`,
        [
          lote.map((i) => idReserva.get(i)),
          lote.map((i) => codigoDe.get(i) ?? null),
          lote.map((i) => clientes.get(reservas[i].comprador)!.id),
          lote.map((i) => codigos.get(reservas[i].numeroVuelo)),
          lote.map((i) => {
            const o = reservas[i].indiceOrigen;
            return o === undefined ? null : idReserva.get(o);
          }),
          lote.map((i) => reservas[i].estado),
          VISIBILIDAD_HORAS.NACIONAL,
          VISIBILIDAD_HORAS.INTERNACIONAL,
          ahora,
          lote.map((i) =>
            reservas[i].estado === 'EN_CARRITO'
              ? idCarrito.get(reservas[i].comprador)
              : null,
          ),
          lote.map((i) => reservas[i].clase ?? null),
          lote.map((i) => reservas[i].cantidadPasajeros ?? null),
          lote.map((i) => reservas[i].creadaHaceMinutos ?? null),
        ],
      );
      // Tiquetes: los de las originales con el precio final y el porcentaje del
      // momento (B5); los de las derivadas copian los de su reserva de origen (V10, X9).
      if (!derivadas) {
        const reservasTiquete: string[] = [];
        const viajerosTiquete: string[] = [];
        const clasesTiquete: Clase[] = [];
        for (const i of lote) {
          for (const t of reservas[i].tiquetes) {
            reservasTiquete.push(idReserva.get(i)!);
            viajerosTiquete.push(idViajero.get(t.numeroViajero)!);
            clasesTiquete.push(t.clase);
          }
        }
        const porcentaje = porcentajeVigenteSql('vu');
        await m.query(
          `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
           SELECT x.r, x.v, x.c,
                  CASE x.c WHEN 'PRIMERA' THEN ${precioFinalSql('vu.costo_primera', 'p.pct')}
                           ELSE ${precioFinalSql('vu.costo_economica', 'p.pct')} END,
                  p.pct
           FROM unnest($1::uuid[], $2::uuid[], $3::text[]) AS x(r, v, c)
           JOIN reserva rv ON rv.id_reserva = x.r
           JOIN vuelo vu ON vu.codigo_vuelo = rv.codigo_vuelo
           CROSS JOIN LATERAL (SELECT COALESCE(${porcentaje}, 0)::smallint AS pct) p`,
          [reservasTiquete, viajerosTiquete, clasesTiquete],
        );
      } else {
        await m.query(
          `INSERT INTO tiquete (id_reserva, id_viajero, clase, precio_pagado, porcentaje_descuento)
           SELECT x.nueva, t.id_viajero, t.clase, t.precio_pagado, t.porcentaje_descuento
           FROM unnest($1::uuid[], $2::uuid[]) AS x(nueva, origen)
           JOIN tiquete t ON t.id_reserva = x.origen`,
          [
            lote.map((i) => idReserva.get(i)),
            lote.map((i) => idReserva.get(reservas[i].indiceOrigen!)),
          ],
        );
      }
    }

    await this.crearPagos(m, clientes);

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

    // Reservas reembolsadas solas al cancelar el vuelo sin ventana (020, E7).
    for (const i of posiciones.filter(
      (x) => reservas[x].reembolsadaAutomatica,
    )) {
      await this.reembolsarSinVentana(
        m,
        idReserva.get(i)!,
        clientes.get(reservas[i].comprador)!.idTarjeta!,
        ahora,
      );
    }
  }

  /**
   * Reembolso automático de una reserva sin ventana (020, E7), como lo deja
   * `aplicarReembolsos`: una resolución REINTEGRAR `automatica` por tiquete y un
   * REINTEGRO por tiquete con su `saldo_posterior` encadenado desde el saldo de
   * la tarjeta del PAGO, que vuelve a subir. La `fecha` de ambos es la de la
   * noticia CANCELACION (`fechaCancelacionDemo`): así el detalle lo reconoce
   * como sin ventana (`SIN_VENTANA`) y no como vencido por la tarea.
   */
  private async reembolsarSinVentana(
    m: EntityManager,
    idReserva: string,
    idTarjeta: string,
    ahora: Date,
  ): Promise<void> {
    const fecha = fechaCancelacionDemo(ahora);
    const tiquetes: { id_tiquete: string; monto: string }[] = await m.query(
      `SELECT id_tiquete, trunc(precio_pagado)::text AS monto
       FROM tiquete WHERE id_reserva = $1 ORDER BY id_tiquete`,
      [idReserva],
    );
    await m.query(
      `INSERT INTO resolucion_afectacion (id_tiquete, tipo, monto_reintegrado, automatica, fecha)
       SELECT u.id_tiquete, 'REINTEGRAR', u.monto, true, $3::timestamptz
       FROM unnest($1::uuid[], $2::numeric[]) AS u(id_tiquete, monto)`,
      [tiquetes.map((t) => t.id_tiquete), tiquetes.map((t) => t.monto), fecha],
    );
    const tarjeta: { saldo: string }[] = await m.query(
      `SELECT trunc(saldo)::text AS saldo FROM tarjeta_simulada WHERE id_tarjeta = $1`,
      [idTarjeta],
    );
    const posteriores = encadenarSaldos(
      tarjeta[0].saldo,
      tiquetes.map((t) => t.monto),
    );
    // De uno en uno, para que `numero` siga el orden del encadenamiento.
    for (const [i, t] of tiquetes.entries()) {
      await m.query(
        `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior, fecha)
         VALUES ($1, $2, 'REINTEGRO', $3, $4, $5)`,
        [idTarjeta, idReserva, t.monto, posteriores[i], fecha],
      );
    }
    await m.query(
      `UPDATE tarjeta_simulada SET saldo = $2 WHERE id_tarjeta = $1`,
      [idTarjeta, posteriores[posteriores.length - 1]],
    );
  }

  /**
   * Un PAGO por reserva PAGADA original, de la tarjeta pagadora de su comprador.
   * Por tarjeta, en orden cronológico (`fecha_pago`), con `saldo_posterior`
   * encadenado desde la RECARGA inicial; al final, el saldo de cada tarjeta es
   * RECARGA − PAGO (W2, W6). Los movimientos se insertan en ese orden para que
   * `numero` lo siga.
   */
  private async crearPagos(
    m: EntityManager,
    clientes: Map<string, ClienteSembrado>,
  ): Promise<void> {
    const tarjetaDe = new Map(
      [...clientes.values()].map((c) => [c.id, c.idTarjeta]),
    );
    const pagadas: {
      id_reserva: string;
      id_cliente: string;
      fecha_pago: Date;
      total: string;
    }[] = await m.query(
      `SELECT r.id_reserva, r.id_cliente, r.fecha_pago, trunc(sum(t.precio_pagado))::text AS total
       FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.estado = 'PAGADA' AND r.id_reserva_origen IS NULL
       GROUP BY r.id_reserva, r.id_cliente, r.fecha_pago
       ORDER BY r.fecha_pago, r.id_reserva`,
    );
    const porTarjeta = new Map<string, typeof pagadas>();
    for (const p of pagadas) {
      const id = tarjetaDe.get(p.id_cliente);
      if (!id) {
        throw new Error(
          'Una reserva PAGADA de la semilla no tiene tarjeta pagadora.',
        );
      }
      porTarjeta.set(id, [...(porTarjeta.get(id) ?? []), p]);
    }
    const filas: {
      idTarjeta: string;
      idReserva: string;
      monto: string;
      posterior: string;
      fecha: Date;
    }[] = [];
    const finales: { idTarjeta: string; saldo: string }[] = [];
    for (const [idTarjeta, pagos] of [...porTarjeta.entries()].sort(
      ([a], [b]) => (a < b ? -1 : 1),
    )) {
      const posteriores = encadenarSaldos(
        String(RECARGA_INICIAL_DEMO),
        pagos.map((p) => `-${p.total}`),
      );
      pagos.forEach((p, i) =>
        filas.push({
          idTarjeta,
          idReserva: p.id_reserva,
          monto: p.total,
          posterior: posteriores[i],
          fecha: p.fecha_pago,
        }),
      );
      finales.push({ idTarjeta, saldo: posteriores[posteriores.length - 1] });
    }
    if (filas.length === 0) {
      return;
    }
    await m.query(
      `INSERT INTO movimiento_financiero (id_tarjeta, id_reserva, tipo, monto, saldo_posterior, fecha)
       SELECT u.t, u.r, 'PAGO', u.monto, u.posterior, u.fecha
       FROM unnest($1::uuid[], $2::uuid[], $3::numeric[], $4::numeric[], $5::timestamptz[])
            WITH ORDINALITY AS u(t, r, monto, posterior, fecha, ord)
       ORDER BY u.ord`,
      [
        filas.map((f) => f.idTarjeta),
        filas.map((f) => f.idReserva),
        filas.map((f) => f.monto),
        filas.map((f) => f.posterior),
        filas.map((f) => f.fecha),
      ],
    );
    await m.query(
      `UPDATE tarjeta_simulada t SET saldo = u.saldo
       FROM unnest($1::uuid[], $2::numeric[]) AS u(id, saldo)
       WHERE t.id_tarjeta = u.id`,
      [finales.map((f) => f.idTarjeta), finales.map((f) => f.saldo)],
    );
  }
}
