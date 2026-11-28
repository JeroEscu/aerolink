import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { CIUDADES_DEMO } from './datos-demo';
import { ErrorSemillaDemo, SemillaDemoService } from './semilla-demo.service';

const CONTRASENA_VALIDA = 'Demo#Clave2026';

/** Coordenadas distintas por ciudad; Colombia con `CO`, el resto con su país. */
const PAIS: Record<string, string> = {
  Madrid: 'ES',
  Londres: 'GB',
  'Nueva York': 'US',
  'Buenos Aires': 'AR',
  Miami: 'US',
};

function filasCiudad(omitir: string[] = []) {
  return CIUDADES_DEMO.filter((n) => !omitir.includes(n)).map((nombre, i) => ({
    id_ciudad: `id-${i}`,
    nombre,
    codigoPais: PAIS[nombre] ?? 'CO',
    latitud: 1 + i,
    longitud: 2 + i,
    zona_horaria: 'America/Bogota',
    // Leticia es la única que no está habilitada para internacionales.
    habilitadaInternacional: nombre !== 'Leticia',
  }));
}

function preparar(
  entorno: Record<string, string | undefined> = {},
  opciones: { omitirCiudades?: string[] } = {},
) {
  const config = {
    get: (nombre: string) =>
      ({ DEMO_CONTRASENA: CONTRASENA_VALIDA, ...entorno })[nombre],
  } as unknown as ConfigService;
  const query = jest
    .fn()
    .mockResolvedValue(filasCiudad(opciones.omitirCiudades));
  const transaction = jest.fn().mockResolvedValue(['vuelos/vieja.jpg']);
  const dataSource = { query, transaction } as unknown as DataSource;
  let n = 0;
  const guardarImagenVuelo = jest.fn(() =>
    Promise.resolve({ clave: `vuelos/nueva-${(n += 1)}.jpg` }),
  );
  const borrarImagenVuelo = jest
    .fn<Promise<void>, [string]>()
    .mockResolvedValue(undefined);
  const almacenamiento = {
    guardarImagenVuelo,
    borrarImagenVuelo,
  } as unknown as AlmacenamientoService;
  return {
    servicio: new SemillaDemoService(config, dataSource, almacenamiento),
    query,
    transaction,
    guardarImagenVuelo,
    borrarImagenVuelo,
  };
}

describe('SemillaDemoService', () => {
  describe('paso 1: comprobaciones del entorno', () => {
    it('se niega con NODE_ENV=production sin tocar nada', async () => {
      const t = preparar({ NODE_ENV: 'production' });
      await expect(t.servicio.ejecutar()).rejects.toThrow(ErrorSemillaDemo);
      await expect(t.servicio.ejecutar()).rejects.toThrow(
        'NODE_ENV=production',
      );
      expect(t.query).not.toHaveBeenCalled();
      expect(t.guardarImagenVuelo).not.toHaveBeenCalled();
      expect(t.transaction).not.toHaveBeenCalled();
    });

    it.each([
      ['ausente', undefined],
      ['vacía', '   '],
    ])('se niega si DEMO_CONTRASENA está %s', async (_n, valor) => {
      const t = preparar({ DEMO_CONTRASENA: valor });
      await expect(t.servicio.ejecutar()).rejects.toThrow(
        'Falta la variable de entorno DEMO_CONTRASENA',
      );
      expect(t.query).not.toHaveBeenCalled();
      expect(t.transaction).not.toHaveBeenCalled();
    });

    it.each([
      'corta1!',
      'sinmayuscula1!',
      'SINMINUSCULA1!',
      'SinNumero!!',
      'SinEspecial12',
    ])(
      'se niega si DEMO_CONTRASENA no cumple SEG-1 (%s) y no revela el valor',
      async (valor) => {
        const t = preparar({ DEMO_CONTRASENA: valor });
        const error = await t.servicio.ejecutar().catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ErrorSemillaDemo);
        expect((error as Error).message).toContain('no cumple el formato');
        expect((error as Error).message).not.toContain(valor);
        expect(t.query).not.toHaveBeenCalled();
        expect(t.transaction).not.toHaveBeenCalled();
      },
    );

    it('con una contraseña válida las comprobaciones pasan', () => {
      expect(preparar().servicio.comprobarEntorno()).toBe(CONTRASENA_VALIDA);
    });
  });

  it('si falta una ciudad, falla antes de escribir (ni imágenes ni base)', async () => {
    const t = preparar({}, { omitirCiudades: ['Leticia'] });
    await expect(t.servicio.ejecutar()).rejects.toThrow(
      'Faltan ciudades en la base: Leticia',
    );
    expect(t.guardarImagenVuelo).not.toHaveBeenCalled();
    expect(t.transaction).not.toHaveBeenCalled();
  });

  it('una imagen que falla borra las ya subidas y no toca la base', async () => {
    const t = preparar();
    t.guardarImagenVuelo
      .mockResolvedValueOnce({ clave: 'vuelos/a.jpg' })
      .mockRejectedValueOnce(new Error('sin red'));
    await expect(t.servicio.ejecutar()).rejects.toThrow(
      'No se pudo subir la imagen de muestra vuelo3.jpg',
    );
    expect(t.transaction).not.toHaveBeenCalled();
    expect(t.borrarImagenVuelo.mock.calls.map((c) => c[0])).toEqual([
      'vuelos/a.jpg',
    ]);
  });

  it('si la transacción falla, borra las imágenes nuevas y propaga el error', async () => {
    const t = preparar();
    t.transaction.mockRejectedValue(new Error('restricción'));
    await expect(t.servicio.ejecutar()).rejects.toThrow('restricción');
    expect(t.borrarImagenVuelo.mock.calls.map((c) => c[0]).sort()).toEqual([
      'vuelos/nueva-1.jpg',
      'vuelos/nueva-2.jpg',
    ]);
  });

  it('con éxito sube las 2 imágenes, corre una transacción y borra solo las anteriores', async () => {
    const t = preparar();
    const resumen = await t.servicio.ejecutar();
    expect(t.guardarImagenVuelo).toHaveBeenCalledTimes(2);
    expect(t.transaction).toHaveBeenCalledTimes(1);
    expect(t.borrarImagenVuelo.mock.calls.map((c) => c[0])).toEqual([
      'vuelos/vieja.jpg',
    ]);
    expect(resumen).toContain('31 vuelos');
    expect(resumen).toContain('camila.demo');
    expect(resumen).toContain('Z3: laura.demo');
    expect(resumen).not.toContain(CONTRASENA_VALIDA);
  });

  it('un fallo al borrar las imágenes anteriores solo se registra', async () => {
    const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const t = preparar();
    t.borrarImagenVuelo.mockRejectedValue(new Error('bucket'));
    await expect(t.servicio.ejecutar()).resolves.toContain('31 vuelos');
    expect(aviso).toHaveBeenCalledTimes(1);
    aviso.mockRestore();
  });

  describe('024: mensajes de demostración', () => {
    it('borra los mensajes de los clientes de prueba antes que a los clientes', async () => {
      const t = preparar();
      const sentencias: { texto: string; parametros: unknown[] }[] = [];
      const m = {
        query: jest.fn((sql: string, parametros: unknown[] = []) => {
          sentencias.push({
            texto: sql.replace(/\s+/g, ' ').trim(),
            parametros,
          });
          return Promise.resolve([]);
        }),
      };
      await (
        t.servicio as unknown as {
          borrarClientesDemo: (m: unknown) => Promise<void>;
        }
      ).borrarClientesDemo(m);
      const textos = sentencias.map((s) => s.texto);
      const iMensaje = textos.findIndex((x) =>
        x.startsWith('DELETE FROM mensaje'),
      );
      const iCliente = textos.findIndex((x) =>
        x.startsWith('DELETE FROM cliente'),
      );
      expect(iMensaje).toBe(0);
      expect(iMensaje).toBeLessThan(iCliente);
      expect(sentencias[iMensaje].parametros).toEqual(['@example.test']);
      expect(textos[iMensaje]).toContain("tipo = 'CLIENTE'");
    });

    it('admin.demo se crea solo si no existe y el existente se reutiliza', async () => {
      const t = preparar();
      const consultas: string[] = [];
      const crear = (existentes: { id_usuario: string; tipo: string }[]) => ({
        query: jest.fn((sql: string) => {
          consultas.push(sql.replace(/\s+/g, ' ').trim());
          return Promise.resolve(
            sql.includes('SELECT id_usuario, tipo')
              ? existentes
              : [{ id_usuario: 'nuevo' }],
          );
        }),
      });
      const administradorDemo = (m: unknown) =>
        (
          t.servicio as unknown as {
            administradorDemo: (m: unknown, h: string) => Promise<string>;
          }
        ).administradorDemo(m, 'hash');

      expect(
        await administradorDemo(
          crear([{ id_usuario: 'viejo', tipo: 'ADMINISTRADOR' }]),
        ),
      ).toBe('viejo');
      expect(consultas.some((c) => c.startsWith('INSERT INTO usuario'))).toBe(
        false,
      );

      expect(await administradorDemo(crear([]))).toBe('nuevo');
      const insercion = consultas.find((c) =>
        c.startsWith('INSERT INTO usuario'),
      )!;
      expect(insercion).toContain("'ADMINISTRADOR'");
      expect(insercion).toContain("'ACTIVO'");

      await expect(
        administradorDemo(crear([{ id_usuario: 'x', tipo: 'CLIENTE' }])),
      ).rejects.toBeInstanceOf(ErrorSemillaDemo);
    });
  });
});
