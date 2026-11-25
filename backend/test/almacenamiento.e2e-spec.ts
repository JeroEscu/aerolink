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
      const ruta = new URL(almacenamiento.urlImagenVuelo(clave, 'Cali'))
        .pathname;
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

  it('E4: sirve la imagen de una ciudad y la genérica con 200 y CORP cross-origin', async () => {
    const ciudad = await request(app.getHttpServer())
      .get('/predeterminadas/ciudades/cali.png')
      .expect(200);
    expect(ciudad.headers['content-type']).toBe('image/png');
    expect(ciudad.headers['cross-origin-resource-policy']).toBe('cross-origin');

    const generica = await request(app.getHttpServer())
      .get('/predeterminadas/vuelo1.jpg')
      .expect(200);
    expect(generica.headers['content-type']).toBe('image/jpeg');
    expect(generica.headers['cross-origin-resource-policy']).toBe(
      'cross-origin',
    );
  });

  it('E4: las URL de la ciudad y de la genérica apuntan a esas rutas', () => {
    expect(new URL(almacenamiento.urlImagenCiudad('Cali')).pathname).toBe(
      '/predeterminadas/ciudades/cali.png',
    );
    expect(new URL(almacenamiento.urlImagenGenerica()).pathname).toBe(
      '/predeterminadas/vuelo1.jpg',
    );
  });

  it('E4: vuelo2.jpg y vuelo3.jpg no se exponen (404)', async () => {
    await request(app.getHttpServer())
      .get('/predeterminadas/vuelo2.jpg')
      .expect(404);
    await request(app.getHttpServer())
      .get('/predeterminadas/vuelo3.jpg')
      .expect(404);
  });
});
