import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { BuscarVuelosDto } from './buscar-vuelos.dto';

const UUID = '11111111-1111-4111-8111-111111111111';

function validar(valores: Record<string, unknown>) {
  const dto = plainToInstance(BuscarVuelosDto, valores);
  const errores = validateSync(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return {
    dto,
    mensajes: Object.fromEntries(
      errores.map((e) => [e.property, Object.values(e.constraints ?? {})[0]]),
    ),
  };
}

describe('BuscarVuelosDto', () => {
  it('sin parámetros es válido', () => {
    expect(validar({}).mensajes).toEqual({});
  });

  it('acepta todos los criterios válidos y convierte el texto a número', () => {
    const { dto, mensajes } = validar({
      origen: UUID,
      destino: UUID,
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-31',
      horaDesde: '00:00',
      horaHasta: '23:59',
      precioMinimo: '1',
      precioMaximo: '99999999',
      clase: 'PRIMERA',
      tipo: 'INTERNACIONAL',
      duracionMaxima: '24',
      pasajeros: '5',
      codigo: '999999999',
      orden: 'PRECIO_DESC',
      pagina: '2',
      tamano: '50',
    });
    expect(mensajes).toEqual({});
    expect(dto.precioMinimo).toBe(1);
    expect(dto.precioMaximo).toBe(99999999);
    expect(dto.pasajeros).toBe(5);
    expect(dto.tamano).toBe(50);
  });

  it.each([
    ['pasajeros', '0', 'Los pasajeros deben ser un número entero de 1 a 5.'],
    ['pasajeros', '6', 'Los pasajeros deben ser un número entero de 1 a 5.'],
    ['pasajeros', '1.5', 'Los pasajeros deben ser un número entero de 1 a 5.'],
    [
      'tamano',
      '51',
      'El tamaño de página debe ser un número entero de 1 a 50.',
    ],
    ['tamano', '0', 'El tamaño de página debe ser un número entero de 1 a 50.'],
    [
      'duracionMaxima',
      '0',
      'La duración máxima debe ser un número entero de horas, de 1 a 24.',
    ],
    [
      'duracionMaxima',
      '25',
      'La duración máxima debe ser un número entero de horas, de 1 a 24.',
    ],
    [
      'precioMinimo',
      '0',
      'El precio mínimo debe ser un número entero de 1 a 99.999.999.',
    ],
    [
      'precioMinimo',
      '100000000',
      'El precio mínimo debe ser un número entero de 1 a 99.999.999.',
    ],
    [
      'precioMinimo',
      '1500.5',
      'El precio mínimo debe ser un número entero de 1 a 99.999.999.',
    ],
    [
      'precioMaximo',
      '0',
      'El precio máximo debe ser un número entero de 1 a 99.999.999.',
    ],
    [
      'precioMaximo',
      '100000000',
      'El precio máximo debe ser un número entero de 1 a 99.999.999.',
    ],
    [
      'precioMaximo',
      '1500.5',
      'El precio máximo debe ser un número entero de 1 a 99.999.999.',
    ],
    ['codigo', '0', 'El código del vuelo debe ser un número entero positivo.'],
    [
      'codigo',
      'abc',
      'El código del vuelo debe ser un número entero positivo.',
    ],
    ['pagina', '0', 'La página debe ser un número entero de 1 en adelante.'],
    ['origen', 'no-es-uuid', 'Elige una ciudad válida.'],
    ['destino', '123', 'Elige una ciudad válida.'],
    [
      'fechaDesde',
      '2026-02-30',
      'La fecha debe ser válida, con formato AAAA-MM-DD.',
    ],
    [
      'fechaHasta',
      '01/12/2026',
      'La fecha debe ser válida, con formato AAAA-MM-DD.',
    ],
    ['horaDesde', '24:00', 'La hora debe ser válida, con formato HH:mm.'],
    ['horaHasta', '9:5', 'La hora debe ser válida, con formato HH:mm.'],
    ['clase', 'BUSINESS', 'La clase debe ser ECONOMICA o PRIMERA.'],
    ['tipo', 'LOCAL', 'El tipo debe ser NACIONAL o INTERNACIONAL.'],
    ['orden', 'PRECIO', 'El orden debe ser SALIDA, PRECIO_ASC o PRECIO_DESC.'],
    [
      'tipoViaje',
      'SOLO_VUELTA',
      'El tipo de viaje debe ser SOLO_IDA o IDA_Y_VUELTA.',
    ],
    [
      'elegido',
      '0',
      'El código del vuelo elegido debe ser un número entero positivo.',
    ],
    [
      'elegido',
      'abc',
      'El código del vuelo elegido debe ser un número entero positivo.',
    ],
    [
      'elegido',
      '1000000000',
      'El código del vuelo elegido debe ser un número entero positivo.',
    ],
    [
      'fechaRegreso',
      '2026-02-30',
      'La fecha debe ser válida, con formato AAAA-MM-DD.',
    ],
    [
      'regresoDe',
      '0',
      'El código del vuelo de ida debe ser un número entero positivo.',
    ],
    [
      'regresoDe',
      'abc',
      'El código del vuelo de ida debe ser un número entero positivo.',
    ],
    [
      'regresoDe',
      '1000000000',
      'El código del vuelo de ida debe ser un número entero positivo.',
    ],
  ])('rechaza %s = %s con su mensaje en español', (campo, valor, mensaje) => {
    expect(validar({ [campo]: valor }).mensajes).toEqual({ [campo]: mensaje });
  });

  it('acepta tipoViaje, fechaRegreso y regresoDe válidos y convierte regresoDe a número', () => {
    const { dto, mensajes } = validar({
      tipoViaje: 'IDA_Y_VUELTA',
      fechaRegreso: '2026-12-05',
    });
    expect(mensajes).toEqual({});
    expect(dto.tipoViaje).toBe('IDA_Y_VUELTA');
    const regreso = validar({ regresoDe: '101' });
    expect(regreso.mensajes).toEqual({});
    expect(regreso.dto.regresoDe).toBe(101);
  });

  it('acepta tipoViaje SOLO_IDA y convierte elegido a número', () => {
    const solo = validar({ tipoViaje: 'SOLO_IDA' });
    expect(solo.mensajes).toEqual({});
    expect(solo.dto.tipoViaje).toBe('SOLO_IDA');
    const elegido = validar({ elegido: '101', pasajeros: '2' });
    expect(elegido.mensajes).toEqual({});
    expect(elegido.dto.elegido).toBe(101);
  });

  it('rechaza un parámetro repetido (arreglo)', () => {
    expect(validar({ pasajeros: ['1', '2'] }).mensajes).toHaveProperty(
      'pasajeros',
    );
  });

  it('rechaza un parámetro no declarado', () => {
    expect(validar({ extra: 'x' }).mensajes).toHaveProperty('extra');
  });
});
