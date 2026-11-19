import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Clase } from '../src/common/enums/clase.enum';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import {
  crearReserva,
  crearViajero,
  crearVuelo,
} from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { nacidoHaceAnios, viajeroValido } from './utilidades/reservas-prueba';

const HORA_MS = 3_600_000;
const enHoras = (h: number) => new Date(Date.now() + h * HORA_MS);

describe('Reservas: validación de viajeros (e2e, HU-15 R2)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let token: string;
  let otroCliente: string;

  const validar = (
    cuerpo: Record<string, unknown>,
    tk: string | null = token,
  ) => {
    const r = request(app.getHttpServer()).post(
      '/api/reservas/validacion-viajeros',
    );
    if (tk) {
      r.set('Authorization', `Bearer ${tk}`);
    }
    return r.send(cuerpo);
  };

  /** Una reserva de `otroCliente` con un viajero de ese documento. */
  const reservarDocumento = async (
    codigoVuelo: number,
    documento: string,
    estado: EstadoReserva,
    opciones: { tipoDocumento?: string; vencimiento?: Date } = {},
  ) => {
    const idViajero = await crearViajero(ds, {
      tipoDocumento: opciones.tipoDocumento ?? 'CEDULA_CIUDADANIA',
      documento,
    });
    await crearReserva(ds, {
      codigoVuelo,
      idCliente: otroCliente,
      estado,
      fechaVencimiento:
        estado === EstadoReserva.RESERVADA
          ? (opciones.vencimiento ?? enHoras(5))
          : undefined,
      tiquetes: [{ clase: Clase.ECONOMICA }],
      idsViajero: [idViajero],
    });
  };

  beforeAll(async () => {
    app = await crearAppE2e();
    ds = app.get(DataSource);
  });

  afterAll(async () => {
    await limpiarBase(ds);
    await app.close();
  });

  beforeEach(async () => {
    await limpiarBase(ds);
    token = firmarToken((await crearCuenta(ds)).id);
    otroCliente = (await crearCuenta(ds)).id;
  });

  it('204 con viajeros válidos', async () => {
    const v = await crearVuelo(ds);
    const r = await validar({
      vuelos: [v.codigo],
      viajeros: [viajeroValido(), viajeroValido()],
    });
    expect(r.status).toBe(204);
    expect(r.body).toEqual({});
  });

  it('el mismo correo, teléfono y contacto en dos viajeros se acepta (X13)', async () => {
    const v = await crearVuelo(ds);
    const repetido = {
      correo: 'mismo@correo.co',
      telefono: '3001112222',
      nombreContacto: 'Luis',
      telefonoContacto: '3003334444',
    };
    const r = await validar({
      vuelos: [v.codigo],
      viajeros: [viajeroValido(repetido), viajeroValido(repetido)],
    });
    expect(r.status).toBe(204);
  });

  describe('400 VALIDACION por campo (R2.4)', () => {
    it.each([
      ['documento', { documento: '12' }],
      ['tipoDocumento', { tipoDocumento: 'LICENCIA' }],
      ['nombres', { nombres: 'Ana2' }],
      ['apellidos', { apellidos: '' }],
      ['fechaNacimiento', { fechaNacimiento: '2999-01-01' }],
      ['genero', { genero: 'X' }],
      ['telefono', { telefono: '12345' }],
      ['correo', { correo: 'no-es-correo' }],
      ['nombreContacto', { nombreContacto: '' }],
      ['telefonoContacto', { telefonoContacto: '+1' }],
    ])('%s inválido en el segundo viajero', async (campo, cambio) => {
      const v = await crearVuelo(ds);
      const r = await validar({
        vuelos: [v.codigo],
        viajeros: [viajeroValido(), viajeroValido(cambio)],
      });
      expect(r.status).toBe(400);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('VALIDACION');
      expect((e.errores ?? []).map((x) => x.campo)).toEqual([
        `viajeros.1.${campo}`,
      ]);
    });

    it('género Otro sin texto', async () => {
      const v = await crearVuelo(ds);
      const r = await validar({
        vuelos: [v.codigo],
        viajeros: [viajeroValido({ genero: 'OTRO' })],
      });
      expect(r.status).toBe(400);
      expect(
        ((r.body as CuerpoError).errores ?? []).map((x) => x.campo),
      ).toEqual(['viajeros.0.generoOtro']);
    });

    it('más de cinco viajeros y ningún viajero', async () => {
      const v = await crearVuelo(ds);
      for (const n of [0, 6]) {
        const r = await validar({
          vuelos: [v.codigo],
          viajeros: Array.from({ length: n }, () => viajeroValido()),
        });
        expect(r.status).toBe(400);
        expect(
          ((r.body as CuerpoError).errores ?? []).map((x) => x.campo),
        ).toEqual(['viajeros']);
      }
    });

    it('documento repetido dentro de la reserva: el segundo viajero, sin importar mayúsculas ni guiones (X13)', async () => {
      const v = await crearVuelo(ds);
      const r = await validar({
        vuelos: [v.codigo],
        viajeros: [
          viajeroValido({ tipoDocumento: 'PASAPORTE', documento: 'ab-123456' }),
          viajeroValido(),
          viajeroValido({ tipoDocumento: 'PASAPORTE', documento: 'AB123456' }),
        ],
      });
      expect(r.status).toBe(400);
      const e = r.body as CuerpoError;
      expect(e.errores).toEqual([
        {
          campo: 'viajeros.2.documento',
          mensaje: 'Este documento ya está en otro viajero de esta reserva.',
        },
      ]);
    });

    it('el mismo número con otro tipo no es repetido', async () => {
      const v = await crearVuelo(ds);
      const r = await validar({
        vuelos: [v.codigo],
        viajeros: [
          viajeroValido({
            tipoDocumento: 'CEDULA_CIUDADANIA',
            documento: '1234567',
          }),
          viajeroValido({ tipoDocumento: 'OTRO', documento: '1234567' }),
        ],
      });
      expect(r.status).toBe(204);
    });
  });

  describe('J4: un documento no tiene dos tiquetes activos en el vuelo (R2.6)', () => {
    it.each([
      ['RESERVADA vigente', EstadoReserva.RESERVADA],
      ['PAGADA', EstadoReserva.PAGADA],
    ])(
      '409 REGLAS_VIAJEROS contra una %s de otro cliente',
      async (_d, estado) => {
        const v = await crearVuelo(ds);
        await reservarDocumento(v.codigo, '55555555', estado);
        const r = await validar({
          vuelos: [v.codigo],
          viajeros: [viajeroValido(), viajeroValido({ documento: '55555555' })],
        });
        expect(r.status).toBe(409);
        const e = r.body as CuerpoError;
        expect(e.codigo).toBe('REGLAS_VIAJEROS');
        expect(e.errores).toEqual([
          {
            campo: 'viajeros.1.documento',
            mensaje: 'Este documento ya tiene un tiquete en este vuelo',
          },
        ]);
      },
    );

    it('no lo cuenta una reserva vencida (por fecha o por estado), cancelada, de otro tipo de documento ni de otro vuelo', async () => {
      const v = await crearVuelo(ds);
      const otroVuelo = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Cali',
      });
      await reservarDocumento(v.codigo, '55555555', EstadoReserva.RESERVADA, {
        vencimiento: enHoras(-1),
      });
      await reservarDocumento(v.codigo, '55555555', EstadoReserva.VENCIDA);
      await reservarDocumento(v.codigo, '55555555', EstadoReserva.CANCELADA);
      await reservarDocumento(v.codigo, '55555555', EstadoReserva.RESERVADA, {
        tipoDocumento: 'OTRO',
      });
      await reservarDocumento(
        otroVuelo.codigo,
        '55555555',
        EstadoReserva.PAGADA,
      );
      const r = await validar({
        vuelos: [v.codigo],
        viajeros: [viajeroValido({ documento: '55555555' })],
      });
      expect(r.status).toBe(204);
    });

    it('con ida y vuelta, el documento activo en cualquiera de los dos vuelos se marca', async () => {
      const ida = await crearVuelo(ds);
      const vuelta = await crearVuelo(ds, {
        origen: 'Bogotá',
        destino: 'Pereira',
      });
      await reservarDocumento(vuelta.codigo, '77777777', EstadoReserva.PAGADA);
      const r = await validar({
        vuelos: [ida.codigo, vuelta.codigo],
        viajeros: [viajeroValido({ documento: '77777777' }), viajeroValido()],
      });
      expect(r.status).toBe(409);
      expect((r.body as CuerpoError).errores).toEqual([
        {
          campo: 'viajeros.0.documento',
          mensaje: 'Este documento ya tiene un tiquete en este vuelo',
        },
      ]);
    });
  });

  describe('J5: al menos un adulto (R2.7)', () => {
    it('solo menores: 409 REGLAS_VIAJEROS en `viajeros`', async () => {
      const v = await crearVuelo(ds);
      const r = await validar({
        vuelos: [v.codigo],
        viajeros: [
          viajeroValido({ fechaNacimiento: nacidoHaceAnios(10) }),
          viajeroValido({ fechaNacimiento: nacidoHaceAnios(18, 1) }),
        ],
      });
      expect(r.status).toBe(409);
      const e = r.body as CuerpoError;
      expect(e.codigo).toBe('REGLAS_VIAJEROS');
      expect(e.errores).toEqual([
        {
          campo: 'viajeros',
          mensaje: 'Debe viajar al menos una persona mayor de edad.',
        },
      ]);
    });

    it('quien cumple 18 hoy cuenta como adulto', async () => {
      const v = await crearVuelo(ds);
      const r = await validar({
        vuelos: [v.codigo],
        viajeros: [
          viajeroValido({ fechaNacimiento: nacidoHaceAnios(18) }),
          viajeroValido({ fechaNacimiento: nacidoHaceAnios(5) }),
        ],
      });
      expect(r.status).toBe(204);
    });

    it('si falla J4 y no hay adulto, el 409 trae los dos errores', async () => {
      const v = await crearVuelo(ds);
      await reservarDocumento(v.codigo, '55555555', EstadoReserva.PAGADA);
      const r = await validar({
        vuelos: [v.codigo],
        viajeros: [
          viajeroValido({
            documento: '55555555',
            fechaNacimiento: nacidoHaceAnios(9),
          }),
        ],
      });
      expect(r.status).toBe(409);
      expect(
        ((r.body as CuerpoError).errores ?? []).map((x) => x.campo),
      ).toEqual(['viajeros.0.documento', 'viajeros']);
    });
  });

  describe('acceso (K7)', () => {
    it('401 sin sesión', async () => {
      const r = await validar(
        { vuelos: [1], viajeros: [viajeroValido()] },
        null,
      );
      expect(r.status).toBe(401);
    });

    it('403 para el administrador', async () => {
      const admin = await crearCuenta(ds, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const r = await validar(
        { vuelos: [1], viajeros: [viajeroValido()] },
        firmarToken(admin.id),
      );
      expect(r.status).toBe(403);
      expect((r.body as CuerpoError).codigo).toBe('PROHIBIDO');
    });
  });
});
