import { ViajeroEntrada } from '../../core/modelos/reserva';
import { reserva } from '../../core/reservas/reservas-prueba';
import { cambioDePrecio, lineasDeReservas, mensajeDocumentoRepetido } from './lineas-pago';

const viajero = (tipo: ViajeroEntrada['tipoDocumento'], documento: string): ViajeroEntrada => ({
  tipoDocumento: tipo,
  documento,
  nombres: 'Julián David',
  apellidos: 'Restrepo Gil',
  fechaNacimiento: '1990-05-04',
  genero: 'MASCULINO',
  telefono: '3001234567',
  correo: 'j@example.test',
  nombreContacto: 'Marta Gil',
  telefonoContacto: '3109876543',
});

describe('cambioDePrecio', () => {
  const antes = [
    { codigo: 1056, precioTiquete: '165000' },
    { codigo: 1055, precioTiquete: '153000' },
  ];

  it('señala solo los vuelos cuyo precio cambió y la diferencia de los totales', () => {
    const c = cambioDePrecio(
      antes,
      '636000',
      [
        { codigo: 1056, precioTiquete: '165000' },
        { codigo: 1055, precioTiquete: '170000' },
      ],
      '670000',
    );
    expect(c).toEqual({
      totalAntes: '636000',
      totalAhora: '670000',
      diferencia: '34000',
      vuelos: [{ codigo: 1055, antes: '153000', ahora: '170000' }],
    });
  });

  it('una baja de precio da diferencia negativa', () => {
    const c = cambioDePrecio(
      antes,
      '636000',
      [{ codigo: 1055, precioTiquete: '100000' }],
      '600000',
    );
    expect(c?.diferencia).toBe('-36000');
  });

  it('sin cambios devuelve null', () => {
    expect(cambioDePrecio(antes, '636000', antes, '636000')).toBeNull();
  });
});

describe('mensajeDocumentoRepetido (J4, HU17-V13)', () => {
  const porItem = [
    [viajero('CEDULA_CIUDADANIA', '1088254763')],
    [viajero('PASAPORTE', 'PE084512')],
  ];

  it('carrito: arma el mensaje con el tipo corto, el número, el nombre y el vuelo del ítem', () => {
    expect(mensajeDocumentoRepetido('items.1.viajeros.0.documento', porItem, [1056, 1055])).toBe(
      'El documento Pasaporte PE084512 (Julián David Restrepo Gil) ya tiene un tiquete en el vuelo 1055.',
    );
    expect(
      mensajeDocumentoRepetido('items.0.viajeros.0.documento', porItem, [1056, 1055]),
    ).toContain('C.C. 1088254763');
  });

  it('directo: el campo no trae ítem', () => {
    expect(mensajeDocumentoRepetido('viajeros.0.documento', [porItem[0]], [1001])).toBe(
      'El documento C.C. 1088254763 (Julián David Restrepo Gil) ya tiene un tiquete en el vuelo 1001.',
    );
  });

  it.each([
    ['viajeros', [1001]],
    ['items.0.viajeros.0.nombres', [1001]],
    ['viajeros.5.documento', [1001]],
    ['viajeros.0.documento', [null]],
  ])('%s no se puede armar: devuelve null', (campo, vuelos) => {
    expect(mensajeDocumentoRepetido(campo, [porItem[0]], vuelos as (number | null)[])).toBeNull();
  });
});

describe('lineasDeReservas', () => {
  it('usa el precio congelado y el total de cada reserva', () => {
    const [l] = lineasDeReservas([reserva()]);
    expect(l).toMatchObject({
      codigo: 1055,
      precio: '153000',
      subtotal: '306000',
      pasajeros: 2,
      fechaHora: '26/11/2026 · 06:40',
    });
  });
});
