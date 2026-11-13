import { DataSource } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import type { UsuarioAutenticado } from '../auth/usuario-autenticado';
import { Clase } from '../common/enums/clase.enum';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import {
  BusquedaVuelosService,
  MENSAJE_RANGO_FECHAS_BUSQUEDA,
  MENSAJE_RANGO_HORAS_BUSQUEDA,
  ORDEN_SQL,
} from './busqueda-vuelos.service';
import { MENSAJE_FECHA_FUERA_DE_HORIZONTE } from './dominio/horizonte';
import { BuscarVuelosDto, OrdenBusqueda } from './dto/buscar-vuelos.dto';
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
