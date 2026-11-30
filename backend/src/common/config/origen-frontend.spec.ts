import { origenFrontend } from './origen-frontend';

describe('origenFrontend', () => {
  it.each([
    ['https://aerolink.pages.dev', 'https://aerolink.pages.dev'],
    ['https://aerolink.pages.dev/', 'https://aerolink.pages.dev'],
    ['https://aerolink.pages.dev///', 'https://aerolink.pages.dev'],
    ['  https://aerolink.pages.dev/  ', 'https://aerolink.pages.dev'],
    ['http://localhost:4200', 'http://localhost:4200'],
    ['', ''],
    [undefined, ''],
  ])('%j -> %j', (entrada, esperado) => {
    expect(origenFrontend(entrada)).toBe(esperado);
  });
});
