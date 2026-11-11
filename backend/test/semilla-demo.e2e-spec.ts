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
import {
  CLIENTES_DEMO,
  VUELOS_DEMO,
  lotesDeReservas,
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

  it('B6.1: crea 25 vuelos con sillas y noticias VUELO y PROMOCION, y no envía ningún correo', async () => {
    await sembrar();
    expect(await contar('vuelo')).toBe(25);
    // Sillas: 150 por nacional y 250 por internacional.
    const sillas: { codigo_vuelo: number; n: string }[] = await ds.query(
      `SELECT codigo_vuelo, count(*) AS n FROM silla GROUP BY codigo_vuelo`,
    );
    expect(sillas).toHaveLength(25);
    const tipos: { codigo_vuelo: number; tipo: string }[] = await ds.query(
      `SELECT codigo_vuelo, tipo FROM vuelo`,
    );
    for (const s of sillas) {
      const tipo = tipos.find((t) => t.codigo_vuelo === s.codigo_vuelo)!.tipo;
      expect(Number(s.n)).toBe(tipo === 'NACIONAL' ? 150 : 250);
    }
    expect(await contar(`noticia WHERE tipo = 'VUELO'`)).toBe(25);
    expect(await contar(`noticia WHERE tipo = 'PROMOCION'`)).toBe(
      VUELOS_DEMO.reduce((s, v) => s + v.promociones.length, 0),
    );
    expect(await contar(`noticia WHERE tipo = 'CANCELACION'`)).toBe(0);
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
    expect(await contar(`vuelo WHERE estado = 'CANCELADO'`)).toBe(1);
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
      24,
    ];
    expect(pagina.total).toBe(visibles.length);
    expect(pagina.elementos.map((e) => e.codigo).sort((a, b) => a - b)).toEqual(
      visibles.map(de),
    );
    const por = (n: number) =>
      pagina.elementos.find((e) => e.codigo === de(n))!;

    // El agotado, el CANCELADO, el REALIZADO y el que sale en minutos no aparecen.
    for (const oculto of [2, 3, 4, 25]) {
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
    expect(await ficha(22)).toMatchObject({ agotado: false });
    expect((await ficha(11)).clases!.ECONOMICA.cupos).toBe(3);

    // El inicio: los 6 últimos, el 25 como agotado.
    const destacados = await http().get('/api/vuelos/destacados').expect(200);
    expect(
      (destacados.body as { codigo: number; agotado: boolean }[]).map((d) => [
        d.codigo,
        d.agotado,
      ]),
    ).toEqual([25, 24, 23, 22, 21, 20].map((n) => [de(n), n === 25]));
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

  it('B6.3: tres vuelos tienen imagen en el almacenamiento con clave vuelos/<uuid>.jpg y los demás la ilustración', async () => {
    await sembrar();
    const cod = await codigos();
    const filas: { codigo_vuelo: number; imagen: string | null }[] =
      await ds.query(`SELECT codigo_vuelo, imagen FROM vuelo ORDER BY 1`);
    const conImagen = filas.filter((f) => f.imagen !== null);
    expect(conImagen.map((f) => f.codigo_vuelo)).toEqual([
      cod[0],
      cod[7],
      cod[23],
    ]);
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
    expect(archivosDeVuelos()).toHaveLength(3);
    const otra = (await http().get(`/api/vuelos/${cod[1]}`).expect(200))
      .body as Ficha;
    expect(otra.imagenUrl).toBe(
      'http://localhost:3000/recursos/vuelo-por-defecto.svg',
    );
  });

  it('B6.4: clientes @example.test que inician sesión con DEMO_CONTRASENA y ventas PAGADAS con tarjeta y movimiento PAGO', async () => {
    await sembrar();
    const clientes: {
      usuario: string;
      correo: string;
      tipo: string;
      estado: string;
    }[] = await ds.query(
      `SELECT usuario, correo, tipo, estado FROM usuario WHERE tipo = 'CLIENTE' ORDER BY usuario`,
    );
    expect(clientes).toEqual(
      [...CLIENTES_DEMO]
        .map((c) => ({
          usuario: c.usuario,
          correo: c.correo,
          tipo: 'CLIENTE',
          estado: 'ACTIVO',
        }))
        .sort((a, b) => a.usuario.localeCompare(b.usuario)),
    );
    for (const c of CLIENTES_DEMO) {
      expect(c.correo.endsWith('@example.test')).toBe(true);
      const r = await http()
        .post('/api/auth/iniciar-sesion')
        .set('X-Turnstile-Token', 'valido')
        .send({ identificador: c.usuario, contrasena: CONTRASENA_DEMO })
        .expect(200);
      expect(JSON.stringify(r.body)).not.toContain('contrasena_hash');
    }
    // Una tarjeta de crédito con saldo 50.000.000 cada uno y suscripción apagada.
    const tarjetas: { tipo: string; saldo: string }[] = await ds.query(
      `SELECT tipo, saldo FROM tarjeta_simulada`,
    );
    expect(tarjetas).toHaveLength(2);
    for (const t of tarjetas) {
      expect(t).toEqual({ tipo: 'CREDITO', saldo: '50000000.00' });
    }
    expect(await contar(`cliente WHERE suscrito_noticias = true`)).toBe(0);

    // Ventas: PAGADAS, de andres.demo, con tiquetes y un PAGO por el total.
    const lotes = lotesDeReservas();
    expect(await contar('reserva')).toBe(lotes.length);
    expect(await contar(`reserva WHERE estado <> 'PAGADA'`)).toBe(0);
    expect(
      await contar(
        `reserva r JOIN usuario u ON u.id_usuario = r.id_cliente WHERE u.usuario <> 'andres.demo'`,
      ),
    ).toBe(0);
    expect(await contar('tiquete')).toBe(
      lotes.reduce((s, l) => s + l.cantidad, 0),
    );
    expect(await contar('viajero')).toBe(await contar('tiquete'));
    const sinPago: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM reserva r
       LEFT JOIN movimiento_financiero m ON m.id_reserva = r.id_reserva AND m.tipo = 'PAGO'
       WHERE m.id_movimiento IS NULL`,
    );
    expect(Number(sinPago[0].n)).toBe(0);
    const descuadre: { n: string }[] = await ds.query(
      `SELECT count(*) AS n FROM movimiento_financiero m
       WHERE m.monto <> (SELECT sum(t.precio_pagado) FROM tiquete t WHERE t.id_reserva = m.id_reserva)`,
    );
    expect(Number(descuadre[0].n)).toBe(0);
    expect(await contar(`movimiento_financiero WHERE tipo <> 'PAGO'`)).toBe(0);

    // El precio pagado es el costo de la clase (sin promoción en los vuelos vendidos).
    const precios: { clase: string; precio_pagado: string; vuelo: number }[] =
      await ds.query(
        `SELECT t.clase, t.precio_pagado, r.codigo_vuelo AS vuelo
         FROM tiquete t JOIN reserva r ON r.id_reserva = t.id_reserva
         GROUP BY t.clase, t.precio_pagado, r.codigo_vuelo`,
      );
    expect(precios.length).toBeGreaterThan(0);
    const cod = await codigos();
    for (const p of precios) {
      const demo = VUELOS_DEMO.find((v) => cod[v.numero - 1] === p.vuelo)!;
      expect(Number(p.precio_pagado)).toBe(
        p.clase === 'PRIMERA' ? demo.costoPrimera : demo.costoEconomica,
      );
    }
    // El vuelo agotado: 150 tiquetes en 30 reservas.
    const agotado: { reservas: string; tiquetes: string }[] = await ds.query(
      `SELECT count(DISTINCT r.id_reserva) AS reservas, count(t.id_tiquete) AS tiquetes
       FROM reserva r JOIN tiquete t ON t.id_reserva = r.id_reserva
       WHERE r.codigo_vuelo = $1`,
      [cod[24]],
    );
    expect(agotado[0]).toEqual({ reservas: '30', tiquetes: '150' });
    // Los códigos de reserva son consecutivos y válidos.
    const codigosReserva: { codigo_reserva: string }[] = await ds.query(
      `SELECT codigo_reserva FROM reserva ORDER BY codigo_reserva`,
    );
    for (const c of codigosReserva) {
      expect(c.codigo_reserva).toMatch(/^R\d{6,}$/);
    }
  });

  it('B6.5: repetir borra y recrea; el administrador @example.test sobrevive y las imágenes viejas desaparecen', async () => {
    await sembrar();
    const primeras = await claves();
    const maximoPrimera = Math.max(...(await codigos()));
    expect(primeras).toHaveLength(3);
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
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      correo: 'admin.demo@example.test',
      usuario: 'admin.demo',
      datosPersonales: true,
    });
    const camila: { id_usuario: string }[] = await ds.query(
      `SELECT id_usuario FROM usuario WHERE usuario = 'camila.demo'`,
    );
    await ds.query(
      `INSERT INTO busqueda (id_cliente, criterios) VALUES ($1, '{"tipo":"NACIONAL"}')`,
      [camila[0].id_usuario],
    );

    await sembrar();

    expect(await contar('vuelo')).toBe(25);
    expect(await contar(`vuelo WHERE codigo_vuelo = ${manual.codigo}`)).toBe(0);
    expect(await contar(`viajero WHERE documento NOT LIKE 'DEMO%'`)).toBe(0);
    expect(await contar('busqueda')).toBe(0);
    // Un solo juego de clientes de prueba, con las mismas cuentas.
    expect(
      await contar(
        `usuario WHERE tipo = 'CLIENTE' AND correo LIKE '%@example.test'`,
      ),
    ).toBe(2);
    expect(await contar('tarjeta_simulada')).toBe(2);
    // El administrador no se toca.
    const sobrevive: { id_usuario: string }[] = await ds.query(
      `SELECT id_usuario FROM usuario WHERE usuario = 'admin.demo'`,
    );
    expect(sobrevive[0].id_usuario).toBe(admin.id);
    // La numeración de vuelos continúa.
    expect(Math.min(...(await codigos()))).toBeGreaterThan(maximoPrimera);
    // Imágenes: las anteriores y la del vuelo borrado ya no están; hay 3 nuevas.
    const nuevas = await claves();
    expect(nuevas).toHaveLength(3);
    expect(nuevas.filter((c) => primeras.includes(c))).toEqual([]);
    for (const vieja of [...primeras, imagenManual]) {
      expect(existsSync(join(carpeta, vieja))).toBe(false);
    }
    expect(archivosDeVuelos()).toHaveLength(3);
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
