import { vi } from 'vitest';
import { descargarArchivo, nombrePasabordo } from './descargar-archivo';

describe('nombrePasabordo', () => {
  it('arma «pasabordo-R000123-14C.pdf»', () => {
    expect(nombrePasabordo('R000123', '14C')).toBe('pasabordo-R000123-14C.pdf');
  });

  it('sin silla no deja un guion suelto', () => {
    expect(nombrePasabordo('R000123', null)).toBe('pasabordo-R000123.pdf');
  });
});

describe('descargarArchivo', () => {
  afterEach(() => vi.restoreAllMocks());

  it('crea un enlace temporal con el nombre, lo pulsa y revoca la URL', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:prueba');
    URL.revokeObjectURL = vi.fn();
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    descargarArchivo(new Blob(['%PDF']), 'pasabordo-R000123-14C.pdf');

    expect(clic).toHaveBeenCalledTimes(1);
    const enlace = clic.mock.contexts[0] as HTMLAnchorElement;
    expect(enlace.download).toBe('pasabordo-R000123-14C.pdf');
    expect(enlace.href).toBe('blob:prueba');
    expect(document.body.contains(enlace)).toBe(false);
    await vi.waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:prueba'));
  });
});
