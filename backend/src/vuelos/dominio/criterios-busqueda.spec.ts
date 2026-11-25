import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import {
  BuscarVuelosDto,
  OrdenBusqueda,
  TipoViaje,
} from '../dto/buscar-vuelos.dto';
import { criteriosParaGuardar } from './criterios-busqueda';

const dto = (datos: Partial<BuscarVuelosDto>): BuscarVuelosDto =>
  Object.assign(new BuscarVuelosDto(), datos);

describe('criteriosParaGuardar', () => {
  it('sin criterios devuelve null', () => {
    expect(criteriosParaGuardar(dto({}))).toBeNull();
  });

  it('pasajeros = 1 no cuenta como criterio', () => {
    expect(criteriosParaGuardar(dto({ pasajeros: 1 }))).toBeNull();
  });

  it('orden, página y tamaño nunca cuentan ni se guardan', () => {
    expect(
      criteriosParaGuardar(
        dto({ orden: OrdenBusqueda.PRECIO_ASC, pagina: 2, tamano: 20 }),
      ),
    ).toBeNull();
    expect(
      criteriosParaGuardar(
        dto({ origen: 'abc', orden: OrdenBusqueda.PRECIO_DESC, pagina: 3 }),
      ),
    ).toEqual({ origen: 'abc' });
  });

  it('pasajeros distinto de 1 sí se guarda', () => {
    expect(criteriosParaGuardar(dto({ pasajeros: 2 }))).toEqual({
      pasajeros: 2,
    });
  });

  describe('ida y vuelta (U12)', () => {
    const formulario = {
      origen: 'o',
      destino: 'd',
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-01',
      pasajeros: 2,
      tipoViaje: TipoViaje.IDA_Y_VUELTA,
      fechaRegreso: '2026-12-05',
    };

    it('guarda solo los campos del formulario y en ese orden', () => {
      const criterios = criteriosParaGuardar(dto(formulario));
      expect(Object.keys(criterios!)).toEqual([
        'origen',
        'destino',
        'fechaDesde',
        'fechaHasta',
        'pasajeros',
        'tipoViaje',
        'fechaRegreso',
      ]);
      expect(criterios).toEqual(formulario);
    });

    it('con pasajeros = 1 no guarda pasajeros', () => {
      expect(
        criteriosParaGuardar(dto({ ...formulario, pasajeros: 1 })),
      ).toEqual({
        origen: 'o',
        destino: 'd',
        fechaDesde: '2026-12-01',
        fechaHasta: '2026-12-01',
        tipoViaje: 'IDA_Y_VUELTA',
        fechaRegreso: '2026-12-05',
      });
    });

    it('filtros, código, orden y página dan los mismos criterios', () => {
      const base = criteriosParaGuardar(dto(formulario));
      const conExtras = criteriosParaGuardar(
        dto({
          ...formulario,
          horaDesde: '06:00',
          horaHasta: '12:00',
          precioMaximo: 500000,
          clase: Clase.PRIMERA,
          tipo: TipoVuelo.NACIONAL,
          duracionMaxima: 3,
          codigo: 101,
          orden: OrdenBusqueda.PRECIO_ASC,
          pagina: 2,
          tamano: 1,
        }),
      );
      expect(conExtras).toEqual(base);
    });

    it('con regresoDe devuelve null', () => {
      expect(criteriosParaGuardar(dto({ regresoDe: 101 }))).toBeNull();
      expect(
        criteriosParaGuardar(
          dto({ regresoDe: 101, fechaDesde: '2026-12-05', pasajeros: 2 }),
        ),
      ).toBeNull();
    });

    it('sin tipoViaje no cambia: conserva filtros y código', () => {
      expect(
        criteriosParaGuardar(
          dto({
            origen: 'o',
            horaDesde: '06:00',
            codigo: 7,
            clase: Clase.PRIMERA,
          }),
        ),
      ).toEqual({
        origen: 'o',
        horaDesde: '06:00',
        clase: 'PRIMERA',
        codigo: 7,
      });
    });
  });

  describe('solo ida del flujo 1 (U15)', () => {
    const formulario = {
      origen: 'o',
      destino: 'd',
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-01',
      pasajeros: 2,
      tipoViaje: TipoViaje.SOLO_IDA,
    };

    it('guarda solo los campos del formulario y el tipo, en ese orden', () => {
      const criterios = criteriosParaGuardar(dto(formulario));
      expect(Object.keys(criterios!)).toEqual([
        'origen',
        'destino',
        'fechaDesde',
        'fechaHasta',
        'pasajeros',
        'tipoViaje',
      ]);
      expect(criterios).toEqual(formulario);
    });

    it('filtros, código, orden y página dan los mismos criterios', () => {
      const base = criteriosParaGuardar(dto(formulario));
      const conExtras = criteriosParaGuardar(
        dto({
          ...formulario,
          horaDesde: '06:00',
          horaHasta: '12:00',
          precioMaximo: 500000,
          clase: Clase.PRIMERA,
          tipo: TipoVuelo.NACIONAL,
          duracionMaxima: 3,
          codigo: 101,
          orden: OrdenBusqueda.PRECIO_DESC,
          pagina: 2,
          tamano: 1,
        }),
      );
      expect(conExtras).toEqual(base);
    });
  });

  describe('comprobación del vuelo elegido (U15)', () => {
    it('elegido devuelve null, también con pasajeros', () => {
      expect(criteriosParaGuardar(dto({ elegido: 101 }))).toBeNull();
      expect(
        criteriosParaGuardar(dto({ elegido: 101, pasajeros: 2, pagina: 1 })),
      ).toBeNull();
    });
  });

  it('guarda todos los criterios con las claves de la API y siempre en el mismo orden', () => {
    const completo = dto({
      codigo: 1009,
      pasajeros: 3,
      duracionMaxima: 3,
      tipo: TipoVuelo.INTERNACIONAL,
      clase: Clase.PRIMERA,
      precioMinimo: 100000,
      precioMaximo: 500000,
      horaHasta: '12:00',
      horaDesde: '06:00',
      fechaHasta: '2026-12-02',
      fechaDesde: '2026-12-01',
      destino: 'd',
      origen: 'o',
    });
    const criterios = criteriosParaGuardar(completo);
    expect(Object.keys(criterios!)).toEqual([
      'origen',
      'destino',
      'fechaDesde',
      'fechaHasta',
      'horaDesde',
      'horaHasta',
      'precioMinimo',
      'precioMaximo',
      'clase',
      'tipo',
      'duracionMaxima',
      'pasajeros',
      'codigo',
    ]);
    expect(criterios).toMatchObject({
      origen: 'o',
      clase: 'PRIMERA',
      codigo: 1009,
    });
  });
});
