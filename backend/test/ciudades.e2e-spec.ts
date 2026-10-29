import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { crearAppE2e } from './utilidades/crear-app-e2e';

interface CiudadRespuesta {
  id: string;
  nombre: string;
  codigoPais: string;
  zonaHoraria: string;
  habilitadaInternacional: boolean;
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
});
