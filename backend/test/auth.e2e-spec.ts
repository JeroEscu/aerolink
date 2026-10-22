import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EstadoUsuario } from '../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

describe('Autenticación y autorización (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let contador = 0;

  async function crearUsuario(
    tipo: string,
    estado = 'ACTIVO',
    eliminado = false,
  ): Promise<string> {
    contador += 1;
    const cuenta = await crearCuenta(dataSource, {
      tipo: tipo as TipoUsuario,
      estado: estado as EstadoUsuario,
      eliminado,
      usuario: tipo === 'ROOT' ? 'root' : `usuario${contador}`,
      correo: `u${contador}@correo.co`,
    });
    return cuenta.id;
  }

  const get = (ruta: string, token?: string) => {
    const peticion = request(app.getHttpServer()).get(ruta);
    return token ? peticion.set('Authorization', `Bearer ${token}`) : peticion;
  };

  const cuerpo = (r: { body: unknown }) => r.body as CuerpoError;

  beforeAll(async () => {
    app = await crearAppE2e();
    dataSource = app.get(DataSource);
  });

  beforeEach(async () => {
    await limpiarBase(dataSource);
  });

  afterAll(async () => {
    await limpiarBase(dataSource);
    await app.close();
  });

  describe('token ausente o inválido', () => {
    it('sin token responde 401 NO_AUTENTICADO', async () => {
      const r = await get('/api/pruebas/protegida').expect(401);
      expect(cuerpo(r)).toMatchObject({
        estadoHttp: 401,
        codigo: 'NO_AUTENTICADO',
      });
    });

    it('con un esquema distinto de Bearer responde 401', async () => {
      await request(app.getHttpServer())
        .get('/api/pruebas/protegida')
        .set('Authorization', 'Basic abc')
        .expect(401);
    });

    it('con un token mal firmado responde 401 NO_AUTENTICADO', async () => {
      const id = await crearUsuario('CLIENTE');
      const r = await get(
        '/api/pruebas/protegida',
        firmarToken(id, { secreto: 'otro-secreto' }),
      ).expect(401);
      expect(cuerpo(r).codigo).toBe('NO_AUTENTICADO');
    });

    it('con un token vencido responde 401 NO_AUTENTICADO', async () => {
      const id = await crearUsuario('CLIENTE');
      const vencido = Math.floor(Date.now() / 1000) - 60;
      const r = await get(
        '/api/pruebas/protegida',
        firmarToken(id, { exp: vencido }),
      ).expect(401);
      expect(cuerpo(r).codigo).toBe('NO_AUTENTICADO');
    });

    it('con un sub que no es UUID responde 401 y no 500', async () => {
      const r = await get(
        '/api/pruebas/protegida',
        firmarToken('no-es-uuid'),
      ).expect(401);
      expect(cuerpo(r).codigo).toBe('NO_AUTENTICADO');
    });
  });

  describe('cuenta no disponible', () => {
    it.each([
      ['BLOQUEADO', false],
      ['DESACTIVADO', false],
      ['ACTIVO', true],
    ])(
      'estado %s (eliminado: %s) responde 401 CUENTA_NO_DISPONIBLE',
      async (estado, eliminado) => {
        const id = await crearUsuario('CLIENTE', estado, eliminado);
        const r = await get('/api/pruebas/protegida', firmarToken(id)).expect(
          401,
        );
        expect(cuerpo(r)).toMatchObject({
          estadoHttp: 401,
          codigo: 'CUENTA_NO_DISPONIBLE',
        });
      },
    );

    it('una cuenta inexistente responde 401 CUENTA_NO_DISPONIBLE', async () => {
      const r = await get(
        '/api/pruebas/protegida',
        firmarToken('11111111-1111-4111-8111-111111111111'),
      ).expect(401);
      expect(cuerpo(r).codigo).toBe('CUENTA_NO_DISPONIBLE');
    });

    it('una cuenta activa pasa', async () => {
      const id = await crearUsuario('CLIENTE');
      await get('/api/pruebas/protegida', firmarToken(id)).expect(200);
    });
  });

  describe('administrador con registro pendiente', () => {
    it('en una ruta no permitida responde 403 REGISTRO_PENDIENTE', async () => {
      const id = await crearUsuario('ADMINISTRADOR', 'PENDIENTE_REGISTRO');
      const r = await get('/api/pruebas/protegida', firmarToken(id)).expect(
        403,
      );
      expect(cuerpo(r)).toMatchObject({
        estadoHttp: 403,
        codigo: 'REGISTRO_PENDIENTE',
      });
    });

    it('en una ruta permitida pasa', async () => {
      const id = await crearUsuario('ADMINISTRADOR', 'PENDIENTE_REGISTRO');
      await get('/api/pruebas/pendiente-permitido', firmarToken(id)).expect(
        200,
      );
    });

    it('pasa en GET /api/usuarios/yo', async () => {
      const id = await crearUsuario('ADMINISTRADOR', 'PENDIENTE_REGISTRO');
      await get('/api/usuarios/yo', firmarToken(id)).expect(200);
    });
  });

  describe('roles', () => {
    it('un cliente en una ruta de root responde 403 PROHIBIDO', async () => {
      const id = await crearUsuario('CLIENTE');
      const r = await get('/api/pruebas/solo-root', firmarToken(id)).expect(
        403,
      );
      expect(cuerpo(r)).toMatchObject({ estadoHttp: 403, codigo: 'PROHIBIDO' });
    });

    it('root en una ruta de root pasa', async () => {
      const id = await crearUsuario('ROOT');
      await get('/api/pruebas/solo-root', firmarToken(id)).expect(200);
    });

    it('el tipo que diga el token se ignora: manda el de la base', async () => {
      const cliente = await crearUsuario('CLIENTE');
      await get(
        '/api/pruebas/solo-root',
        firmarToken(cliente, { extra: { tipo: 'ROOT', rol: 'ROOT' } }),
      ).expect(403);

      // Y al revés: un token que dice CLIENTE, de una cuenta root, pasa.
      const root = await crearUsuario('ROOT');
      await get(
        '/api/pruebas/solo-root',
        firmarToken(root, { extra: { tipo: 'CLIENTE' } }),
      ).expect(200);
    });
  });

  describe('rutas públicas', () => {
    it('GET /api/salud responde sin token', async () => {
      const r = await get('/api/salud').expect(200);
      expect(r.body).toEqual({ estado: 'ok' });
    });
  });

  describe('GET /api/usuarios/yo', () => {
    it('trae id, usuario, correo, tipo y estado, y nunca el hash', async () => {
      const id = await crearUsuario('CLIENTE');
      const r = await get('/api/usuarios/yo', firmarToken(id)).expect(200);
      expect(r.body).toEqual({
        id,
        usuario: `usuario${contador}`,
        correo: `u${contador}@correo.co`,
        tipo: 'CLIENTE',
        estado: 'ACTIVO',
        nombres: 'Ana',
        apellidos: 'Pérez',
        imagenPerfil: null,
      });
      expect(JSON.stringify(r.body)).not.toMatch(/hash|argon2/i);
    });

    it('root recibe nombres, apellidos e imagenPerfil en null', async () => {
      const id = await crearUsuario('ROOT');
      const r = await get('/api/usuarios/yo', firmarToken(id)).expect(200);
      expect(r.body).toMatchObject({
        tipo: 'ROOT',
        nombres: null,
        apellidos: null,
        imagenPerfil: null,
      });
    });

    it('el usuario va nulo si la cuenta está PENDIENTE_REGISTRO', async () => {
      const id = await crearUsuario('ADMINISTRADOR', 'PENDIENTE_REGISTRO');
      const r = await get('/api/usuarios/yo', firmarToken(id)).expect(200);
      expect(r.body).toMatchObject({
        usuario: null,
        tipo: 'ADMINISTRADOR',
        estado: 'PENDIENTE_REGISTRO',
      });
    });

    it('sin token responde 401', async () => {
      await get('/api/usuarios/yo').expect(401);
    });
  });
});
