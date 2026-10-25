import {
  MENSAJE_DEPARTAMENTO_EXTRANJERO,
  MENSAJE_DEPARTAMENTO_FALTA,
  MENSAJE_DEPARTAMENTO_INVALIDO,
  MENSAJE_MUNICIPIO_EXTRANJERO,
  MENSAJE_MUNICIPIO_FALTA,
  MENSAJE_MUNICIPIO_INVALIDO,
  MENSAJE_PAIS_INVALIDO,
  esCodigoDepartamentoValido,
  esCodigoMunicipioValido,
  esCodigoPaisValido,
  validarReglasLugar,
} from './lugar-nacimiento';

describe('lugar-nacimiento: formato de los códigos', () => {
  it.each([
    ['CO', true],
    ['ES', true],
    ['co', false],
    ['COL', false],
    ['C', false],
    ['1O', false],
    ['', false],
    [undefined, false],
    [12, false],
  ])('país %p -> %p', (valor, esperado) => {
    expect(esCodigoPaisValido(valor)).toBe(esperado);
  });

  it.each([
    ['66', true],
    ['05', true],
    ['6', false],
    ['660', false],
    ['6A', false],
    [66, false],
  ])('departamento %p -> %p', (valor, esperado) => {
    expect(esCodigoDepartamentoValido(valor)).toBe(esperado);
  });

  it.each([
    ['66682', true],
    ['05001', true],
    ['6668', false],
    ['666822', false],
    ['66A82', false],
    [66682, false],
  ])('municipio %p -> %p', (valor, esperado) => {
    expect(esCodigoMunicipioValido(valor)).toBe(esperado);
  });
});

describe('lugar-nacimiento: reglas cruzadas', () => {
  it('Colombia con departamento y municipio es válida', () => {
    expect(
      validarReglasLugar({
        pais: 'CO',
        departamento: '66',
        municipio: '66682',
      }),
    ).toEqual([]);
  });

  it.each([[undefined], [null], ['']])(
    'un extranjero sin departamento ni municipio (%p) es válido',
    (vacio) => {
      expect(
        validarReglasLugar({
          pais: 'ES',
          departamento: vacio,
          municipio: vacio,
        }),
      ).toEqual([]);
    },
  );

  it.each([[undefined], [null], [''], ['co'], ['COL']])(
    'país %p da error de país',
    (pais) => {
      expect(validarReglasLugar({ pais })).toEqual([
        { campo: 'paisNacimiento', mensaje: MENSAJE_PAIS_INVALIDO },
      ]);
    },
  );

  it('Colombia sin departamento ni municipio pide los dos', () => {
    expect(validarReglasLugar({ pais: 'CO' })).toEqual([
      { campo: 'departamentoNacimiento', mensaje: MENSAJE_DEPARTAMENTO_FALTA },
      { campo: 'municipioNacimiento', mensaje: MENSAJE_MUNICIPIO_FALTA },
    ]);
  });

  it('Colombia con departamento y sin municipio pide el municipio', () => {
    expect(validarReglasLugar({ pais: 'CO', departamento: '66' })).toEqual([
      { campo: 'municipioNacimiento', mensaje: MENSAJE_MUNICIPIO_FALTA },
    ]);
  });

  it('Colombia con municipio y sin departamento pide el departamento', () => {
    expect(validarReglasLugar({ pais: 'CO', municipio: '66682' })).toEqual([
      { campo: 'departamentoNacimiento', mensaje: MENSAJE_DEPARTAMENTO_FALTA },
    ]);
  });

  it('un extranjero con departamento o con municipio recibe su mensaje', () => {
    expect(
      validarReglasLugar({
        pais: 'ES',
        departamento: '66',
        municipio: '66682',
      }),
    ).toEqual([
      {
        campo: 'departamentoNacimiento',
        mensaje: MENSAJE_DEPARTAMENTO_EXTRANJERO,
      },
      { campo: 'municipioNacimiento', mensaje: MENSAJE_MUNICIPIO_EXTRANJERO },
    ]);
    expect(validarReglasLugar({ pais: 'ES', departamento: '66' })).toEqual([
      {
        campo: 'departamentoNacimiento',
        mensaje: MENSAJE_DEPARTAMENTO_EXTRANJERO,
      },
    ]);
  });

  it('Colombia con códigos mal formados da error de lista', () => {
    expect(
      validarReglasLugar({ pais: 'CO', departamento: '6', municipio: '66' }),
    ).toEqual([
      {
        campo: 'departamentoNacimiento',
        mensaje: MENSAJE_DEPARTAMENTO_INVALIDO,
      },
      { campo: 'municipioNacimiento', mensaje: MENSAJE_MUNICIPIO_INVALIDO },
    ]);
  });

  it('con país inválido solo revisa el formato de departamento y municipio', () => {
    expect(
      validarReglasLugar({ pais: 'XYZ', departamento: '66', municipio: 'ab' }),
    ).toEqual([
      { campo: 'paisNacimiento', mensaje: MENSAJE_PAIS_INVALIDO },
      { campo: 'municipioNacimiento', mensaje: MENSAJE_MUNICIPIO_INVALIDO },
    ]);
  });

  it('los mensajes son los del plan', () => {
    expect(MENSAJE_PAIS_INVALIDO).toBe('Elige un país de la lista.');
    expect(MENSAJE_DEPARTAMENTO_FALTA).toBe('Elige el departamento.');
    expect(MENSAJE_DEPARTAMENTO_INVALIDO).toBe(
      'Elige un departamento de la lista.',
    );
    expect(MENSAJE_DEPARTAMENTO_EXTRANJERO).toBe(
      'Si naciste fuera de Colombia, no elijas departamento.',
    );
    expect(MENSAJE_MUNICIPIO_FALTA).toBe('Elige el municipio.');
    expect(MENSAJE_MUNICIPIO_INVALIDO).toBe(
      'Elige un municipio del departamento elegido.',
    );
    expect(MENSAJE_MUNICIPIO_EXTRANJERO).toBe(
      'Si naciste fuera de Colombia, no elijas municipio.',
    );
  });
});
