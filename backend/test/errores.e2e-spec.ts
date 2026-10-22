import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';

describe('Formato único de error (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await crearAppE2e();
  });

  afterAll(async () => {
    await app.close();
  });

  it('un campo inválido responde 400 VALIDACION con el campo y su mensaje', async () => {
    const { body } = (await request(app.getHttpServer())
      .post('/api/pruebas/validacion')
      .send({ correo: 'no-es-correo', edad: 20 })
      .expect(400)) as { body: CuerpoError };

    expect(body).toMatchObject({
      estadoHttp: 400,
      codigo: 'VALIDACION',
      mensaje: 'Revisa los datos enviados.',
      errores: [
        { campo: 'correo', mensaje: 'El correo no tiene un formato válido.' },
      ],
      ruta: '/api/pruebas/validacion',
    });
    expect(new Date(body.fecha).toISOString()).toBe(body.fecha);
  });

  it('varios campos inválidos se listan todos', async () => {
    const { body } = (await request(app.getHttpServer())
      .post('/api/pruebas/validacion')
      .send({ correo: 'x', edad: 10 })
      .expect(400)) as { body: CuerpoError };
    expect(body.errores).toEqual([
      { campo: 'correo', mensaje: 'El correo no tiene un formato válido.' },
      { campo: 'edad', mensaje: 'La edad mínima es 18 años.' },
    ]);
  });

  it('un campo no declarado se rechaza con 400 y mensaje en español', async () => {
    const { body } = (await request(app.getHttpServer())
      .post('/api/pruebas/validacion')
      .send({ correo: 'ana@correo.co', edad: 20, rol: 'ROOT' })
      .expect(400)) as { body: CuerpoError };
    expect(body.codigo).toBe('VALIDACION');
    expect(body.errores).toEqual([
      { campo: 'rol', mensaje: 'Este campo no está permitido.' },
    ]);
  });

  it('un DTO sin mensaje propio cae en el mensaje genérico en español', async () => {
    const { body } = (await request(app.getHttpServer())
      .post('/api/pruebas/validacion-sin-mensaje')
      .send({ nombre: 5 })
      .expect(400)) as { body: CuerpoError };
    expect(body.errores).toEqual([
      { campo: 'nombre', mensaje: 'El valor no es válido.' },
    ]);
  });

  it('una ruta inexistente responde 404 NO_ENCONTRADO en el mismo formato', async () => {
    const { body } = (await request(app.getHttpServer())
      .get('/api/no-existe?token=secreto')
      .expect(404)) as { body: CuerpoError };
    expect(body).toMatchObject({
      estadoHttp: 404,
      codigo: 'NO_ENCONTRADO',
      ruta: '/api/no-existe',
    });
    expect(typeof body.mensaje).toBe('string');
  });

  it('un JSON mal formado responde 400 en el formato único', async () => {
    const { body } = (await request(app.getHttpServer())
      .post('/api/pruebas/validacion')
      .set('Content-Type', 'application/json')
      .send('{"correo": ')
      .expect(400)) as { body: CuerpoError };
    expect(body).toMatchObject({ estadoHttp: 400, codigo: 'VALIDACION' });
  });

  it('un error inesperado responde 500 sin traza ni detalles internos', async () => {
    const espia = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const { body } = (await request(app.getHttpServer())
      .get('/api/pruebas/error-interno')
      .expect(500)) as { body: CuerpoError };

    expect(body).toMatchObject({
      estadoHttp: 500,
      codigo: 'ERROR_INTERNO',
      ruta: '/api/pruebas/error-interno',
    });
    const texto = JSON.stringify(body);
    expect(texto).not.toContain('detalle-interno-secreto');
    expect(texto).not.toContain('select');
    expect(texto).not.toContain('.ts');
    expect((body as unknown as Record<string, unknown>).stack).toBeUndefined();
    // El detalle sí queda en el registro del servidor.
    expect(espia).toHaveBeenCalled();
    espia.mockRestore();
  });
});
