import { ValidationPipe } from '@nestjs/common';
import { ErrorApi } from '../../common/errores/error-api';
import { fabricaErroresValidacion } from '../../common/errores/fabrica-errores-validacion';
import {
  MENSAJE_FECHA_NACIMIENTO_INVALIDA,
  hoyEnColombia,
} from '../../common/validaciones/fecha-nacimiento';
import { CompletarRegistroDto } from './completar-registro.dto';

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
  exceptionFactory: fabricaErroresValidacion,
});

const VALIDO = {
  tipoDocumento: 'CEDULA_CIUDADANIA',
  dni: '1234567890',
  nombres: 'Ana María',
  apellidos: 'Pérez',
  fechaNacimiento: '1990-05-20',
  paisNacimiento: 'CO',
  departamentoNacimiento: '66',
  municipioNacimiento: '66682',
  genero: 'FEMENINO',
  usuario: ' Ana.P ',
  contrasena: 'Clave#Segura1',
  aceptaTratamientoDatos: 'true',
};

const validar = (cuerpo: object) =>
  pipe.transform(cuerpo, { type: 'body', metatype: CompletarRegistroDto });

describe('CompletarRegistroDto', () => {
  it('acepta los datos válidos y normaliza usuario y casilla', async () => {
    const dto = (await validar(VALIDO)) as CompletarRegistroDto;
    expect(dto.usuario).toBe('ana.p');
    expect(dto.aceptaTratamientoDatos).toBe(true);
  });

  it.each([
    ['correo', 'x@y.co'],
    ['suscritoNoticias', 'true'],
    ['direccionFacturacion', 'Calle 1 # 2-3'],
    ['lugarNacimiento', 'Medellín'],
  ])(
    'rechaza el campo %s (no existe en este formulario)',
    async (campo, valor) => {
      const error = (await validar({ ...VALIDO, [campo]: valor }).catch(
        (e: unknown) => e,
      )) as ErrorApi;
      expect(error).toBeInstanceOf(ErrorApi);
      expect(error.estadoHttp).toBe(400);
      expect(error.errores?.map((e) => e.campo)).toContain(campo);
    },
  );

  it('direccionFacturacion se rechaza con «Este campo no está permitido.»', async () => {
    const error = (await validar({
      ...VALIDO,
      direccionFacturacion: 'Calle 1 # 2-3',
    }).catch((e: unknown) => e)) as ErrorApi;
    expect(error.errores).toEqual([
      {
        campo: 'direccionFacturacion',
        mensaje: 'Este campo no está permitido.',
      },
    ]);
  });

  it('normaliza el lugar: país en mayúsculas y vacíos como ausentes', async () => {
    const dto = (await validar({
      ...VALIDO,
      paisNacimiento: ' es ',
      departamentoNacimiento: '',
      municipioNacimiento: '',
    })) as CompletarRegistroDto;
    expect(dto.paisNacimiento).toBe('ES');
    expect(dto.departamentoNacimiento).toBeUndefined();
    expect(dto.municipioNacimiento).toBeUndefined();
  });

  it('rechaza un usuario reservado y la casilla sin marcar', async () => {
    const error = (await validar({
      ...VALIDO,
      usuario: 'adm_algo1234',
      aceptaTratamientoDatos: 'false',
    }).catch((e: unknown) => e)) as ErrorApi;
    expect(error.errores?.map((e) => e.campo).sort()).toEqual([
      'aceptaTratamientoDatos',
      'usuario',
    ]);
  });

  describe('edad mínima (HU-7.8)', () => {
    const MENSAJE =
      'Debes ser mayor de edad (18 años o más) para registrarte como administrador.';

    const errorDe = async (fechaNacimiento: string) =>
      (await validar({ ...VALIDO, fechaNacimiento }).catch(
        (e: unknown) => e,
      )) as ErrorApi;

    const fechaHaceAnos = (anos: number, dias = 0) => {
      const [a, m, d] = hoyEnColombia().split('-').map(Number);
      const fecha = new Date(Date.UTC(a - anos, m - 1, d + dias));
      return fecha.toISOString().slice(0, 10);
    };

    it('rechaza a un menor con el mensaje exacto en fechaNacimiento', async () => {
      const error = await errorDe(fechaHaceAnos(10));
      expect(error).toBeInstanceOf(ErrorApi);
      expect(error.estadoHttp).toBe(400);
      expect(error.errores).toEqual([
        { campo: 'fechaNacimiento', mensaje: MENSAJE },
      ]);
    });

    it('rechaza a quien cumple 18 mañana', async () => {
      const error = await errorDe(fechaHaceAnos(18, 1));
      expect(error.errores?.map((e) => e.mensaje)).toEqual([MENSAJE]);
    });

    it('acepta a quien cumple 18 hoy', async () => {
      const dto = (await validar({
        ...VALIDO,
        fechaNacimiento: fechaHaceAnos(18),
      })) as CompletarRegistroDto;
      expect(dto.fechaNacimiento).toBe(fechaHaceAnos(18));
    });

    it('una fecha futura o de más de 120 años da solo el mensaje de fecha inválida', async () => {
      for (const fecha of ['2999-01-01', '1800-01-01']) {
        const error = await errorDe(fecha);
        expect(error.errores).toEqual([
          {
            campo: 'fechaNacimiento',
            mensaje: MENSAJE_FECHA_NACIMIENTO_INVALIDA,
          },
        ]);
      }
    });
  });
});
