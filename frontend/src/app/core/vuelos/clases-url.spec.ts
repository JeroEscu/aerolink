import { convertToParamMap } from '@angular/router';
import { clasesDeUrl, parametrosDeClases } from './clases-url';

describe('clases-url (resumen del viaje)', () => {
  it('lee claseIda y claseVuelta', () => {
    const p = convertToParamMap({ claseIda: 'PRIMERA', claseVuelta: 'ECONOMICA' });
    expect(clasesDeUrl(p)).toEqual({ claseIda: 'PRIMERA', claseVuelta: 'ECONOMICA' });
  });

  it('descarta lo que no es una clase y devuelve null si falta', () => {
    expect(clasesDeUrl(convertToParamMap({ claseIda: 'VIP' }))).toEqual({
      claseIda: null,
      claseVuelta: null,
    });
    expect(clasesDeUrl(convertToParamMap({}))).toEqual({ claseIda: null, claseVuelta: null });
  });

  it('parametrosDeClases solo incluye las presentes', () => {
    expect(parametrosDeClases({ claseIda: 'PRIMERA', claseVuelta: null })).toEqual({
      claseIda: 'PRIMERA',
    });
    expect(parametrosDeClases({ claseIda: null, claseVuelta: null })).toEqual({});
  });
});
