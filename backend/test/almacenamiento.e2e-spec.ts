import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AlmacenamientoService } from '../src/almacenamiento/almacenamiento.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
]);

describe('Almacenamiento local (e2e)', () => {
  let app: NestExpressApplication;
  let almacenamiento: AlmacenamientoService;

  beforeAll(async () => {
    app = await crearAppE2e();
    almacenamiento = app.get(AlmacenamientoService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /archivos/perfiles/<nombre> responde 200 con Cross-Origin-Resource-Policy: cross-origin', async () => {
    const { url } = await almacenamiento.guardarImagenPerfil({
      buffer: PNG,
      size: PNG.length,
    });
    try {
      const ruta = new URL(url).pathname;
      expect(ruta).toMatch(/^\/archivos\/perfiles\/[0-9a-f-]{36}\.png$/);
      const respuesta = await request(app.getHttpServer())
        .get(ruta)
        .expect(200);
      expect(respuesta.headers['cross-origin-resource-policy']).toBe(
        'cross-origin',
      );
      expect(respuesta.headers['content-type']).toBe('image/png');
    } finally {
      await almacenamiento.borrar(url);
    }
  });

  it('una imagen borrada responde 404 en el formato único', async () => {
    const { url } = await almacenamiento.guardarImagenPerfil({
      buffer: PNG,
      size: PNG.length,
    });
    await almacenamiento.borrar(url);
    const respuesta = await request(app.getHttpServer())
      .get(new URL(url).pathname)
      .expect(404);
    expect((respuesta.body as { codigo: string }).codigo).toBe('NO_ENCONTRADO');
  });

  it('B6.1: la URL de la imagen de un vuelo guardada en local responde 200', async () => {
    const { clave } = await almacenamiento.guardarImagenVuelo({
      buffer: PNG,
      size: PNG.length,
    });
    try {
      const ruta = new URL(almacenamiento.urlImagenVuelo(clave)).pathname;
      expect(ruta).toMatch(/^\/archivos\/vuelos\/[0-9a-f-]{36}\.png$/);
      const respuesta = await request(app.getHttpServer())
        .get(ruta)
        .expect(200);
      expect(respuesta.headers['content-type']).toBe('image/png');
      expect(respuesta.headers['cross-origin-resource-policy']).toBe(
        'cross-origin',
      );
    } finally {
      await almacenamiento.borrarImagenVuelo(clave);
    }
  });

  it('B6.4: /recursos/vuelo-por-defecto.svg responde 200 con image/svg+xml', async () => {
    const ruta = new URL(almacenamiento.urlImagenVuelo(null)).pathname;
    expect(ruta).toBe('/recursos/vuelo-por-defecto.svg');
    const respuesta = await request(app.getHttpServer()).get(ruta).expect(200);
    expect(respuesta.headers['content-type']).toContain('image/svg+xml');
    expect(respuesta.headers['cross-origin-resource-policy']).toBe(
      'cross-origin',
    );
  });
});
