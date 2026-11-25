import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { crearAppE2e } from './utilidades/crear-app-e2e';

interface CiudadRespuesta {
  id: string;
  nombre: string;
  codigoPais: string;
  zonaHoraria: string;
  habilitadaInternacional: boolean;
  imagenUrl: string;
}

describe('Ciudades (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await crearAppE2e();
  });

  afterAll(async () => {
    await app.close();
  });

  it('B8.4: sin token responde 200 con las 37 ciudades, solo los campos públicos y en orden', async () => {
    const r = await request(app.getHttpServer())
      .get('/api/ciudades')
      .expect(200);
    const lista = r.body as CiudadRespuesta[];
    expect(lista).toHaveLength(37);
    for (const c of lista) {
      expect(Object.keys(c).sort()).toEqual([
        'codigoPais',
        'habilitadaInternacional',
        'id',
        'imagenUrl',
        'nombre',
        'zonaHoraria',
      ]);
      expect(c.id).toMatch(/^[0-9a-f-]{36}$/);
    }
    const nombres = lista.map((c) => c.nombre);
    expect(nombres).toEqual([...nombres].sort(new Intl.Collator('es').compare));
    expect(nombres.indexOf('Bogotá')).toBeLessThan(nombres.indexOf('Cali'));
    expect(lista.find((c) => c.nombre === 'Madrid')).toMatchObject({
      codigoPais: 'ES',
      zonaHoraria: 'Europe/Madrid',
      habilitadaInternacional: true,
    });
    expect(lista.filter((c) => c.habilitadaInternacional)).toHaveLength(10);
  });

  it('E4: las 37 ciudades traen imagenUrl: 20 con su archivo y 17 con la genérica', async () => {
    const r = await request(app.getHttpServer())
      .get('/api/ciudades')
      .expect(200);
    const lista = r.body as CiudadRespuesta[];
    const genericas = lista.filter((c) =>
      /\/predeterminadas\/vuelo1\.jpg$/.test(c.imagenUrl),
    );
    const propias = lista.filter((c) =>
      /\/predeterminadas\/ciudades\/[a-z-]+\.(png|jpg|webp)$/.test(c.imagenUrl),
    );
    expect(propias).toHaveLength(20);
    expect(genericas).toHaveLength(17);
    expect(lista.find((c) => c.nombre === 'Medellín')?.imagenUrl).toMatch(
      /\/predeterminadas\/ciudades\/medellin\.png$/,
    );
    expect(lista.find((c) => c.nombre === 'Barranquilla')?.imagenUrl).toMatch(
      /\/predeterminadas\/vuelo1\.jpg$/,
    );
  });

  it('E4: GET /api/ciudades/imagen-generica es público y da la genérica', async () => {
    const r = await request(app.getHttpServer())
      .get('/api/ciudades/imagen-generica')
      .expect(200);
    const cuerpo = r.body as { imagenUrl: string };
    expect(Object.keys(cuerpo)).toEqual(['imagenUrl']);
    expect(cuerpo.imagenUrl).toMatch(/\/predeterminadas\/vuelo1\.jpg$/);
  });
});
