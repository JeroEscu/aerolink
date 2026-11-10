import { Clase } from '../../common/enums/clase.enum';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { BuscarVuelosDto, OrdenBusqueda } from '../dto/buscar-vuelos.dto';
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

  it('guarda todos los criterios con las claves de la API y siempre en el mismo orden', () => {
    const completo = dto({
      codigo: 1009,
      pasajeros: 3,
      duracionMaxima: 3,
      tipo: TipoVuelo.INTERNACIONAL,
      clase: Clase.PRIMERA,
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
