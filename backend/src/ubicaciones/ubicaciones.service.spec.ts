import { DataSource, Repository } from 'typeorm';
import { ErrorApi } from '../common/errores/error-api';
import {
  MENSAJE_DEPARTAMENTO_INVALIDO,
  MENSAJE_MUNICIPIO_INVALIDO,
  MENSAJE_PAIS_INVALIDO,
} from '../common/validaciones/lugar-nacimiento';
import { Departamento } from './entities/departamento.entity';
import { Municipio } from './entities/municipio.entity';
import { Pais } from './entities/pais.entity';
import { UbicacionesService } from './ubicaciones.service';

interface Existen {
  pais: boolean;
  departamento: boolean;
  municipio: boolean;
}

function preparar(
  existen: Existen = { pais: true, departamento: true, municipio: true },
) {
  const paises = { find: jest.fn() };
  const departamentos = { find: jest.fn(), existsBy: jest.fn() };
  const municipios = { findBy: jest.fn() };
  const dataSource = { query: jest.fn().mockResolvedValue([existen]) };
  const servicio = new UbicacionesService(
    paises as unknown as Repository<Pais>,
    departamentos as unknown as Repository<Departamento>,
    municipios as unknown as Repository<Municipio>,
    dataSource as unknown as DataSource,
  );
  return { servicio, paises, departamentos, municipios, dataSource };
}

function parametros(ds: { query: jest.Mock }): unknown[] {
  return (ds.query.mock.calls as unknown[][])[0][1] as unknown[];
}

function sqlDe(ds: { query: jest.Mock }): string {
  return (ds.query.mock.calls as unknown[][])[0][0] as string;
}

async function errorDe(promesa: Promise<unknown>): Promise<ErrorApi> {
  try {
    await promesa;
  } catch (e) {
    return e as ErrorApi;
  }
  throw new Error('Se esperaba un error');
}

describe('UbicacionesService: listas', () => {
  it('ordena los países en español (Ñ después de N, tildes sin efecto)', async () => {
    const { servicio, paises } = preparar();
    paises.find.mockResolvedValue([
      { codigo: 'ZZ', nombre: 'Zambia' },
      { codigo: 'AE', nombre: 'Émiratos' },
      { codigo: 'XX', nombre: 'Ñandú' },
      { codigo: 'NN', nombre: 'Nepal' },
      { codigo: 'AA', nombre: 'Alemania' },
      { codigo: 'OO', nombre: 'Omán' },
    ]);
    const lista = await servicio.listarPaises();
    expect(lista.map((p) => p.nombre)).toEqual([
      'Alemania',
      'Émiratos',
      'Nepal',
      'Ñandú',
      'Omán',
      'Zambia',
    ]);
  });

  it('devuelve solo código y nombre', async () => {
    const { servicio, departamentos } = preparar();
    departamentos.find.mockResolvedValue([
      { codigo: '66', nombre: 'Risaralda', extra: 'x' },
    ]);
    expect(await servicio.listarDepartamentos()).toEqual([
      { codigo: '66', nombre: 'Risaralda' },
    ]);
  });

  it('lista los municipios del departamento ordenados', async () => {
    const { servicio, departamentos, municipios } = preparar();
    departamentos.existsBy.mockResolvedValue(true);
    municipios.findBy.mockResolvedValue([
      {
        codigo: '66682',
        codigoDepartamento: '66',
        nombre: 'Santa Rosa de Cabal',
      },
      { codigo: '66001', codigoDepartamento: '66', nombre: 'Pereira' },
    ]);
    const lista = await servicio.listarMunicipios('66');
    expect(municipios.findBy).toHaveBeenCalledWith({
      codigoDepartamento: '66',
    });
    expect(lista).toEqual([
      { codigo: '66001', nombre: 'Pereira' },
      { codigo: '66682', nombre: 'Santa Rosa de Cabal' },
    ]);
  });

  it('un departamento que no existe da 404 NO_ENCONTRADO', async () => {
    const { servicio, departamentos, municipios } = preparar();
    departamentos.existsBy.mockResolvedValue(false);
    const error = await errorDe(servicio.listarMunicipios('00'));
    expect(error.estadoHttp).toBe(404);
    expect(error.codigo).toBe('NO_ENCONTRADO');
    expect(municipios.findBy).not.toHaveBeenCalled();
  });
});

describe('UbicacionesService.validarLugarNacimiento', () => {
  it('acepta Colombia con departamento y municipio existentes (consulta parametrizada)', async () => {
    const { servicio, dataSource } = preparar();
    await expect(
      servicio.validarLugarNacimiento('CO', '66', '66682'),
    ).resolves.toBeUndefined();
    expect(dataSource.query).toHaveBeenCalledTimes(1);
    expect(parametros(dataSource)).toEqual(['CO', '66', '66682']);
    expect(sqlDe(dataSource)).not.toContain('66682');
  });

  it('acepta un país extranjero solo con el código', async () => {
    const { servicio, dataSource } = preparar();
    await servicio.validarLugarNacimiento('ES', undefined, undefined);
    expect(parametros(dataSource)).toEqual(['ES', null, null]);
  });

  it('país que no existe: 400 con el campo', async () => {
    const { servicio } = preparar({
      pais: false,
      departamento: true,
      municipio: true,
    });
    const error = await errorDe(servicio.validarLugarNacimiento('XX'));
    expect(error.estadoHttp).toBe(400);
    expect(error.codigo).toBe('VALIDACION');
    expect(error.errores).toEqual([
      { campo: 'paisNacimiento', mensaje: MENSAJE_PAIS_INVALIDO },
    ]);
  });

  it('municipio de otro departamento: 400 en municipioNacimiento', async () => {
    const { servicio } = preparar({
      pais: true,
      departamento: true,
      municipio: false,
    });
    const error = await errorDe(
      servicio.validarLugarNacimiento('CO', '05', '66682'),
    );
    expect(error.errores).toEqual([
      { campo: 'municipioNacimiento', mensaje: MENSAJE_MUNICIPIO_INVALIDO },
    ]);
  });

  it('departamento inexistente: lo indica y también el municipio', async () => {
    const { servicio } = preparar({
      pais: true,
      departamento: false,
      municipio: false,
    });
    const error = await errorDe(
      servicio.validarLugarNacimiento('CO', '99', '99999'),
    );
    expect(error.errores).toEqual([
      {
        campo: 'departamentoNacimiento',
        mensaje: MENSAJE_DEPARTAMENTO_INVALIDO,
      },
      { campo: 'municipioNacimiento', mensaje: MENSAJE_MUNICIPIO_INVALIDO },
    ]);
  });

  it('reporta todos los campos que fallan juntos', async () => {
    const { servicio } = preparar({
      pais: true,
      departamento: true,
      municipio: false,
    });
    const error = await errorDe(
      servicio.validarLugarNacimiento('CO', '6', '66682'),
    );
    expect(error.errores?.map((e) => e.campo)).toEqual([
      'departamentoNacimiento',
    ]);
    const error2 = await errorDe(servicio.validarLugarNacimiento('CO', '66'));
    expect(error2.errores?.map((e) => e.campo)).toEqual([
      'municipioNacimiento',
    ]);
  });

  it('no consulta la base si el país tiene formato inválido', async () => {
    const { servicio, dataSource } = preparar();
    const error = await errorDe(
      servicio.validarLugarNacimiento('co', '66', '66682'),
    );
    expect(error.errores).toEqual([
      { campo: 'paisNacimiento', mensaje: MENSAJE_PAIS_INVALIDO },
    ]);
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('extranjero con departamento: 400 sin duplicar errores', async () => {
    const { servicio } = preparar();
    const error = await errorDe(servicio.validarLugarNacimiento('ES', '66'));
    expect(error.errores).toHaveLength(1);
    expect(error.errores?.[0].campo).toBe('departamentoNacimiento');
  });
});
