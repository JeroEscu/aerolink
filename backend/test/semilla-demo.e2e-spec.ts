import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../src/almacenamiento/almacenamiento.service';
import { CaptchaService } from '../src/captcha/captcha.service';
import { Clase } from '../src/common/enums/clase.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CorreoService } from '../src/correo/correo.service';
import { NoticiasService } from '../src/noticias/noticias.service';
import { TareaRecomendacionesService } from '../src/recomendaciones/tarea-recomendaciones.service';
import { DisponibilidadService } from '../src/vuelos/disponibilidad.service';
import { tarjetaDeTiquetesSql } from '../src/vuelos/dominio/cadena-reserva';
import { pendienteSolucionSql } from '../src/vuelos/dominio/pendiente-solucion';
import { FuerzaMayorService } from '../src/vuelos/fuerza-mayor.service';
import { PaginaSolucionDto } from '../src/vuelos/dto/solucion.dto';
import { SolucionFuerzaMayorService } from '../src/vuelos/solucion-fuerza-mayor.service';
import { MisViajesService } from '../src/reservas/mis-viajes.service';
import { TipoResolucion } from '../src/common/enums/tipo-resolucion.enum';
import { cargarTiquetesReserva } from '../src/vuelos/reembolso-fuerza-mayor';
import {
  CLIENTES_DEMO,
  CLIENTE_COMPRADOR_DEMO,
  LAURA,
  RECARGA_INICIAL_DEMO,
  VUELOS_DEMO,
  compraCheckInDemo,
  compradoresDemo,
  reservasDemo,
} from '../src/demo/datos-demo';
import { SemillaDemoModule } from '../src/demo/semilla-demo.module';
import {
  ErrorSemillaDemo,
  SemillaDemoService,
} from '../src/demo/semilla-demo.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { crearVuelo, crearViajero } from './utilidades/fabricas-vuelos';
import { limpiarBase } from './utilidades/limpiar-base';

const CONTRASENA_DEMO = 'Demo#Clave2026';
const SOFIA_DNI = CLIENTES_DEMO.find((c) => c.usuario === 'sofia.demo')!.dni;
const IMAGEN_PREVIA = 'vuelos/00000000-0000-0000-0000-00000000aaaa.png';

interface Hora {
  fecha: string;
  hora: string;
}
interface Resultado {
  codigo: number;
  origen: string;
  destino: string;
  promocion: number | null;
  imagenUrl: string;
  clases: Record<Clase, { costo: number; precio: number; cupos: number }>;
}
interface Pagina {
  elementos: Resultado[];
  total: number;
}
interface Ficha {
  estado: string;
  visible: boolean;
  agotado: boolean;
  salida: Hora;
  imagenUrl: string;
  clases: Resultado['clases'] | null;
}

describe('seed:demo (e2e, B6)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let correo: CorreoService;
  let carpeta: string;
  let almacenamiento: AlmacenamientoService;

  const servicio = (entorno: Record<string, string | undefined> = {}) =>
    new SemillaDemoService(
      {
        get: (nombre: string) =>
          ({ DEMO_CONTRASENA: CONTRASENA_DEMO, ...entorno })[nombre],
      } as unknown as ConfigService,
      ds,
      almacenamiento,
    );
  const sembrar = () => servicio().ejecutar();
  const http = () => request(app.getHttpServer());
  const contar = async (tabla: string): Promise<number> => {
    const filas: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM ${tabla}`,
    );
    return Number(filas[0].n);
  };
  /** Códigos de los vuelos en orden de inserción: el índice + 1 es el número de la tabla. */
  const codigos = async (): Promise<number[]> => {
    const filas: { codigo_vuelo: number }[] = await ds.query(
      `SELECT codigo_vuelo FROM vuelo ORDER BY codigo_vuelo`,
    );
    return filas.map((f) => f.codigo_vuelo);
  };
  const archivosDeVuelos = (): string[] => {
    const carpetaVuelos = join(carpeta, 'vuelos');
    return existsSync(carpetaVuelos) ? readdirSync(carpetaVuelos) : [];
  };
  const claves = async (): Promise<string[]> =>
    (
      await ds.query<{ imagen: string }[]>(
        `SELECT imagen FROM vuelo WHERE imagen IS NOT NULL ORDER BY codigo_vuelo`,
      )
    ).map((f) => f.imagen);

  beforeAll(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'aerolink-e2e-demo-'));
    almacenamiento = new AlmacenamientoService(
      new ConfigService(),
      null,
      carpeta,
    );
    app = await crearAppE2e((constructor) =>
      constructor
        .overrideProvider(CaptchaService)
        .useValue({ verificar: () => Promise.resolve(true) })
        .overrideProvider(AlmacenamientoService)
        .useValue(almacenamiento),
    );
    ds = app.get(DataSource);
    correo = app.get(CorreoService);
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    correo.limpiar();
    rmSync(join(carpeta, 'vuelos'), { recursive: true, force: true });
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
    rmSync(carpeta, { recursive: true, force: true });
  });

  it('B6.1: crea 31 vuelos con sillas y noticias VUELO y PROMOCION, y no envía ningún correo', async () => {
    await sembrar();
    expect(await contar('vuelo')).toBe(31);
    // Sillas: 150 por nacional y 250 por internacional.
    const sillas: { codigo_vuelo: number; n: string }[] = await ds.query(
      `SELECT codigo_vuelo, count(*) AS n FROM silla GROUP BY codigo_vuelo`,
    );
    expect(sillas).toHaveLength(31);
    const tipos: { codigo_vuelo: number; tipo: string }[] = await ds.query(
      `SELECT codigo_vuelo, tipo FROM vuelo`,
    );
    for (const s of sillas) {
      const tipo = tipos.find((t) => t.codigo_vuelo === s.codigo_vuelo)!.tipo;
      expect(Number(s.n)).toBe(tipo === 'NACIONAL' ? 150 : 250);
    }
    expect(await contar(`noticia WHERE tipo = 'VUELO'`)).toBe(31);
    expect(await contar(`noticia WHERE tipo = 'PROMOCION'`)).toBe(
      VUELOS_DEMO.reduce((s, v) => s + v.promociones.length, 0),
    );
    // Las de las tres cancelaciones por fuerza mayor ya sembradas (vuelos 4, 27 y 28), sin correo.
    expect(await contar(`noticia WHERE tipo = 'CANCELACION'`)).toBe(3);
    expect(correo.correosEnMemoria()).toHaveLength(0);

    // Salidas relativas a la ejecución: ningún PROGRAMADO queda en el pasado.
    expect(
      await contar(
        `vuelo WHERE estado = 'PROGRAMADO' AND salida <= now() - interval '1 minute'`,
      ),
    ).toBe(0);
    expect(
      await contar(`vuelo WHERE estado = 'REALIZADO' AND salida < now()`),
    ).toBe(1);
    expect(await contar(`vuelo WHERE estado = 'CANCELADO'`)).toBe(3);
    // Las noticias están en el pasado y la API de noticias las lista sin error.
    expect(await contar(`noticia WHERE fecha_publicacion > now()`)).toBe(0);
    await http().get('/api/noticias').expect(200);
  });

  it('B6.2: la búsqueda muestra las variantes con sus cupos y la ficha cada estado', async () => {
    await sembrar();
    const cod = await codigos();
    const de = (n: number) => cod[n - 1];

    const r = await http().get('/api/vuelos').query({ tamano: 50 }).expect(200);
    const pagina = r.body as Pagina;
    const visibles = [
      1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23,
      24, 29, 30,
    ];
    expect(pagina.total).toBe(visibles.length);
    expect(pagina.elementos.map((e) => e.codigo).sort((a, b) => a - b)).toEqual(
      visibles.map(de),
    );
    const por = (n: number) =>
      pagina.elementos.find((e) => e.codigo === de(n))!;

    // El agotado, los CANCELADO (4, 27 y 28), el REALIZADO y los que salen en minutos (3 y 26) no aparecen.
    for (const oculto of [2, 3, 4, 25, 26, 27, 28, 31]) {
      expect(pagina.elementos.some((e) => e.codigo === de(oculto))).toBe(false);
    }
    // Cupos descontados.
    expect(por(10).clases.ECONOMICA.cupos).toBe(121);
    expect(por(10).clases.PRIMERA.cupos).toBe(23);
    expect(por(11).clases.ECONOMICA.cupos).toBe(3);
    expect(por(11).clases.PRIMERA.cupos).toBe(2);
    expect(por(22).clases.PRIMERA.cupos).toBe(0);
    expect(por(22).clases.ECONOMICA.cupos).toBe(125);
    // Promociones: 15 % activa; 25 % activa sobre 10 % desactivada; la desactivada no cuenta.
    expect(por(24).promocion).toBe(15);
    expect(por(24).clases.ECONOMICA.precio).toBe(157250);
    expect(por(13).promocion).toBe(25);
    expect(por(1).promocion).toBeNull();
    // Nacionales e internacionales.
    const internacionales = await http()
      .get('/api/vuelos')
      .query({ tipo: 'INTERNACIONAL', tamano: 50 })
      .expect(200);
    expect((internacionales.body as Pagina).total).toBe(9);

    // Ficha de cada estado.
    const ficha = async (n: number) =>
      (
        await http()
          .get(`/api/vuelos/${de(n)}`)
          .expect(200)
      ).body as Ficha;
    expect(await ficha(2)).toMatchObject({ estado: 'REALIZADO', clases: null });
    expect(await ficha(4)).toMatchObject({ estado: 'CANCELADO', clases: null });
    expect(await ficha(3)).toMatchObject({
      estado: 'PROGRAMADO',
      visible: false,
    });
    expect(await ficha(25)).toMatchObject({
      estado: 'PROGRAMADO',
      agotado: true,
    });
    expect(await ficha(26)).toMatchObject({
      estado: 'PROGRAMADO',
      visible: false,
    });
    expect(await ficha(22)).toMatchObject({ agotado: false });
    expect((await ficha(11)).clases!.ECONOMICA.cupos).toBe(3);

    // El inicio (O6): el 25 está agotado y no sale; entran los 6 siguientes con cupo (los de check-in 29 y 30 son los más nuevos).
    const destacados = await http().get('/api/vuelos/destacados').expect(200);
    expect(
      (destacados.body as { codigo: number }[]).map((d) => d.codigo),
    ).toEqual([30, 29, 24, 23, 22, 21].map((n) => de(n)));
  });

  it('B6.2: la hora de cada vuelo se muestra en la zona de su origen', async () => {
    await sembrar();
    const cod = await codigos();
    const f = (
      await http().get(`/api/vuelos/${cod[8]}`).expect(200)
    ) // vuelo 9: Nueva York → Cali, 23:10
    .body as Ficha;
    expect(f.salida.hora).toBe('23:10');
    const g = (await http().get(`/api/vuelos/${cod[0]}`).expect(200))
      .body as Ficha; // vuelo 1: Pereira 07:00
    expect(g.salida.hora).toBe('07:00');
  });

  it('B6.3: dos vuelos (8 y 24) tienen imagen propia con clave vuelos/<uuid>.jpg y los demás la predeterminada de su destino', async () => {
    await sembrar();
    const cod = await codigos();
    const filas: { codigo_vuelo: number; imagen: string | null }[] =
      await ds.query(`SELECT codigo_vuelo, imagen FROM vuelo ORDER BY 1`);
    const conImagen = filas.filter((f) => f.imagen !== null);
    expect(conImagen.map((f) => f.codigo_vuelo)).toEqual([cod[7], cod[23]]);
    for (const f of conImagen) {
      expect(f.imagen).toMatch(/^vuelos\/[0-9a-f-]{36}\.jpg$/);
      expect(existsSync(join(carpeta, f.imagen!))).toBe(true);
      const ficha = (
        await http().get(`/api/vuelos/${f.codigo_vuelo}`).expect(200)
      ).body as Ficha;
      expect(ficha.imagenUrl).toBe(
        `http://localhost:3000/archivos/${f.imagen}`,
      );
    }
    expect(archivosDeVuelos()).toHaveLength(2);
    // Vuelo 1 (Pereira → Bogotá): sin propia, muestra la de Bogotá.
    const uno = (await http().get(`/api/vuelos/${cod[0]}`).expect(200))
      .body as Ficha;
    expect(uno.imagenUrl).toBe(
      'http://localhost:3000/predeterminadas/ciudades/bogota.png',
    );
    const otra = (await http().get(`/api/vuelos/${cod[1]}`).expect(200))
      .body as Ficha;
    expect(otra.imagenUrl).toMatch(
      /^http:\/\/localhost:3000\/predeterminadas\/(ciudades\/[a-z-]+\.(png|jpg)|vuelo1\.jpg)$/,
    );
  });

  it('B6.4: clientes @example.test que inician sesión con DEMO_CONTRASENA, un comprador por reserva, y ventas PAGADAS con tarjeta y movimiento PAGO', async () => {
    await sembrar();
    const reservas = reservasDemo();
    const esperados = [...CLIENTES_DEMO, ...compradoresDemo(reservas)];
    const clientes: { usuario: string; correo: string; estado: string }[] =
      await ds.query(
        `SELECT usuario, correo, estado FROM usuario WHERE tipo = 'CLIENTE' ORDER BY usuario`,
      );
    expect(clientes).toEqual(
      esperados
        .map((c) => ({
          usuario: c.usuario,
          correo: c.correo,
          estado: 'ACTIVO',
        }))
        .sort((a, b) => a.usuario.localeCompare(b.usuario)),
    );
    expect(clientes.every((c) => c.correo.endsWith('@example.test'))).toBe(
      true,
    );
    for (const c of [...CLIENTES_DEMO, esperados[CLIENTES_DEMO.length]]) {
      const r = await http()
        .post('/api/auth/iniciar-sesion')
        .set('X-Turnstile-Token', 'valido')
        .send({ identificador: c.usuario, contrasena: CONTRASENA_DEMO })
        .expect(200);
      expect(JSON.stringify(r.body)).not.toContain('contrasena_hash');
    }
    // Una sola cadena de hash para todos.
    expect(
      await contar(
        `(SELECT DISTINCT contrasena_hash FROM usuario WHERE tipo = 'CLIENTE') h`,
      ),
    ).toBe(1);
    // Las tarjetas de la tabla; la suscripción a noticias apagada.
    const tarjetasEsperadas = esperados.flatMap((c) => c.tarjetas);
    expect(await contar('tarjeta_simulada')).toBe(tarjetasEsperadas.length);
    expect(await contar(`cliente WHERE suscrito_noticias = true`)).toBe(0);

    // Reservas: las de la tabla, con su estado y un solo comprador por reserva original.
    expect(await contar('reserva')).toBe(reservas.length);
    expect(await contar(`reserva WHERE estado = 'PAGADA'`)).toBe(
      reservas.filter((r) => r.estado === 'PAGADA').length,
    );
    expect(
      await contar(
        `reserva WHERE estado = 'RESERVADA' AND fecha_vencimiento > now()`,
      ),
    ).toBe(reservas.filter((r) => r.estado === 'RESERVADA').length);
    expect(await contar('tiquete')).toBe(
      reservas.reduce((s, r) => s + r.tiquetes.length, 0),
    );
    // Un registro de viajero por tiquete original; la derivada reutiliza el de su origen (V10).
    expect(await contar('viajero')).toBe(
      reservas
        .filter((r) => r.indiceOrigen === undefined)
        .reduce((n, r) => n + r.tiquetes.length, 0),
    );
    // Cada reserva PAGADA original tiene su PAGO por el total; las derivadas, ninguno.
    const sinPago: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM reserva r
       LEFT JOIN movimiento_financiero m ON m.id_reserva = r.id_reserva AND m.tipo = 'PAGO'
       WHERE r.estado = 'PAGADA' AND r.id_reserva_origen IS NULL AND m.id_movimiento IS NULL`,
    );
    expect(Number(sinPago[0].n)).toBe(0);
    const conPagoSinDeber: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM movimiento_financiero m
       JOIN reserva r ON r.id_reserva = m.id_reserva
       WHERE r.estado <> 'PAGADA' OR r.id_reserva_origen IS NOT NULL`,
    );
    expect(Number(conPagoSinDeber[0].n)).toBe(0);
    const descuadre: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM movimiento_financiero m
       WHERE m.tipo = 'PAGO'
         AND m.monto <> (SELECT sum(t.precio_pagado) FROM tiquete t WHERE t.id_reserva = m.id_reserva)`,
    );
    expect(Number(descuadre[0].n)).toBe(0);
    // Una RECARGA por tarjeta vigente con RECARGA y un REINTEGRO por tiquete de
    // la reserva reembolsada automáticamente (020), por el precio de ese tiquete.
    expect(await contar(`movimiento_financiero WHERE tipo = 'RECARGA'`)).toBe(
      tarjetasEsperadas.filter((t) => t.recarga).length,
    );
    expect(await contar(`movimiento_financiero WHERE tipo = 'REINTEGRO'`)).toBe(
      reservas
        .filter((r) => r.reembolsadaAutomatica)
        .reduce((n, r) => n + r.tiquetes.length, 0),
    );
    const reintegroDescuadrado: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM movimiento_financiero m
       JOIN reserva r ON r.id_reserva = m.id_reserva
       WHERE m.tipo = 'REINTEGRO'
         AND (SELECT count(*) FROM tiquete t WHERE t.id_reserva = r.id_reserva
                AND t.precio_pagado = m.monto) = 0`,
    );
    expect(Number(reintegroDescuadrado[0].n)).toBe(0);

    // El precio pagado es el precio final de la clase al sembrar (con la promoción vigente);
    // las reservas derivadas copian el de su origen. El porcentaje congelado es el mismo.
    const precios: {
      clase: string;
      precio_pagado: string;
      vuelo: number;
      promocion: number | null;
    }[] = await ds.query(
      `SELECT t.clase, t.precio_pagado, r.codigo_vuelo AS vuelo,
              (SELECT max(p.porcentaje_descuento) FROM promocion p
               WHERE p.codigo_vuelo = r.codigo_vuelo AND p.activa) AS promocion
       FROM tiquete t JOIN reserva r ON r.id_reserva = t.id_reserva
       WHERE r.id_reserva_origen IS NULL
       GROUP BY t.clase, t.precio_pagado, r.codigo_vuelo`,
    );
    expect(precios.length).toBeGreaterThan(0);
    const cod = await codigos();
    for (const p of precios) {
      const demo = VUELOS_DEMO.find((v) => cod[v.numero - 1] === p.vuelo)!;
      const costo =
        p.clase === 'PRIMERA' ? demo.costoPrimera : demo.costoEconomica;
      expect(Number(p.precio_pagado)).toBe(
        Math.round((costo * (100 - (p.promocion ?? 0))) / 100),
      );
    }
    expect(
      await contar(
        `tiquete t JOIN reserva r ON r.id_reserva = t.id_reserva
         WHERE t.porcentaje_descuento <> COALESCE(
           (SELECT max(p.porcentaje_descuento) FROM promocion p
            WHERE p.codigo_vuelo = r.codigo_vuelo AND p.activa
              AND r.id_reserva_origen IS NULL
              AND (SELECT estado FROM vuelo WHERE codigo_vuelo = r.codigo_vuelo) = 'PROGRAMADO'), 0)
           AND r.id_reserva_origen IS NULL`,
      ),
    ).toBe(0);
    // El vuelo agotado: 150 tiquetes en 30 reservas.
    const agotado: { reservas: string; tiquetes: string }[] = await ds.query(
      `SELECT count(DISTINCT r.id_reserva) AS reservas, count(t.id_tiquete) AS tiquetes
       FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.codigo_vuelo = $1`,
      [cod[24]],
    );
    expect(agotado[0]).toEqual({ reservas: '30', tiquetes: '150' });
    // Los códigos de reserva son válidos.
    const codigosReserva: { codigo_reserva: string }[] = await ds.query(
      `SELECT codigo_reserva FROM reserva WHERE estado <> 'EN_CARRITO' ORDER BY codigo_reserva`,
    );
    for (const c of codigosReserva) {
      expect(c.codigo_reserva).toMatch(/^R\d{6,}$/);
    }
  });

  it('B6.5: repetir borra y recrea; el administrador @example.test sobrevive y las imágenes viejas desaparecen', async () => {
    await sembrar();
    const primeras = await claves();
    const maximoPrimera = Math.max(...(await codigos()));
    expect(primeras).toHaveLength(2);
    const viejosArchivos = archivosDeVuelos();

    // Datos a mano: un vuelo con imagen, un viajero, una búsqueda guardada y un administrador de prueba.
    const imagenManual = (
      await almacenamiento.guardarImagenVuelo({
        buffer: Buffer.from([
          0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        ]),
        size: 13,
      })
    ).clave;
    const manual = await crearVuelo(ds, { imagen: imagenManual });
    await crearViajero(ds);
    // La semilla crea admin.demo (024, D2); debe sobrevivir a la repetición.
    const admin = (
      await ds.query<{ id_usuario: string }[]>(
        `SELECT id_usuario FROM usuario WHERE usuario = 'admin.demo' AND tipo = 'ADMINISTRADOR'`,
      )
    )[0] ?? { id_usuario: '' };
    expect(admin.id_usuario).not.toBe('');
    const camila: { id_usuario: string }[] = await ds.query(
      `SELECT id_usuario FROM usuario WHERE usuario = 'camila.demo'`,
    );
    await ds.query(
      `INSERT INTO busqueda (id_cliente, criterios) VALUES ($1, '{"tipo":"NACIONAL"}')`,
      [camila[0].id_usuario],
    );

    await sembrar();

    expect(await contar('vuelo')).toBe(31);
    expect(await contar(`vuelo WHERE codigo_vuelo = ${manual.codigo}`)).toBe(0);
    expect(
      await contar(
        `viajero WHERE documento NOT LIKE 'DEMO%' AND documento NOT IN ('${LAURA.dni}', '${SOFIA_DNI}')`,
      ),
    ).toBe(0);
    // Solo las 3 búsquedas de sofia.demo (026): la semilla no deja otras.
    expect(await contar('busqueda')).toBe(3);
    // Un solo juego de clientes de prueba, con las mismas cuentas.
    const totalClientes =
      CLIENTES_DEMO.length + compradoresDemo(reservasDemo()).length;
    expect(
      await contar(
        `usuario WHERE tipo = 'CLIENTE' AND correo LIKE '%@example.test'`,
      ),
    ).toBe(totalClientes);
    expect(await contar('tarjeta_simulada')).toBe(
      [...CLIENTES_DEMO, ...compradoresDemo(reservasDemo())].flatMap(
        (c) => c.tarjetas,
      ).length,
    );
    // El administrador no se toca.
    const sobrevive: { id_usuario: string }[] = await ds.query(
      `SELECT id_usuario FROM usuario WHERE usuario = 'admin.demo'`,
    );
    expect(sobrevive[0].id_usuario).toBe(admin.id_usuario);
    // La numeración de vuelos continúa.
    expect(Math.min(...(await codigos()))).toBeGreaterThan(maximoPrimera);
    // Imágenes: las anteriores y la del vuelo borrado ya no están; hay 2 nuevas.
    const nuevas = await claves();
    expect(nuevas).toHaveLength(2);
    expect(nuevas.filter((c) => primeras.includes(c))).toEqual([]);
    for (const vieja of [...primeras, imagenManual]) {
      expect(existsSync(join(carpeta, vieja))).toBe(false);
    }
    expect(archivosDeVuelos()).toHaveLength(2);
    expect(
      archivosDeVuelos().filter((a) => viejosArchivos.includes(a)),
    ).toEqual([]);
    // Sigue sin correo.
    expect(correo.correosEnMemoria()).toHaveLength(0);
  });

  describe('B6.6: negativas y atomicidad', () => {
    it('con NODE_ENV=production se niega y no toca la base ni las imágenes', async () => {
      const manual = await crearVuelo(ds);
      await expect(
        servicio({ NODE_ENV: 'production' }).ejecutar(),
      ).rejects.toThrow(ErrorSemillaDemo);
      expect(await contar(`vuelo WHERE codigo_vuelo = ${manual.codigo}`)).toBe(
        1,
      );
      expect(await contar('vuelo')).toBe(1);
      expect(archivosDeVuelos()).toHaveLength(0);
    });

    it.each([
      ['ausente', undefined],
      ['sin el formato de SEG-1', 'debil'],
    ])(
      'con DEMO_CONTRASENA %s se niega con un mensaje claro y no toca la base',
      async (_n, valor) => {
        const manual = await crearVuelo(ds);
        const error = await servicio({ DEMO_CONTRASENA: valor })
          .ejecutar()
          .catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ErrorSemillaDemo);
        expect((error as Error).message).toContain('DEMO_CONTRASENA');
        expect(
          await contar(`vuelo WHERE codigo_vuelo = ${manual.codigo}`),
        ).toBe(1);
        expect(archivosDeVuelos()).toHaveLength(0);
      },
    );

    it('si algo falla a mitad, la base queda como estaba y las imágenes nuevas se borran', async () => {
      // Una cuenta ajena con el usuario de un cliente de prueba rompe la inserción de clientes,
      // después de haber borrado los vuelos dentro de la transacción.
      await crearCuenta(ds, {
        usuario: 'andres.demo',
        correo: 'otro.andres@correo.co',
      });
      const manual = await crearVuelo(ds, { imagen: IMAGEN_PREVIA });
      await crearViajero(ds);
      await expect(sembrar()).rejects.toThrow();

      expect(await contar('vuelo')).toBe(1);
      expect(await contar(`vuelo WHERE codigo_vuelo = ${manual.codigo}`)).toBe(
        1,
      );
      expect(await contar('viajero')).toBe(1);
      expect(await contar('reserva')).toBe(0);
      expect(await contar('silla')).toBe(0);
      expect(await contar('noticia')).toBe(0);
      expect(await claves()).toEqual([IMAGEN_PREVIA]);
      expect(archivosDeVuelos()).toHaveLength(0);
    });
  });

  describe('011: datos para presentar la cancelación por fuerza mayor (B5)', () => {
    /** Suma de los saldos de todas las tarjetas, en dígitos enteros. */
    const sumaSaldos = async (): Promise<string> =>
      (
        await ds.query<{ s: string }[]>(
          `SELECT trunc(COALESCE(sum(saldo), 0))::text AS s FROM tarjeta_simulada`,
        )
      )[0].s;

    /** Servicios de fuerza mayor (administrador y comprador) con correo en modo brevo simulado (sin red): omite @example.test. */
    const fuerzaMayorConBrevo = () => {
      const valores: Record<string, string> = {
        MAIL_MODE: 'brevo',
        BREVO_API_KEY: 'clave-de-prueba',
        BREVO_SENDER_EMAIL: 'no-responder@aerolink.test',
        BREVO_SENDER_NAME: 'Aerolink',
        FRONTEND_URL: 'http://localhost:4200',
      };
      const config = {
        getOrThrow: (k: string) => valores[k],
        get: (k: string) => valores[k],
      } as unknown as ConfigService;
      const correoBrevo = new CorreoService(config, [0, 0, 0]);
      const noticias = new NoticiasService(
        ds,
        correoBrevo,
        config,
        almacenamiento,
      );
      return {
        correoBrevo,
        servicio: new FuerzaMayorService(
          ds,
          app.get(DisponibilidadService),
          noticias,
          correoBrevo,
          config,
        ),
        solucion: new SolucionFuerzaMayorService(
          ds,
          app.get(DisponibilidadService),
          correoBrevo,
        ),
      };
    };

    it('B5.2: dos vuelos con pagados y reservados en ambas clases, candidatos sin cupo y una reserva con un menor', async () => {
      await sembrar();
      const cod = await codigos();
      const disponibilidad = app.get(DisponibilidadService);
      const pagadosPorClase = async (codigo: number) => {
        const f: { clase: string; n: string }[] = await ds.query(
          `SELECT t.clase, count(*) AS n
           FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
           WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA' GROUP BY t.clase`,
          [codigo],
        );
        return new Map(f.map((x) => [x.clase, Number(x.n)]));
      };

      const v24 = await pagadosPorClase(cod[23]);
      expect(v24.get('ECONOMICA')).toBeGreaterThan(0);
      expect(v24.get('PRIMERA')).toBeGreaterThan(0);
      expect(
        (await disponibilidad.resumenVentas(cod[23])).reservasSinPagar,
      ).toBe(3);
      // El 19 tiene la primera llena y el 25 está lleno: candidatos sin cupo en esa clase.
      const cupos = await disponibilidad.cuposDeVuelos([cod[18], cod[24]]);
      expect(cupos.get(cod[18])).toEqual({ ECONOMICA: 125, PRIMERA: 0 });
      expect(cupos.get(cod[24])).toEqual({ ECONOMICA: 0, PRIMERA: 0 });
      // Una reserva con un adulto en primera y un menor de 9 años en económica.
      const mixta: { clase: string; edad: number }[] = await ds.query(
        `SELECT t.clase, extract(year from age(v.fecha_nacimiento))::int AS edad
         FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
         JOIN viajero v ON v.id_viajero = t.id_viajero
         WHERE r.codigo_vuelo = $1 AND r.estado = 'PAGADA'
           AND EXISTS (SELECT 1 FROM tiquete t2 JOIN viajero v2 ON v2.id_viajero = t2.id_viajero
                       WHERE t2.id_reserva = r.id_reserva
                         AND v2.fecha_nacimiento > current_date - interval '18 years')
         ORDER BY t.clase`,
        [cod[23]],
      );
      expect(mixta.map((x) => [x.clase, x.edad < 18])).toEqual([
        ['ECONOMICA', true],
        ['PRIMERA', false],
      ]);

      const v11 = await pagadosPorClase(cod[10]);
      expect(v11.get('ECONOMICA')).toBeGreaterThan(0);
      expect(v11.get('PRIMERA')).toBeGreaterThan(0);
      expect(
        (await disponibilidad.resumenVentas(cod[10])).reservasSinPagar,
      ).toBe(2);

      // Vuelo 15: solo reservas sin pagar (HU12-V7).
      expect((await pagadosPorClase(cod[14])).size).toBe(0);
      expect(
        (await disponibilidad.resumenVentas(cod[14])).reservasSinPagar,
      ).toBe(2);
    });

    it('B5.3: los datos sembrados cumplen RF-20, J4 y RF-27', async () => {
      await sembrar();
      const exceso: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM (
           SELECT r.id_cliente, r.codigo_vuelo
           FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
           WHERE r.estado = 'PAGADA'
           GROUP BY r.id_cliente, r.codigo_vuelo HAVING count(*) > 5) x`,
      );
      expect(Number(exceso[0].n)).toBe(0);
      const repetidos: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM (
           SELECT r.codigo_vuelo, v.tipo_documento, v.documento
           FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
           JOIN viajero v ON v.id_viajero = t.id_viajero
           WHERE r.estado = 'PAGADA' OR (r.estado = 'RESERVADA' AND r.fecha_vencimiento > now())
           GROUP BY r.codigo_vuelo, v.tipo_documento, v.documento HAVING count(*) > 1) x`,
      );
      expect(Number(repetidos[0].n)).toBe(0);
      const soloMenores: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM reserva r
         WHERE EXISTS (SELECT 1 FROM tiquete t JOIN viajero v ON v.id_viajero = t.id_viajero
                       WHERE t.id_reserva = r.id_reserva
                         AND v.fecha_nacimiento > current_date - interval '18 years')
           AND NOT EXISTS (SELECT 1 FROM tiquete t JOIN viajero v ON v.id_viajero = t.id_viajero
                           WHERE t.id_reserva = r.id_reserva
                             AND v.fecha_nacimiento <= current_date - interval '18 years')`,
      );
      expect(Number(soloMenores[0].n)).toBe(0);
      expect(
        await contar(
          `viajero WHERE fecha_nacimiento > current_date - interval '18 years'`,
        ),
      ).toBe(1);
    });

    it('la cancelación sembrada: vuelo 4 CANCELADO con su noticia, reserva reubicada y una derivada cuya tarjeta se halla por la cadena', async () => {
      await sembrar();
      const cod = await codigos();
      const noticia: { titulo: string; contenido: string }[] = await ds.query(
        `SELECT titulo, contenido FROM noticia WHERE tipo = 'CANCELACION' AND codigo_vuelo = $1`,
        [cod[3]],
      );
      expect(noticia).toHaveLength(1);
      expect(noticia[0].titulo).toBe(
        `Vuelo ${cod[3]} cancelado por fuerza mayor`,
      );
      expect(noticia[0].contenido).toContain('Pereira → Cartagena');
      expect(noticia[0].contenido).toContain('Motivo: Cierre del aeropuerto');
      // La eligió el comprador (020): REUBICAR, no automática.
      const resoluciones: {
        tipo: string;
        codigo_vuelo_nuevo: number;
        automatica: boolean;
      }[] = await ds.query(
        `SELECT ra.tipo, ra.codigo_vuelo_nuevo, ra.automatica
         FROM resolucion_afectacion ra
         JOIN tiquete t ON t.id_tiquete = ra.id_tiquete
         JOIN reserva r ON r.id_reserva = t.id_reserva
         WHERE r.codigo_vuelo = $1`,
        [cod[3]],
      );
      expect(resoluciones).toEqual([
        { tipo: 'REUBICAR', codigo_vuelo_nuevo: cod[0], automatica: false },
        { tipo: 'REUBICAR', codigo_vuelo_nuevo: cod[0], automatica: false },
      ]);
      const derivada: { id_reserva: string; estado: string }[] = await ds.query(
        `SELECT id_reserva, estado FROM reserva
         WHERE codigo_vuelo = $1 AND id_reserva_origen IS NOT NULL`,
        [cod[0]],
      );
      expect(derivada).toHaveLength(1);
      expect(derivada[0].estado).toBe('PAGADA');
      // La derivada copia la fecha de pago y el porcentaje de su origen (X9).
      const copia: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM reserva d JOIN reserva o ON o.id_reserva = d.id_reserva_origen
         WHERE d.fecha_pago IS DISTINCT FROM o.fecha_pago`,
      );
      expect(Number(copia[0].n)).toBe(0);
      const porcentajes: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM tiquete td JOIN reserva d ON d.id_reserva = td.id_reserva
         JOIN reserva o ON o.id_reserva = d.id_reserva_origen
         JOIN tiquete tor ON tor.id_reserva = o.id_reserva AND tor.id_viajero = td.id_viajero
         WHERE td.porcentaje_descuento <> tor.porcentaje_descuento
            OR td.precio_pagado <> tor.precio_pagado`,
      );
      expect(Number(porcentajes[0].n)).toBe(0);
      expect(
        await contar(
          `movimiento_financiero WHERE id_reserva = '${derivada[0].id_reserva}'`,
        ),
      ).toBe(0);
      // La cadena llega al PAGO de la reserva de origen: la tarjeta de andres.demo.
      const tiquetes: { id_tiquete: string }[] = await ds.query(
        `SELECT id_tiquete FROM tiquete WHERE id_reserva = $1`,
        [derivada[0].id_reserva],
      );
      const tarjeta: { ultimos4: string }[] = await ds.query(
        tarjetaDeTiquetesSql(),
        [tiquetes.map((t) => t.id_tiquete)],
      );
      expect(tarjeta.map((t) => t.ultimos4)).toEqual(['0002', '0002']);
      // Cancelar el vuelo 1 reembolsaría por la cadena, a esa tarjeta.
      const pendientes = await cargarTiquetesReserva(
        ds.manager,
        { codigoVuelo: cod[0] },
        new Date(),
      );
      expect(
        pendientes.some((r) =>
          r.tiquetes.some((t) => t.tarjeta?.ultimos4 === '0002'),
        ),
      ).toBe(true);
    });

    it('B5.4: cancelar el vuelo 24 deja sus reservas pendientes y cada comprador elige las tres soluciones, sin ningún correo a @example.test', async () => {
      await sembrar();
      const cod = await codigos();
      const { servicio, solucion, correoBrevo } = fuerzaMayorConBrevo();
      const fetchSimulado = jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue({ ok: true, status: 201 } as Response);
      try {
        const v: { version: number }[] = await ds.query(
          `SELECT version FROM vuelo WHERE codigo_vuelo = $1`,
          [cod[23]],
        );
        const saldosAntes = await sumaSaldos();
        const resolucionesAntes = await contar('resolucion_afectacion');
        const automaticasAntes = await contar(
          'resolucion_afectacion WHERE automatica',
        );
        const resultado = await servicio.confirmar(cod[23], {
          version: v[0].version,
          motivo: 'CIERRE_AEROPUERTO',
        });
        await correoBrevo.esperarPendientes();

        expect(resultado.estado).toBe('CANCELADO');
        expect(resultado.motivo).toBe(
          'Cierre del aeropuerto o del espacio aéreo',
        );
        expect(resultado.sinVentana).toBe(false);
        expect(resultado.reservasPendientes).toBeGreaterThan(0);
        expect(resultado.reservasSinPagarCanceladas).toBe(3);
        // Con ventana no se guarda ninguna resolución ni se mueve dinero (E6).
        expect(await contar('resolucion_afectacion')).toBe(resolucionesAntes);
        expect(await sumaSaldos()).toBe(saldosAntes);

        // Cada comprador abre su página y ve los candidatos por acción.
        const reservas: { id_reserva: string; id_cliente: string }[] =
          await ds.query(
            `SELECT id_reserva, id_cliente FROM reserva
             WHERE codigo_vuelo = $1 AND estado = 'PAGADA'
             ORDER BY fecha_creacion, codigo_reserva`,
            [cod[23]],
          );
        expect(reservas).toHaveLength(resultado.reservasPendientes);
        const paginas: PaginaSolucionDto[] = [];
        for (const r of reservas) {
          paginas.push(await solucion.obtener(r.id_reserva, r.id_cliente));
        }
        const porAccion = (p: PaginaSolucionDto, accion: string) =>
          p.candidatos
            .filter((c) => c.accion === accion)
            .map((c) => c.codigo)
            .sort((a, b) => a - b);
        for (const p of paginas) {
          expect(porAccion(p, 'REPROGRAMAR')).toEqual([cod[18], cod[19]]);
          expect(porAccion(p, 'REUBICAR')).toEqual(
            expect.arrayContaining([cod[5], cod[22]]),
          );
          // El 19 tiene la primera llena: candidato sin cupo en esa clase.
          expect(p.candidatos.find((c) => c.codigo === cod[18])!.cupos).toEqual(
            {
              ECONOMICA: 125,
              PRIMERA: 0,
            },
          );
        }
        // Una reserva con un adulto en primera y un menor de 9 años en económica.
        const conMenor = paginas.filter((p) => p.incluyeMenor);
        expect(conMenor).toHaveLength(1);
        expect(
          conMenor[0].viajeros.map((t) => [t.clase, t.menor, t.edad]).sort(),
        ).toEqual([
          ['ECONOMICA', true, 9],
          ['PRIMERA', false, expect.any(Number) as number],
        ]);

        // Los compradores eligen: la reserva con el menor y las de primera se
        // reubican (el menor va unido a su adulto, V9); las de económica se
        // reparten entre reprogramar y reembolsar.
        let economicas = 0;
        let reprogramados = 0;
        let reubicados = 0;
        let reembolsados = 0;
        let reintegrado = 0;
        for (const [i, p] of paginas.entries()) {
          const soluciones = p.viajeros.map((t) => {
            if (p.incluyeMenor || t.clase === 'PRIMERA') {
              return {
                idTiquete: t.idTiquete,
                tipo: TipoResolucion.REUBICAR,
                codigoVueloNuevo: cod[22],
              };
            }
            if (economicas++ % 2 === 0) {
              return {
                idTiquete: t.idTiquete,
                tipo: TipoResolucion.REPROGRAMAR,
                codigoVueloNuevo: cod[19],
              };
            }
            return { idTiquete: t.idTiquete, tipo: TipoResolucion.REINTEGRAR };
          });
          const r = await solucion.confirmar(
            p.idReserva,
            reservas[i].id_cliente,
            { soluciones },
          );
          reprogramados += r.reprogramados;
          reubicados += r.reubicados;
          reembolsados += r.reembolsados;
          reintegrado += Number(r.totalReembolsado);
        }
        await correoBrevo.esperarPendientes();

        expect(reprogramados).toBeGreaterThan(0);
        expect(reubicados).toBeGreaterThan(0);
        expect(reembolsados).toBeGreaterThan(0);
        // Las eligió el comprador: ninguna es automática y no se tocan las sembradas.
        const tiquetes = paginas.reduce((n, p) => n + p.viajeros.length, 0);
        expect(await contar('resolucion_afectacion')).toBe(
          resolucionesAntes + tiquetes,
        );
        expect(await contar('resolucion_afectacion WHERE automatica')).toBe(
          automaticasAntes,
        );
        expect(
          await contar(
            `resolucion_afectacion WHERE tipo = 'REINTEGRAR' AND NOT automatica`,
          ),
        ).toBe(reembolsados);
        // Los saldos suben exactamente por lo reembolsado.
        expect(Number(await sumaSaldos()) - Number(saldosAntes)).toBe(
          reintegrado,
        );
        // Todos los destinatarios son @example.test: no se llamó a Brevo.
        expect(fetchSimulado).not.toHaveBeenCalled();
        expect(correo.correosEnMemoria()).toHaveLength(0);
      } finally {
        fetchSimulado.mockRestore();
      }
    });

    it('B5.5: cancelar el vuelo 11 ofrece candidatos para reprogramar y reubicar, uno sin cupo', async () => {
      await sembrar();
      const cod = await codigos();
      const { servicio, solucion, correoBrevo } = fuerzaMayorConBrevo();
      const fetchSimulado = jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue({ ok: true, status: 201 } as Response);
      try {
        const v: { version: number }[] = await ds.query(
          `SELECT version FROM vuelo WHERE codigo_vuelo = $1`,
          [cod[10]],
        );
        await servicio.confirmar(cod[10], {
          version: v[0].version,
          motivo: 'CIERRE_AEROPUERTO',
        });
        await correoBrevo.esperarPendientes();
        const reserva: { id_reserva: string; id_cliente: string }[] =
          await ds.query(
            `SELECT id_reserva, id_cliente FROM reserva
             WHERE codigo_vuelo = $1 AND estado = 'PAGADA'
             ORDER BY fecha_creacion, codigo_reserva LIMIT 1`,
            [cod[10]],
          );
        const p = await solucion.obtener(
          reserva[0].id_reserva,
          reserva[0].id_cliente,
        );
        // El 25 está lleno: candidato para reprogramar sin cupos en ninguna clase.
        const c25 = p.candidatos.find((c) => c.codigo === cod[24])!;
        expect(c25.accion).toBe('REPROGRAMAR');
        expect(c25.cupos).toEqual({ ECONOMICA: 0, PRIMERA: 0 });
        expect(p.candidatos.map((c) => c.codigo)).toEqual(
          expect.arrayContaining([cod[9], cod[0], cod[4], cod[11]]),
        );
        expect(fetchSimulado).not.toHaveBeenCalled();
      } finally {
        fetchSimulado.mockRestore();
      }
    });

    describe('020: las cancelaciones sembradas (vuelos 4, 27 y 28)', () => {
      const idCliente = async (usuario: string): Promise<string> =>
        (
          await ds.query<{ id_usuario: string }[]>(
            `SELECT id_usuario FROM usuario WHERE usuario = $1`,
            [usuario],
          )
        )[0].id_usuario;
      const reservaDe = async (codigoVuelo: number): Promise<string> =>
        (
          await ds.query<{ id_reserva: string }[]>(
            `SELECT id_reserva FROM reserva
             WHERE codigo_vuelo = $1 AND id_reserva_origen IS NULL`,
            [codigoVuelo],
          )
        )[0].id_reserva;

      it('el vuelo 4 quedó resuelto por el comprador: cancelada por la aerolínea, con su reubicación', async () => {
        await sembrar();
        const cod = await codigos();
        const andres = await idCliente(CLIENTE_COMPRADOR_DEMO);
        const d = await app
          .get(MisViajesService)
          .detalle(andres, await reservaDe(cod[3]));
        expect(d.etiqueta).toBe('CANCELADA_AEROLINEA');
        expect(d.solucion).toBeNull();
        expect(d.reembolsoAutomatico).toBeNull();
        expect(d.viajeros.every((x) => x.solucion !== null)).toBe(true);
      });

      it('el vuelo 27 tiene una reserva pendiente con el plazo en días, sin resoluciones ni movimientos de reembolso', async () => {
        await sembrar();
        const cod = await codigos();
        const andres = await idCliente(CLIENTE_COMPRADOR_DEMO);
        const id = await reservaDe(cod[26]);
        const d = await app.get(MisViajesService).detalle(andres, id);
        expect(d.etiqueta).toBe('ELIGE_SOLUCION');
        expect(d.viajeros).toHaveLength(3);
        expect(d.solucion).toMatchObject({ puedeElegir: true });
        expect(
          new Date(d.solucion!.plazo).getTime() - Date.now(),
        ).toBeGreaterThan(48 * 3_600_000);
        expect(
          await contar(
            `resolucion_afectacion ra JOIN tiquete t ON t.id_tiquete = ra.id_tiquete
             WHERE t.id_reserva = '${id}'`,
          ),
        ).toBe(0);
        expect(
          await contar(
            `movimiento_financiero WHERE id_reserva = '${id}' AND tipo = 'REINTEGRO'`,
          ),
        ).toBe(0);
        // La página del comprador la abre: el vuelo 1 (misma ruta) es candidato.
        const pagina = await app
          .get(SolucionFuerzaMayorService)
          .obtener(id, andres);
        expect(pagina.candidatos.find((c) => c.codigo === cod[0])?.accion).toBe(
          'REPROGRAMAR',
        );
        expect(pagina.motivo).toContain('Huelga o paro del personal');
      });

      it('el comprador resuelve la reserva sembrada del vuelo 27: reprograma dos tiquetes (RF-20: 2 + 2 + 1 en el vuelo 1) y reembolsa uno', async () => {
        await sembrar();
        const cod = await codigos();
        const andres = await idCliente(CLIENTE_COMPRADOR_DEMO);
        const id = await reservaDe(cod[26]);
        const { solucion } = fuerzaMayorConBrevo();
        const pagina = await solucion.obtener(id, andres);
        expect(
          pagina.ocupacion.find((o) => o.codigoVuelo === cod[0])
            ?.tiquetesPagados,
        ).toBe(2);
        const [a, b, c] = pagina.viajeros;
        const r = await solucion.confirmar(id, andres, {
          soluciones: [
            {
              idTiquete: a.idTiquete,
              tipo: TipoResolucion.REPROGRAMAR,
              codigoVueloNuevo: cod[0],
            },
            {
              idTiquete: b.idTiquete,
              tipo: TipoResolucion.REPROGRAMAR,
              codigoVueloNuevo: cod[0],
            },
            { idTiquete: c.idTiquete, tipo: TipoResolucion.REINTEGRAR },
          ],
        });
        expect(r).toMatchObject({ reprogramados: 2, reembolsados: 1 });
        expect(r.reservasNuevas).toHaveLength(1);
        expect(r.reservasNuevas[0].codigoVuelo).toBe(cod[0]);
        expect(
          await contar(
            `resolucion_afectacion WHERE NOT automatica AND tipo = 'REINTEGRAR'
               AND id_tiquete = '${c.idTiquete}'`,
          ),
        ).toBe(1);
      });

      it('el vuelo 28 quedó reembolsado automáticamente sin ventana: resoluciones y REINTEGRO con la fecha de la noticia, y el detalle lo reconoce', async () => {
        await sembrar();
        const cod = await codigos();
        const andres = await idCliente(CLIENTE_COMPRADOR_DEMO);
        const id = await reservaDe(cod[27]);
        const d = await app.get(MisViajesService).detalle(andres, id);
        expect(d.etiqueta).toBe('REEMBOLSADA_AUTOMATICAMENTE');
        expect(d.solucion).toBeNull();
        expect(d.reembolsoAutomatico).toMatchObject({
          tipo: 'SIN_VENTANA',
          monto: d.total,
          tarjeta: { tipo: 'CREDITO', ultimos4: '0002' },
        });

        const noticia: { fecha_publicacion: Date }[] = await ds.query(
          `SELECT fecha_publicacion FROM noticia
           WHERE tipo = 'CANCELACION' AND codigo_vuelo = $1`,
          [cod[27]],
        );
        const resoluciones: {
          tipo: string;
          automatica: boolean;
          fecha: Date;
          monto: string;
          precio: string;
        }[] = await ds.query(
          `SELECT ra.tipo, ra.automatica, ra.fecha,
                  trunc(ra.monto_reintegrado)::text AS monto,
                  trunc(t.precio_pagado)::text AS precio
           FROM resolucion_afectacion ra JOIN tiquete t ON t.id_tiquete = ra.id_tiquete
           WHERE t.id_reserva = $1`,
          [id],
        );
        expect(resoluciones).toHaveLength(2);
        for (const x of resoluciones) {
          expect(x).toMatchObject({ tipo: 'REINTEGRAR', automatica: true });
          expect(x.monto).toBe(x.precio);
          // Misma fecha que la noticia: así se reconoce el reembolso sin ventana.
          expect(x.fecha.getTime()).toBe(
            noticia[0].fecha_publicacion.getTime(),
          );
        }
        expect(d.reembolsoAutomatico!.fecha).toBe(
          noticia[0].fecha_publicacion.toISOString(),
        );

        // Un REINTEGRO por tiquete, encadenado desde el saldo tras el PAGO.
        const movimientos: {
          tipo: string;
          monto: string;
          saldo_posterior: string;
          fecha: Date;
        }[] = await ds.query(
          `SELECT tipo, trunc(monto)::text AS monto,
                  trunc(saldo_posterior)::text AS saldo_posterior, fecha
           FROM movimiento_financiero WHERE id_reserva = $1 ORDER BY numero`,
          [id],
        );
        expect(movimientos.map((m) => m.tipo)).toEqual([
          'PAGO',
          'REINTEGRO',
          'REINTEGRO',
        ]);
        const pago = movimientos[0];
        expect(Number(pago.monto)).toBe(Number(d.total));
        expect(
          movimientos.slice(1).reduce((s, m) => s + Number(m.monto), 0),
        ).toBe(Number(d.total));
        // Los REINTEGRO siguen a todos los PAGO de la tarjeta: el segundo suma
        // su monto al primero y deja el saldo final de la tarjeta.
        expect(
          Number(movimientos[2].saldo_posterior) -
            Number(movimientos[1].saldo_posterior),
        ).toBe(Number(movimientos[2].monto));
        const tarjeta: { saldo: string }[] = await ds.query(
          `SELECT trunc(t.saldo)::text AS saldo FROM tarjeta_simulada t
           JOIN movimiento_financiero m ON m.id_tarjeta = t.id_tarjeta
           WHERE m.id_reserva = $1 LIMIT 1`,
          [id],
        );
        expect(movimientos[2].saldo_posterior).toBe(tarjeta[0].saldo);
        for (const m of movimientos.slice(1)) {
          expect(m.fecha.getTime()).toBe(
            noticia[0].fecha_publicacion.getTime(),
          );
        }
        // La tarea de reembolso no la vuelve a tocar: ya tiene resoluciones.
        expect(
          await contar(
            `reserva r JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
             WHERE r.id_reserva = '${id}' AND ${pendienteSolucionSql('r', 'v')}`,
          ),
        ).toBe(0);
      });
    });
  });

  describe('015: saldos coherentes y los casos de Z3 (E6)', () => {
    const una = async <T>(
      sql: string,
      parametros: unknown[] = [],
    ): Promise<T> => {
      const filas: T[] = await ds.query(sql, parametros);
      return filas[0];
    };

    it('E6.2: cada saldo es la suma de sus movimientos, cada saldo_posterior es el encadenado y hay un solo PAGO por PAGADA original', async () => {
      await sembrar();
      const saldos: { saldo: string; suma: string }[] = await ds.query(
        `SELECT trunc(t.saldo)::text AS saldo,
                trunc(COALESCE(sum(CASE WHEN m.tipo = 'PAGO' THEN -m.monto ELSE m.monto END), 0))::text AS suma
         FROM tarjeta_simulada t LEFT JOIN movimiento_financiero m ON m.id_tarjeta = t.id_tarjeta
         GROUP BY t.id_tarjeta, t.saldo`,
      );
      expect(saldos.length).toBeGreaterThan(0);
      for (const f of saldos) {
        expect(f.saldo).toBe(f.suma);
      }
      // Cada tarjeta vigente parte de la RECARGA de 50.000.000 y nunca queda negativa.
      expect(
        await contar(
          `tarjeta_simulada WHERE saldo > ${RECARGA_INICIAL_DEMO} OR saldo < 0`,
        ),
      ).toBe(0);
      const desencadenados: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM (
           SELECT m.saldo_posterior,
                  sum(CASE WHEN m.tipo = 'PAGO' THEN -m.monto ELSE m.monto END)
                    OVER (PARTITION BY m.id_tarjeta ORDER BY m.fecha, m.numero) AS corrido
           FROM movimiento_financiero m) x
         WHERE x.saldo_posterior <> x.corrido`,
      );
      expect(Number(desencadenados[0].n)).toBe(0);
      const pagosPorReserva: { n: string }[] = await ds.query(
        `SELECT count(*) AS n FROM reserva r
         WHERE r.estado = 'PAGADA' AND r.id_reserva_origen IS NULL
           AND (SELECT count(*) FROM movimiento_financiero m
                WHERE m.id_reserva = r.id_reserva AND m.tipo = 'PAGO') <> 1`,
      );
      expect(Number(pagosPorReserva[0].n)).toBe(0);
      // Cada PAGO lleva la fecha de pago de su reserva.
      expect(
        await contar(
          `movimiento_financiero m JOIN reserva r ON r.id_reserva = m.id_reserva
           WHERE m.tipo = 'PAGO' AND m.fecha <> r.fecha_pago`,
        ),
      ).toBe(0);
    });

    it('E6.3: toda PAGADA tiene fecha_pago y toda RESERVADA o VENCIDA vence según J6', async () => {
      await sembrar();
      expect(
        await contar(`reserva WHERE estado = 'PAGADA' AND fecha_pago IS NULL`),
      ).toBe(0);
      expect(
        await contar(
          `reserva r JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
           WHERE r.estado IN ('RESERVADA', 'VENCIDA')
             AND r.fecha_vencimiento <> LEAST(
               r.fecha_creacion + interval '24 hours',
               v.salida - (CASE v.tipo WHEN 'NACIONAL' THEN 1 ELSE 3 END) * interval '1 hour')`,
        ),
      ).toBe(0);
    });

    it('E6.4: los casos de Z3 de laura.demo y mateo.demo existen', async () => {
      await sembrar();
      const cod = await codigos();
      const laura = await una<{ id_usuario: string }>(
        `SELECT id_usuario FROM usuario WHERE usuario = 'laura.demo'`,
      );
      const deLaura = async (vuelo: number, estado: string) =>
        ds.query<
          {
            id_reserva: string;
            codigo_reserva: string | null;
            cerca: boolean;
          }[]
        >(
          `SELECT r.id_reserva, r.codigo_reserva, true AS cerca FROM reserva r
           WHERE r.id_cliente = $1 AND r.codigo_vuelo = $2 AND r.estado = $3`,
          [laura.id_usuario, cod[vuelo - 1], estado],
        );

      // Dos tarjetas: una vigente con saldo y una vencida sin movimientos.
      const tarjetas: {
        tipo: string;
        vencida: boolean;
        movimientos: string;
        saldo: string;
      }[] = await ds.query(
        `SELECT t.tipo, t.fecha_vencimiento < (now() AT TIME ZONE 'America/Bogota')::date AS vencida,
                (SELECT count(*) FROM movimiento_financiero m WHERE m.id_tarjeta = t.id_tarjeta)::text AS movimientos,
                trunc(t.saldo)::text AS saldo
         FROM tarjeta_simulada t WHERE t.id_cliente = $1 ORDER BY t.tipo`,
        [laura.id_usuario],
      );
      expect(tarjetas).toHaveLength(2);
      expect(tarjetas[0]).toMatchObject({ tipo: 'CREDITO', vencida: false });
      expect(Number(tarjetas[0].saldo)).toBeGreaterThan(0);
      expect(tarjetas[1]).toEqual({
        tipo: 'DEBITO',
        vencida: true,
        movimientos: '0',
        saldo: '0',
      });
      // Último día del mes anterior, en la fecha de Colombia.
      expect(
        await contar(
          `tarjeta_simulada WHERE tipo = 'DEBITO' AND fecha_vencimiento =
             (date_trunc('month', now() AT TIME ZONE 'America/Bogota') - interval '1 day')::date`,
        ),
      ).toBe(1);

      // Vence en pocos minutos.
      expect(await deLaura(20, 'RESERVADA')).toHaveLength(1);
      expect(
        await contar(
          `reserva WHERE id_cliente = '${laura.id_usuario}' AND estado = 'RESERVADA'
             AND fecha_vencimiento BETWEEN now() + interval '10 minutes' AND now() + interval '16 minutes'`,
        ),
      ).toBe(1);
      // Ya vencida: estado VENCIDA, vencimiento hace unos dos días.
      expect(await deLaura(6, 'VENCIDA')).toHaveLength(1);
      expect(
        await contar(
          `reserva WHERE id_cliente = '${laura.id_usuario}' AND estado = 'VENCIDA'
             AND fecha_vencimiento BETWEEN now() - interval '2 days 5 minutes' AND now() - interval '1 day 23 hours'`,
        ),
      ).toBe(1);
      // Compra de un vuelo que sale en menos de 1 hora (el vuelo 26, nacional).
      expect(await deLaura(26, 'PAGADA')).toHaveLength(1);
      expect(
        await contar(
          `vuelo WHERE codigo_vuelo = ${cod[25]} AND estado = 'PROGRAMADO' AND tipo = 'NACIONAL'
             AND salida BETWEEN now() + interval '45 minutes' AND now() + interval '55 minutes'`,
        ),
      ).toBe(1);
      // Compra cancelable: PROGRAMADO y a más de 1 hora.
      expect(await deLaura(17, 'PAGADA')).toHaveLength(1);
      expect(
        await contar(
          `vuelo WHERE codigo_vuelo = ${cod[16]} AND estado = 'PROGRAMADO' AND salida > now() + interval '1 hour'`,
        ),
      ).toBe(1);
      // Compra de un vuelo realizado.
      expect(await deLaura(2, 'PAGADA')).toHaveLength(1);
      expect(
        await contar(
          `vuelo WHERE codigo_vuelo = ${cod[1]} AND estado = 'REALIZADO'`,
        ),
      ).toBe(1);
      // Carrito con un ítem de un vuelo sin cupo: clase y cantidad, sin tiquetes ni código.
      const item = await deLaura(25, 'EN_CARRITO');
      expect(item).toHaveLength(1);
      expect(item[0].codigo_reserva).toBeNull();
      expect(
        await contar(`tiquete WHERE id_reserva = '${item[0].id_reserva}'`),
      ).toBe(0);
      expect(
        await contar(
          `reserva r JOIN carrito c ON c.id_carrito = r.id_carrito
           WHERE r.id_reserva = '${item[0].id_reserva}' AND c.id_cliente = '${laura.id_usuario}'
             AND r.clase = 'ECONOMICA' AND r.cantidad_pasajeros = 1`,
        ),
      ).toBe(1);
      expect(
        await contar(
          `tiquete t JOIN reserva r ON r.id_reserva = t.id_reserva
           WHERE r.codigo_vuelo = ${cod[24]} AND t.clase = 'ECONOMICA'
             AND (r.estado = 'PAGADA' OR (r.estado = 'RESERVADA' AND r.fecha_vencimiento > now()))`,
        ),
      ).toBe(125);
      // El primer viajero de cada reserva con tiquetes es Laura (B2).
      expect(
        await contar(
          `viajero WHERE id_cliente = '${laura.id_usuario}' AND documento = '${LAURA.dni}'
             AND tipo_documento = 'CEDULA_CIUDADANIA'`,
        ),
      ).toBe(5);

      // Mateo: cumple 15 años hoy en Colombia, con tarjeta de identidad y sin tarjetas (016).
      const mateo = await una<{ id_usuario: string; edad: string }>(
        `SELECT id_usuario,
                (fecha_nacimiento = (now() AT TIME ZONE 'America/Bogota')::date - interval '15 years')::text AS edad
         FROM usuario WHERE usuario = 'mateo.demo' AND tipo_documento = 'TARJETA_IDENTIDAD'
           AND dni ~ '^[0-9]{10}$'`,
      );
      expect(mateo.edad).toBe('true');
      expect(
        await contar(
          `tarjeta_simulada WHERE id_cliente = '${mateo.id_usuario}'`,
        ),
      ).toBe(0);
    });

    it('E6.5: dos ejecuciones seguidas dejan el mismo resultado y no borran usuarios que no son clientes de prueba', async () => {
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        correo: 'admin.otro@correo.co',
        usuario: 'admin.otro',
        datosPersonales: true,
      });
      const foto = async (): Promise<string> =>
        JSON.stringify([
          await ds.query(
            `SELECT u.usuario, t.numero, trunc(t.saldo)::text AS saldo, t.fecha_vencimiento::text AS vence
             FROM tarjeta_simulada t JOIN usuario u ON u.id_usuario = t.id_cliente
             ORDER BY u.usuario, t.numero`,
          ),
          await ds.query(
            `SELECT u.usuario, r.estado, v.origen_n, count(t.id_tiquete)::text AS tiquetes
             FROM reserva r JOIN usuario u ON u.id_usuario = r.id_cliente
             JOIN (SELECT v.codigo_vuelo, o.nombre || '>' || d.nombre AS origen_n FROM vuelo v
                   JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
                   JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino) v ON v.codigo_vuelo = r.codigo_vuelo
             LEFT JOIN tiquete t ON t.id_reserva = r.id_reserva
             GROUP BY u.usuario, r.estado, v.origen_n, r.id_reserva ORDER BY 1, 2, 3, 4`,
          ),
          await ds.query(
            `SELECT 'movimientos' AS tabla, tipo AS dato, count(*)::text AS n FROM movimiento_financiero GROUP BY tipo
             UNION ALL SELECT 'viajero', tipo_documento, count(*)::text FROM viajero GROUP BY tipo_documento
             UNION ALL SELECT 'carrito', '', count(*)::text FROM carrito
             UNION ALL SELECT 'promocion', activa::text, count(*)::text FROM promocion GROUP BY activa
             ORDER BY 1, 2`,
          ),
        ]);
      await sembrar();
      const primera = await foto();
      await sembrar();
      expect(await foto()).toBe(primera);
      expect(await contar(`usuario WHERE id_usuario = '${admin.id}'`)).toBe(1);
    }, 30_000);

    it('clarificación 11: borra las tarjetas, viajeros y carritos de todos los clientes, no solo los de prueba', async () => {
      const cliente = await crearCuenta(ds, {
        correo: 'cliente.real@correo.co',
      });
      const vuelo = await crearVuelo(ds);
      await ds.query(
        `INSERT INTO tarjeta_simulada (id_cliente, numero, fecha_vencimiento, titular, tipo, saldo)
         VALUES ($1, '4999999999999999', '2035-12-31', 'Real', 'CREDITO', 0)`,
        [cliente.id],
      );
      await ds.query(`INSERT INTO carrito (id_cliente) VALUES ($1)`, [
        cliente.id,
      ]);
      await crearViajero(ds, { idCliente: cliente.id });
      await sembrar();
      expect(await contar(`usuario WHERE id_usuario = '${cliente.id}'`)).toBe(
        1,
      );
      expect(
        await contar(`tarjeta_simulada WHERE id_cliente = '${cliente.id}'`),
      ).toBe(0);
      expect(await contar(`carrito WHERE id_cliente = '${cliente.id}'`)).toBe(
        0,
      );
      expect(await contar(`viajero WHERE id_cliente = '${cliente.id}'`)).toBe(
        0,
      );
      expect(await contar(`vuelo WHERE codigo_vuelo = ${vuelo.codigo}`)).toBe(
        0,
      );
    });
  });

  it('024, CL3: camila.demo queda con un mensaje respondido por admin.demo y uno pendiente; repetir no duplica ni borra a admin.demo', async () => {
    const resumen = await sembrar();
    expect(resumen).toContain('admin.demo');
    const leer = () =>
      ds.query<
        {
          estado: string;
          contenido: string;
          original: string | null;
          admin: string | null;
          vista: Date | null;
        }[]
      >(
        `SELECT m.estado, m.contenido, m.id_mensaje_original AS original,
                a.usuario AS admin, m.fecha_vista AS vista
         FROM mensaje m
         JOIN usuario c ON c.id_usuario = m.id_cliente
         LEFT JOIN usuario a ON a.id_usuario = m.id_administrador
         WHERE c.usuario = 'camila.demo'
         ORDER BY m.fecha_hora`,
      );
    const filas = await leer();
    expect(filas).toHaveLength(3);
    const originales = filas.filter((f) => f.original === null);
    expect(originales.map((f) => f.estado).sort()).toEqual([
      'PENDIENTE',
      'RESPONDIDO',
    ]);
    const respuesta = filas.find((f) => f.original !== null)!;
    expect(respuesta.admin).toBe('admin.demo');
    expect(respuesta.vista).not.toBeNull();

    const admin = await ds.query<{ id_usuario: string; estado: string }[]>(
      `SELECT id_usuario, estado FROM usuario
       WHERE usuario = 'admin.demo' AND tipo = 'ADMINISTRADOR'`,
    );
    expect(admin).toHaveLength(1);
    expect(admin[0].estado).toBe('ACTIVO');

    // Un mensaje de un cliente real no se toca al repetir.
    const real = await crearCuenta(ds);
    await ds.query(
      `INSERT INTO mensaje (id_cliente, contenido, estado) VALUES ($1, 'Real', 'PENDIENTE')`,
      [real.id],
    );
    await sembrar();
    expect(await leer()).toHaveLength(3);
    expect(await contar('mensaje')).toBe(4);
    const despues = await ds.query<{ id_usuario: string }[]>(
      `SELECT id_usuario FROM usuario WHERE usuario = 'admin.demo'`,
    );
    expect(despues).toEqual([{ id_usuario: admin[0].id_usuario }]);
  }, 30_000);

  it('024: un cliente @example.test ajeno con mensajes respondidos por un administrador creado a mano se borra sin error y el administrador sobrevive', async () => {
    const ajeno = await crearCuenta(ds, { correo: 'revisora024@example.test' });
    const adminManual = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    const [{ id_mensaje }]: { id_mensaje: string }[] = await ds.query(
      `INSERT INTO mensaje (id_cliente, contenido, estado)
       VALUES ($1, 'Hola', 'RESPONDIDO') RETURNING id_mensaje`,
      [ajeno.id],
    );
    await ds.query(
      `INSERT INTO mensaje (id_cliente, id_administrador, id_mensaje_original, contenido, estado)
       VALUES ($1, $2, $3, 'Respuesta', 'RESPONDIDO')`,
      [ajeno.id, adminManual.id, id_mensaje],
    );
    await ds.query(
      `INSERT INTO mensaje (id_cliente, contenido, estado) VALUES ($1, 'Pendiente', 'PENDIENTE')`,
      [ajeno.id],
    );
    await sembrar();
    expect(await contar(`usuario WHERE id_usuario = '${ajeno.id}'`)).toBe(0);
    expect(await contar(`mensaje WHERE id_cliente = '${ajeno.id}'`)).toBe(0);
    expect(await contar(`usuario WHERE id_usuario = '${adminManual.id}'`)).toBe(
      1,
    );
  }, 30_000);

  it('022: un check-in existente (de un cliente de prueba y de uno real) no impide repetir la semilla; se borra con su tiquete', async () => {
    await sembrar();
    const filas: { id_tiquete: string; id_cliente: string }[] = await ds.query(
      `SELECT t.id_tiquete, r.id_cliente FROM tiquete t
         JOIN reserva r ON r.id_reserva = t.id_reserva LIMIT 2`,
    );
    expect(filas).toHaveLength(2);
    for (const f of filas) {
      await ds.query(
        `INSERT INTO checkin (id_tiquete, id_cliente, modalidad, codigo_qr, correo_pasabordo)
         VALUES ($1, $2, 'IDENTIFICADO', md5(random()::text), 'a@correo.co')`,
        [f.id_tiquete, f.id_cliente],
      );
    }
    expect(await contar('checkin')).toBe(2);
    await sembrar();
    expect(await contar('checkin')).toBe(0);
  }, 60_000);

  it('022, CL3: imprime la reserva del vuelo en 20 h y el check-in rápido la encuentra abierta, con los 3 viajeros sin check-in', async () => {
    const resumen = await sembrar();
    const compra = compraCheckInDemo(reservasDemo());
    const documentos = compra.tiquetes.map((t) => t.documento);
    const codigo = /reserva (R\d+) con los documentos/.exec(resumen)?.[1];
    expect(codigo).toBeDefined();
    for (const d of documentos) {
      expect(resumen).toContain(d);
    }
    expect(await contar('checkin')).toBe(0);

    const r = await http()
      .post('/api/check-in/rapido')
      .send({ codigoReserva: codigo, documento: documentos[0] })
      .expect(200);
    const cuerpo = r.body as {
      estado: string;
      viajeros: { estado: string }[];
    };
    expect(cuerpo.estado).toBe('DISPONIBLE');
    expect(cuerpo.viajeros).toHaveLength(3);
    expect(cuerpo.viajeros.every((v) => v.estado === 'ELEGIBLE')).toBe(true);

    // Salidas: el vuelo 29 (3 días) aún no abre y el 31 (40 min) ya cerró.
    const cod = await codigos();
    const filas: { n: number; abre: boolean }[] = await ds.query(
      `SELECT codigo_vuelo AS n,
              salida - now() > interval '24 hours' AS abre
       FROM vuelo WHERE codigo_vuelo = ANY($1) ORDER BY codigo_vuelo`,
      [[cod[28], cod[29], cod[30]]],
    );
    expect(filas.map((f) => f.abre)).toEqual([true, false, false]);
    expect(
      await contar(
        `vuelo WHERE codigo_vuelo = ${cod[30]} AND salida - now() < interval '1 hour'`,
      ),
    ).toBe(1);
  });

  it('026: sofia.demo queda con compras de más de 7 días, 3 búsquedas y 48 h sin actividad; sin recomendaciones guardadas, y la tarea le envía el correo', async () => {
    // Un cliente real con una recomendación guardada: se borra con los vuelos y su fecha se reinicia.
    const real = await crearCuenta(ds);
    const vueloPrevio = await crearVuelo(ds);
    await ds.query(
      `UPDATE cliente SET fecha_calculo_recomendacion = now() WHERE id_cliente = $1`,
      [real.id],
    );
    const [{ id_recomendacion }] = await ds.query<
      { id_recomendacion: string }[]
    >(
      `INSERT INTO recomendacion (id_cliente) VALUES ($1) RETURNING id_recomendacion`,
      [real.id],
    );
    await ds.query(
      `INSERT INTO recomendacion_vuelo (id_recomendacion, codigo_vuelo, puntaje) VALUES ($1, $2, 3)`,
      [id_recomendacion, vueloPrevio.codigo],
    );

    const resumen = await sembrar();
    expect(resumen).toContain('Recomendaciones: sofia.demo');
    expect(resumen).toContain('npm run recomendaciones:generar');
    expect(await contar('recomendacion')).toBe(0);
    expect(await contar('recomendacion_vuelo')).toBe(0);
    expect(
      await contar(`cliente WHERE fecha_calculo_recomendacion IS NOT NULL`),
    ).toBe(0);

    const [sofia] = await ds.query<
      { id: string; actividad: Date; correo: string }[]
    >(
      `SELECT id_usuario AS id, fecha_ultima_actividad AS actividad, correo
         FROM usuario WHERE usuario = 'sofia.demo'`,
    );
    const horas = (d: Date) => (Date.now() - new Date(d).getTime()) / 3_600_000;
    expect(horas(sofia.actividad)).toBeGreaterThan(47);
    expect(horas(sofia.actividad)).toBeLessThan(49);

    const compras = await ds.query<{ fecha_pago: Date; fecha_mov: Date }[]>(
      `SELECT r.fecha_pago, mf.fecha AS fecha_mov
         FROM reserva r JOIN movimiento_financiero mf ON mf.id_reserva = r.id_reserva
        WHERE r.id_cliente = $1 AND r.estado = 'PAGADA' AND mf.tipo = 'PAGO'`,
      [sofia.id],
    );
    expect(compras).toHaveLength(2);
    for (const c of compras) {
      expect(horas(c.fecha_pago) / 24).toBeGreaterThan(7);
      expect(new Date(c.fecha_mov).getTime()).toBe(
        new Date(c.fecha_pago).getTime(),
      );
    }
    expect(await contar(`busqueda WHERE id_cliente = '${sofia.id}'`)).toBe(3);

    // La tarea le calcula y le envía el correo (MAIL_MODE=memoria; en brevo se omitiría).
    const tarea = app.get(TareaRecomendacionesService);
    const r = await tarea.ejecutar({ forzar: true });
    await correo.esperarPendientes();
    expect(r.correos).toBeGreaterThanOrEqual(1);
    const suyo = correo
      .correosEnMemoria()
      .filter((c) => c.para === sofia.correo);
    expect(suyo).toHaveLength(1);
    expect(suyo[0].asunto).toBe('Tenemos vuelos recomendados para ti');
  }, 60_000);

  it('el módulo de la semilla se compone sin AppModule ni correo', async () => {
    const modulo = await Test.createTestingModule({
      imports: [SemillaDemoModule],
    }).compile();
    try {
      expect(modulo.get(SemillaDemoService)).toBeInstanceOf(SemillaDemoService);
      expect(() => modulo.get(CorreoService, { strict: false })).toThrow();
    } finally {
      await modulo.close();
    }
  });
});
