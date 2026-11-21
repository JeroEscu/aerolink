import { destinoVueltaPago } from './volver-pago';

describe('destinoVueltaPago (C5.5: sin redirecciones abiertas)', () => {
  it.each([
    ['/pago', '/pago'],
    ['/pago?origen=carrito', '/pago?origen=carrito'],
    ['/pago?reservas=a,b', '/pago?reservas=a,b'],
    [
      '/pago?ida=1056&claseIda=ECONOMICA&pasajeros=2',
      '/pago?ida=1056&claseIda=ECONOMICA&pasajeros=2',
    ],
    ['/pago/confirmada?ids=a', '/pago/confirmada?ids=a'],
  ])('acepta la ruta de pago %s', (valor, esperado) => {
    expect(destinoVueltaPago(valor)).toBe(esperado);
  });

  it.each([
    [null],
    [undefined],
    [''],
    ['/billetera'],
    ['/pagos'],
    ['/pagox?a=1'],
    ['pago'],
    ['//pago'],
    ['//evil.com/pago'],
    ['https://evil.com/pago'],
    ['http://localhost:4200/pago'],
    ['javascript:alert(1)'],
    ['/\\evil.com'],
    ['/pago//evil.com'],
    ['/pago\\evil.com'],
    ['/pago/../billetera'],
    ['/pago?x=1\n'],
    ['/mis-viajes?volver=/pago'],
  ])('rechaza %s', (valor) => {
    expect(destinoVueltaPago(valor)).toBeNull();
  });

  it('rechaza un valor demasiado largo', () => {
    expect(destinoVueltaPago('/pago?x=' + 'a'.repeat(2100))).toBeNull();
  });
});
