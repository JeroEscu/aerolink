import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { Clase } from '../common/enums/clase.enum';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import {
  BusquedaVuelosService,
  MENSAJE_DESTINO_IGUAL_ORIGEN,
  MENSAJE_DESTINO_OBLIGATORIO,
  MENSAJE_ELEGIDO_SOLO_PASAJEROS,
  MENSAJE_ORIGEN_OBLIGATORIO,
  MENSAJE_VIAJE_UN_DIA,
  MENSAJE_RANGO_FECHAS_BUSQUEDA,
  MENSAJE_RANGO_HORAS_BUSQUEDA,
  MENSAJE_REGRESO_ANTERIOR,
  MENSAJE_REGRESO_DE_COMBINADO,
  MENSAJE_REGRESO_DE_INEXISTENTE,
  MENSAJE_REGRESO_OBLIGATORIO,
  MENSAJE_REGRESO_SIN_TIPO_VIAJE,
  ORDEN_SQL,
} from './busqueda-vuelos.service';
import { MENSAJE_FECHA_FUERA_DE_HORIZONTE } from './dominio/horizonte';
import {
  BuscarVuelosDto,
  OrdenBusqueda,
  TipoViaje,
} from './dto/buscar-vuelos.dto';
import { RegistroBusquedasService } from './registro-busquedas.service';

const dto = (datos: Partial<BuscarVuelosDto>): BuscarVuelosDto =>
  Object.assign(new BuscarVuelosDto(), datos);

function preparar() {
  const query = jest
    .fn()
    .mockResolvedValueOnce([{ n: '0' }])
    .mockResolvedValueOnce([]);
  const registrar = jest.fn().mockResolvedValue(true);
  const servicio = new BusquedaVuelosService(
    { query } as unknown as DataSource,
    { urlImagenVuelo: () => 'url' } as unknown as AlmacenamientoService,
    { registrar } as unknown as RegistroBusquedasService,
  );
  return { servicio, query, registrar };
}

// Reloj fijo: las fechas de las pruebas quedan dentro del horizonte de búsqueda.
const AHORA_FIJO = new Date('2026-11-13T17:00:00Z');

const cliente = (parcial: Partial<UsuarioAutenticado> = {}) => ({
  id: 'c1',
  tipo: TipoUsuario.CLIENTE,
  estado: EstadoUsuario.ACTIVO,
  ...parcial,
});

describe('BusquedaVuelosService', () => {
  describe('horizonte de fechas', () => {
    const AHORA = new Date('2026-06-01T17:00:00Z');

    it.each([
      [{ fechaDesde: '2026-05-31' }, 'fechaDesde'],
      [{ fechaHasta: '2027-06-02' }, 'fechaHasta'],
    ])('%j responde 400 en %s', async (criterios, campo) => {
      const { servicio, query } = preparar();
      await expect(
        servicio.buscar(dto(criterios), undefined, AHORA),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        codigo: 'VALIDACION',
        errores: [{ campo, mensaje: MENSAJE_FECHA_FUERA_DE_HORIZONTE }],
      });
      expect(query).not.toHaveBeenCalled();
    });

    it('hoy y hoy + 365 se aceptan', async () => {
      const { servicio } = preparar();
      await expect(
        servicio.buscar(
          dto({ fechaDesde: '2026-06-01', fechaHasta: '2027-06-01' }),
          undefined,
          AHORA,
        ),
      ).resolves.toBeDefined();
    });
  });

  describe('validaciones cruzadas', () => {
    it('fecha hasta anterior a fecha desde responde 400 con el campo', async () => {
      const { servicio, query } = preparar();
      await expect(
        servicio.buscar(
          dto({ fechaDesde: '2026-12-10', fechaHasta: '2026-12-09' }),
          undefined,
          AHORA_FIJO,
        ),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        codigo: 'VALIDACION',
        errores: [
          { campo: 'fechaHasta', mensaje: MENSAJE_RANGO_FECHAS_BUSQUEDA },
        ],
      });
      expect(query).not.toHaveBeenCalled();
    });

    it('hora hasta anterior a hora desde responde 400 con el campo', async () => {
      const { servicio } = preparar();
      await expect(
        servicio.buscar(dto({ horaDesde: '10:00', horaHasta: '09:59' })),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        errores: [
          { campo: 'horaHasta', mensaje: MENSAJE_RANGO_HORAS_BUSQUEDA },
        ],
      });
    });

    it('los límites iguales son válidos', async () => {
      const { servicio } = preparar();
      await expect(
        servicio.buscar(
          dto({
            fechaDesde: '2026-12-10',
            fechaHasta: '2026-12-10',
            horaDesde: '10:00',
            horaHasta: '10:00',
          }),
          undefined,
          AHORA_FIJO,
        ),
      ).resolves.toMatchObject({ total: 0, pagina: 1, tamano: 10 });
    });
  });

  describe('ida y vuelta (U12)', () => {
    const idaYVuelta = {
      tipoViaje: TipoViaje.IDA_Y_VUELTA,
      origen: '11111111-1111-4111-8111-111111111111',
      destino: '22222222-2222-4222-8222-222222222222',
      fechaDesde: '2026-12-10',
      fechaHasta: '2026-12-10',
      fechaRegreso: '2026-12-15',
    };

    it('una búsqueda completa es válida; el regreso puede ser el mismo día', async () => {
      const { servicio } = preparar();
      await expect(
        servicio.buscar(dto(idaYVuelta), undefined, AHORA_FIJO),
      ).resolves.toBeDefined();
      const otra = preparar();
      await expect(
        otra.servicio.buscar(
          dto({ ...idaYVuelta, fechaRegreso: '2026-12-10' }),
          undefined,
          AHORA_FIJO,
        ),
      ).resolves.toBeDefined();
    });

    it.each([
      [
        'sin fechas de ida',
        { fechaDesde: undefined, fechaHasta: undefined },
        'fechaDesde',
        MENSAJE_VIAJE_UN_DIA,
      ],
      [
        'solo fechaDesde',
        { fechaHasta: undefined },
        'fechaDesde',
        MENSAJE_VIAJE_UN_DIA,
      ],
      [
        'fechas de ida distintas',
        { fechaHasta: '2026-12-11' },
        'fechaDesde',
        MENSAJE_VIAJE_UN_DIA,
      ],
      [
        'sin origen',
        { origen: undefined },
        'origen',
        MENSAJE_ORIGEN_OBLIGATORIO,
      ],
      [
        'sin destino',
        { destino: undefined },
        'destino',
        MENSAJE_DESTINO_OBLIGATORIO,
      ],
      [
        'origen igual al destino',
        { destino: '11111111-1111-4111-8111-111111111111' },
        'destino',
        MENSAJE_DESTINO_IGUAL_ORIGEN,
      ],
      [
        'sin fechaRegreso',
        { fechaRegreso: undefined },
        'fechaRegreso',
        MENSAJE_REGRESO_OBLIGATORIO,
      ],
      [
        'regreso anterior a la ida',
        { fechaRegreso: '2026-12-09' },
        'fechaRegreso',
        MENSAJE_REGRESO_ANTERIOR,
      ],
      [
        'regreso pasado el horizonte',
        { fechaRegreso: '2027-11-14' },
        'fechaRegreso',
        MENSAJE_FECHA_FUERA_DE_HORIZONTE,
      ],
    ])('%s responde 400 en %s', async (_n, cambio, campo, mensaje) => {
      const { servicio, query } = preparar();
      await expect(
        servicio.buscar(
          dto({ ...idaYVuelta, ...cambio }),
          undefined,
          AHORA_FIJO,
        ),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        codigo: 'VALIDACION',
        errores: [{ campo, mensaje }],
      });
      expect(query).not.toHaveBeenCalled();
    });

    describe('solo ida (U15)', () => {
      const soloIda = {
        tipoViaje: TipoViaje.SOLO_IDA,
        origen: idaYVuelta.origen,
        destino: idaYVuelta.destino,
        fechaDesde: '2026-12-10',
        fechaHasta: '2026-12-10',
      };

      it('una búsqueda completa es válida y no pide fechaRegreso', async () => {
        const { servicio } = preparar();
        await expect(
          servicio.buscar(dto(soloIda), undefined, AHORA_FIJO),
        ).resolves.toBeDefined();
      });

      it.each([
        [
          'sin día exacto',
          { fechaHasta: '2026-12-11' },
          'fechaDesde',
          MENSAJE_VIAJE_UN_DIA,
        ],
        [
          'sin fechas',
          { fechaDesde: undefined, fechaHasta: undefined },
          'fechaDesde',
          MENSAJE_VIAJE_UN_DIA,
        ],
        [
          'sin origen',
          { origen: undefined },
          'origen',
          MENSAJE_ORIGEN_OBLIGATORIO,
        ],
        [
          'sin destino',
          { destino: undefined },
          'destino',
          MENSAJE_DESTINO_OBLIGATORIO,
        ],
        [
          'origen igual al destino',
          { destino: idaYVuelta.origen },
          'destino',
          MENSAJE_DESTINO_IGUAL_ORIGEN,
        ],
        [
          'con fechaRegreso',
          { fechaRegreso: '2026-12-15' },
          'fechaRegreso',
          MENSAJE_REGRESO_SIN_TIPO_VIAJE,
        ],
      ])('%s responde 400 en %s', async (_n, cambio, campo, mensaje) => {
        const { servicio, query } = preparar();
        await expect(
          servicio.buscar(
            dto({ ...soloIda, ...cambio }),
            undefined,
            AHORA_FIJO,
          ),
        ).rejects.toMatchObject({
          estadoHttp: 400,
          codigo: 'VALIDACION',
          errores: [{ campo, mensaje }],
        });
        expect(query).not.toHaveBeenCalled();
      });

      it('sin origen, destino ni fechas da un error por campo', async () => {
        const { servicio } = preparar();
        await expect(
          servicio.buscar(
            dto({ tipoViaje: TipoViaje.SOLO_IDA }),
            undefined,
            AHORA_FIJO,
          ),
        ).rejects.toMatchObject({
          errores: [
            { campo: 'fechaDesde', mensaje: MENSAJE_VIAJE_UN_DIA },
            { campo: 'origen', mensaje: MENSAJE_ORIGEN_OBLIGATORIO },
            { campo: 'destino', mensaje: MENSAJE_DESTINO_OBLIGATORIO },
          ],
        });
      });
    });

    it('el último día del horizonte se acepta como regreso', async () => {
      const { servicio } = preparar();
      await expect(
        servicio.buscar(
          dto({ ...idaYVuelta, fechaRegreso: '2027-11-13' }),
          undefined,
          AHORA_FIJO,
        ),
      ).resolves.toBeDefined();
    });

    it('fechaRegreso sin tipoViaje responde 400', async () => {
      const { servicio } = preparar();
      await expect(
        servicio.buscar(
          dto({ fechaRegreso: '2026-12-15' }),
          undefined,
          AHORA_FIJO,
        ),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        errores: [
          { campo: 'fechaRegreso', mensaje: MENSAJE_REGRESO_SIN_TIPO_VIAJE },
        ],
      });
    });

    it('con fechaDesde fuera del horizonte no repite el error de fechaDesde', async () => {
      const { servicio } = preparar();
      await expect(
        servicio.buscar(
          dto({
            ...idaYVuelta,
            fechaDesde: '2026-11-01',
            fechaHasta: '2026-11-02',
          }),
          undefined,
          AHORA_FIJO,
        ),
      ).rejects.toMatchObject({
        errores: [
          { campo: 'fechaDesde', mensaje: MENSAJE_FECHA_FUERA_DE_HORIZONTE },
          { campo: 'fechaHasta', mensaje: MENSAJE_FECHA_FUERA_DE_HORIZONTE },
        ],
      });
    });

    it.each([
      ['origen', { origen: '11111111-1111-4111-8111-111111111111' }],
      ['destino', { destino: '22222222-2222-4222-8222-222222222222' }],
      ['tipoViaje', { ...idaYVuelta }],
    ])('regresoDe con %s responde 400 en regresoDe', async (_n, extra) => {
      const { servicio, query } = preparar();
      await expect(
        servicio.buscar(
          dto({ regresoDe: 101, ...extra }),
          undefined,
          AHORA_FIJO,
        ),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        errores: expect.arrayContaining([
          { campo: 'regresoDe', mensaje: MENSAJE_REGRESO_DE_COMBINADO },
        ]) as unknown,
      });
      expect(query).not.toHaveBeenCalled();
    });

    it('regresoDe inexistente responde 400 en regresoDe', async () => {
      const { servicio, query } = preparar();
      query.mockReset();
      query.mockResolvedValueOnce([]);
      await expect(
        servicio.buscar(dto({ regresoDe: 999 }), undefined, AHORA_FIJO),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        codigo: 'VALIDACION',
        errores: [
          { campo: 'regresoDe', mensaje: MENSAJE_REGRESO_DE_INEXISTENTE },
        ],
      });
      expect(query).toHaveBeenCalledTimes(1);
    });

    it('regresoDe invierte la ruta y exige salida posterior a la llegada, todo parametrizado', async () => {
      const llegada = new Date('2026-12-10T13:00:00Z');
      const { servicio, query } = preparar();
      query.mockReset();
      query
        .mockResolvedValueOnce([
          {
            id_ciudad_origen: 'ciudad-origen',
            id_ciudad_destino: 'ciudad-destino',
            llegada,
          },
        ])
        .mockResolvedValueOnce([{ n: '0' }])
        .mockResolvedValueOnce([]);
      await servicio.buscar(
        dto({
          regresoDe: 101,
          fechaDesde: '2026-12-10',
          fechaHasta: '2026-12-10',
        }),
        undefined,
        AHORA_FIJO,
      );
      const [sqlIda, parametrosIda] = query.mock.calls[0] as [
        string,
        unknown[],
      ];
      expect(sqlIda).toContain('WHERE codigo_vuelo = $1');
      expect(parametrosIda).toEqual([101]);
      const [sql, parametros] = query.mock.calls[1] as [string, unknown[]];
      expect(sql).toMatch(/v\.id_ciudad_origen = \$1\b/);
      expect(sql).toMatch(/v\.id_ciudad_destino = \$2\b/);
      expect(sql).toMatch(/v\.salida > \$3::timestamptz/);
      expect(sql).not.toContain('ciudad-destino');
      expect(parametros.slice(0, 3)).toEqual([
        'ciudad-destino',
        'ciudad-origen',
        llegada,
      ]);
    });

    it('regresoDe agrega el tope de hoy + 365 como parámetro, también sin fechas', async () => {
      const llegada = new Date('2026-12-10T13:00:00Z');
      const { servicio, query } = preparar();
      query.mockReset();
      query
        .mockResolvedValueOnce([
          {
            id_ciudad_origen: 'ciudad-origen',
            id_ciudad_destino: 'ciudad-destino',
            llegada,
          },
        ])
        .mockResolvedValueOnce([{ n: '0' }])
        .mockResolvedValueOnce([]);
      await servicio.buscar(dto({ regresoDe: 101 }), undefined, AHORA_FIJO);
      const [sql, parametros] = query.mock.calls[1] as [string, unknown[]];
      expect(sql).toMatch(
        /\(v\.salida AT TIME ZONE o\.zona_horaria\)::date <= \$4::date/,
      );
      expect(sql).not.toContain('2027-11-13');
      expect(parametros[3]).toBe('2027-11-13');
    });

    it('tipoViaje no agrega condiciones: solo valida y se guarda', async () => {
      const { servicio, query } = preparar();
      await servicio.buscar(dto(idaYVuelta), undefined, AHORA_FIJO);
      const [sql, parametros] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).not.toContain('2026-12-15');
      expect(parametros).not.toContain('2026-12-15');
    });
  });

  describe('vuelo elegido del flujo 2 (U15)', () => {
    it('solo se combina con pasajeros, página, tamaño y orden', async () => {
      const { servicio, query } = preparar();
      await expect(
        servicio.buscar(
          dto({
            elegido: 101,
            pasajeros: 2,
            pagina: 1,
            tamano: 1,
            orden: OrdenBusqueda.SALIDA,
          }),
          undefined,
          AHORA_FIJO,
        ),
      ).resolves.toBeDefined();
      expect(query).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['origen', { origen: '11111111-1111-4111-8111-111111111111' }],
      ['destino', { destino: '22222222-2222-4222-8222-222222222222' }],
      ['fechaDesde', { fechaDesde: '2026-12-10' }],
      ['fechaHasta', { fechaHasta: '2026-12-10' }],
      ['horaDesde', { horaDesde: '06:00' }],
      ['horaHasta', { horaHasta: '12:00' }],
      ['precioMinimo', { precioMinimo: 100000 }],
      ['precioMaximo', { precioMaximo: 500000 }],
      ['clase', { clase: Clase.PRIMERA }],
      ['tipo', { tipo: TipoVuelo.NACIONAL }],
      ['duracionMaxima', { duracionMaxima: 3 }],
      ['codigo', { codigo: 101 }],
      ['tipoViaje', { tipoViaje: TipoViaje.SOLO_IDA }],
      ['fechaRegreso', { fechaRegreso: '2026-12-15' }],
      ['regresoDe', { regresoDe: 101 }],
    ])('con %s responde 400 en elegido', async (_n, extra) => {
      const { servicio, query } = preparar();
      await expect(
        servicio.buscar(dto({ elegido: 101, ...extra }), undefined, AHORA_FIJO),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        codigo: 'VALIDACION',
        errores: expect.arrayContaining([
          { campo: 'elegido', mensaje: MENSAJE_ELEGIDO_SOLO_PASAJEROS },
        ]) as unknown,
      });
      expect(query).not.toHaveBeenCalled();
    });

    it('filtra por código con parámetro, sin concatenar, y mantiene U2 y U11', async () => {
      const { servicio, query } = preparar();
      await servicio.buscar(
        dto({ elegido: 4242, pasajeros: 3 }),
        undefined,
        AHORA_FIJO,
      );
      const [sql, parametros] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toMatch(/v\.codigo_vuelo = \$1\b/);
      expect(sql).not.toContain('4242');
      expect(sql).toContain('cupos_economica >=');
      expect(parametros).toEqual([4242, 3]);
    });
  });

  describe('consulta', () => {
    it('ningún dato del usuario entra en el SQL: todo va como parámetro', async () => {
      const { servicio, query } = preparar();
      await servicio.buscar(
        dto({
          origen: '11111111-1111-4111-8111-111111111111',
          destino: '22222222-2222-4222-8222-222222222222',
          fechaDesde: '2026-12-01',
          fechaHasta: '2026-12-31',
          horaDesde: '06:00',
          horaHasta: '12:00',
          precioMaximo: 987654,
          clase: Clase.PRIMERA,
          duracionMaxima: 7,
          pasajeros: 3,
          codigo: 424242,
          pagina: 4,
          tamano: 20,
        }),
        undefined,
        AHORA_FIJO,
      );
      for (const [sql, parametros] of query.mock.calls as [
        string,
        unknown[],
      ][]) {
        for (const valor of [
          '11111111-1111',
          '2026-12-01',
          '06:00',
          '987654',
          '424242',
        ]) {
          expect(sql).not.toContain(valor);
        }
        expect(parametros).toEqual(
          expect.arrayContaining([
            '11111111-1111-4111-8111-111111111111',
            '2026-12-01',
            '06:00',
            987654,
            424242,
            420,
            3,
          ]),
        );
      }
      // La página usa límite y desplazamiento como parámetros.
      const [, parametrosPagina] = query.mock.calls[1] as [string, unknown[]];
      expect(parametrosPagina.slice(-2)).toEqual([20, 60]);
    });

    it('siempre exige cupos: 1 pasajero por defecto, en al menos una clase sin clase', async () => {
      const { servicio, query } = preparar();
      await servicio.buscar(dto({}));
      const [sql, parametros] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toMatch(
        /cupos_economica >= \$\d+::int OR cupos_primera >= \$\d+::int/,
      );
      expect(parametros).toEqual([1]);
    });

    it('con clase exige cupos de esa clase y compara su precio final', async () => {
      const { servicio, query } = preparar();
      await servicio.buscar(
        dto({ clase: Clase.PRIMERA, precioMaximo: 500000, pasajeros: 2 }),
      );
      const [sql] = query.mock.calls[0] as [string];
      expect(sql).toContain('cupos_primera >= $1::int');
      expect(sql).not.toMatch(/cupos_economica >= \$/);
      expect(sql).toContain('precio_primera <= $2::numeric');
    });

    it('el precio mínimo compara el precio final de la clase pedida o de económica', async () => {
      const { servicio, query } = preparar();
      await servicio.buscar(
        dto({
          clase: Clase.PRIMERA,
          precioMinimo: 300000,
          precioMaximo: 500000,
        }),
      );
      const [sql, parametros] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain('precio_primera >= $2::numeric');
      expect(sql).toContain('precio_primera <= $3::numeric');
      expect(parametros.slice(0, 3)).toEqual([1, 300000, 500000]);
      const otro = preparar();
      await otro.servicio.buscar(dto({ precioMinimo: 90000 }));
      expect((otro.query.mock.calls[0] as [string])[0]).toContain(
        'precio_economica >= $2::numeric',
      );
    });

    it('con el mínimo mayor que el máximo responde 400 en precioMinimo; iguales, no', async () => {
      const { servicio } = preparar();
      await expect(
        servicio.buscar(dto({ precioMinimo: 200001, precioMaximo: 200000 })),
      ).rejects.toMatchObject({
        estadoHttp: 400,
        errores: [
          {
            campo: 'precioMinimo',
            mensaje: 'El precio mínimo no puede ser mayor que el máximo.',
          },
        ],
      });
      await expect(
        servicio.buscar(dto({ precioMinimo: 200000, precioMaximo: 200000 })),
      ).resolves.toBeDefined();
    });

    it('sin clase compara el precio final de económica', async () => {
      const { servicio, query } = preparar();
      await servicio.buscar(dto({ precioMaximo: 180000 }));
      const [sql] = query.mock.calls[0] as [string];
      expect(sql).toContain('precio_economica <= $2::numeric');
    });

    it('usa la visibilidad pública y los cupos de la regla única', async () => {
      const { servicio, query } = preparar();
      await servicio.buscar(dto({}));
      const [sql] = query.mock.calls[0] as [string];
      expect(sql).toContain("v.estado = 'PROGRAMADO' AND v.salida > now()");
      expect(sql).toContain("WHEN 'NACIONAL' THEN 1 ELSE 3 END");
      expect(sql).toContain("tc.clase = 'ECONOMICA'");
      expect(sql).toContain("tc.clase = 'PRIMERA'");
    });
  });

  describe('orden', () => {
    it('la tabla fija termina siempre con salida y código ascendentes', () => {
      const tabla = ORDEN_SQL('precio_primera');
      expect(tabla[OrdenBusqueda.SALIDA]).toBe('salida ASC, codigo_vuelo ASC');
      expect(tabla[OrdenBusqueda.PRECIO_ASC]).toBe(
        'precio_primera ASC, salida ASC, codigo_vuelo ASC',
      );
      expect(tabla[OrdenBusqueda.PRECIO_DESC]).toBe(
        'precio_primera DESC, salida ASC, codigo_vuelo ASC',
      );
    });

    it.each([
      [undefined, undefined, 'ORDER BY salida ASC, codigo_vuelo ASC'],
      [
        OrdenBusqueda.PRECIO_ASC,
        undefined,
        'ORDER BY precio_economica ASC, salida ASC, codigo_vuelo ASC',
      ],
      [
        OrdenBusqueda.PRECIO_DESC,
        Clase.PRIMERA,
        'ORDER BY precio_primera DESC, salida ASC, codigo_vuelo ASC',
      ],
    ])('orden %s con clase %s', async (orden, clase, esperado) => {
      const { servicio, query } = preparar();
      await servicio.buscar(dto({ orden, clase }));
      const [sql] = query.mock.calls[1] as [string];
      expect(sql).toContain(esperado);
    });
  });

  describe('guardar la búsqueda', () => {
    it('llama al registro con un cliente ACTIVO', async () => {
      const { servicio, registrar } = preparar();
      const consulta = dto({ origen: 'o' });
      await servicio.buscar(consulta, cliente());
      expect(registrar).toHaveBeenCalledWith('c1', consulta);
    });

    it.each([
      ['visitante', undefined],
      ['administrador', cliente({ tipo: TipoUsuario.ADMINISTRADOR })],
      ['root', cliente({ tipo: TipoUsuario.ROOT })],
      ['cliente no activo', cliente({ estado: EstadoUsuario.BLOQUEADO })],
    ])('no llama al registro con %s', async (_n, usuario) => {
      const { servicio, registrar } = preparar();
      await servicio.buscar(dto({ origen: 'o' }), usuario);
      expect(registrar).not.toHaveBeenCalled();
    });
  });

  it('arma el DTO de salida sin agotados, version ni clave de imagen', async () => {
    const { servicio, query } = preparar();
    query.mockReset();
    query.mockResolvedValueOnce([{ n: '1' }]).mockResolvedValueOnce([
      {
        codigo_vuelo: 1005,
        tipo: 'NACIONAL',
        salida: new Date('2026-12-01T19:20:00Z'),
        llegada: new Date('2026-12-01T20:10:00Z'),
        duracion_minutos: 50,
        costo_economica: '185000.00',
        costo_primera: '410000.00',
        imagen: 'vuelos/x.jpg',
        origen: 'Bogotá',
        zona_origen: 'America/Bogota',
        destino: 'Medellín',
        zona_destino: 'America/Bogota',
        promocion: 15,
        precio_economica: '157250',
        precio_primera: '348500',
        cupos_economica: 61,
        cupos_primera: 0,
      },
    ]);
    const r = await servicio.buscar(dto({}));
    expect(r).toEqual({
      elementos: [
        {
          codigo: 1005,
          tipo: 'NACIONAL',
          origen: 'Bogotá',
          destino: 'Medellín',
          salida: {
            instante: '2026-12-01T19:20:00.000Z',
            fecha: '01/12/2026',
            hora: '14:20',
            ciudad: 'Bogotá',
            zona: 'UTC-5',
          },
          llegada: {
            instante: '2026-12-01T20:10:00.000Z',
            fecha: '01/12/2026',
            hora: '15:10',
            ciudad: 'Medellín',
            zona: 'UTC-5',
          },
          duracionMinutos: 50,
          imagenUrl: 'url',
          promocion: 15,
          clases: {
            ECONOMICA: { costo: 185000, precio: 157250, cupos: 61 },
            PRIMERA: { costo: 410000, precio: 348500, cupos: 0 },
          },
        },
      ],
      total: 1,
      pagina: 1,
      tamano: 10,
    });
  });
});
