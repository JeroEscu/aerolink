import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';

interface Ubicacion {
  codigo: string;
  nombre: string;
}

describe('Ubicaciones (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await crearAppE2e();
  });

  afterAll(async () => {
    await app.close();
  });

  const pedir = (ruta: string) =>
    request(app.getHttpServer()).get(`/api/ubicaciones${ruta}`);

  it('lista los 249 países sin token, con Colombia, en orden alfabético', async () => {
    const r = await pedir('/paises').expect(200);
    const lista = r.body as Ubicacion[];
    expect(lista).toHaveLength(249);
    expect(lista).toContainEqual({ codigo: 'CO', nombre: 'Colombia' });
    expect(Object.keys(lista[0]).sort()).toEqual(['codigo', 'nombre']);
    const nombres = lista.map((p) => p.nombre);
    expect(nombres).toEqual([...nombres].sort(new Intl.Collator('es').compare));
  });

  it('lista los 33 departamentos con Bogotá (11) y Risaralda (66)', async () => {
    const r = await pedir('/departamentos').expect(200);
    const lista = r.body as Ubicacion[];
    expect(lista).toHaveLength(33);
    expect(lista).toContainEqual({ codigo: '11', nombre: 'Bogotá, D. C.' });
    expect(lista).toContainEqual({ codigo: '66', nombre: 'Risaralda' });
  });

  it('lista los municipios de Risaralda, solo los suyos y ordenados', async () => {
    const r = await pedir('/departamentos/66/municipios').expect(200);
    const lista = r.body as Ubicacion[];
    expect(lista).toHaveLength(14);
    expect(lista).toContainEqual({
      codigo: '66682',
      nombre: 'Santa Rosa de Cabal',
    });
    expect(lista.every((m) => m.codigo.startsWith('66'))).toBe(true);
    const nombres = lista.map((m) => m.nombre);
    expect(nombres).toEqual([...nombres].sort(new Intl.Collator('es').compare));
  });

  it('Bogotá tiene su municipio 11001', async () => {
    const r = await pedir('/departamentos/11/municipios').expect(200);
    expect(r.body).toEqual([{ codigo: '11001', nombre: 'Bogotá, D. C.' }]);
  });

  it('un departamento que no existe da 404 NO_ENCONTRADO', async () => {
    const r = await pedir('/departamentos/00/municipios').expect(404);
    const cuerpo = r.body as CuerpoError;
    expect(cuerpo.codigo).toBe('NO_ENCONTRADO');
    expect(cuerpo.estadoHttp).toBe(404);
  });

  it.each(['6', '666', 'ab', '6a'])(
    'el código %s da 400 VALIDACION',
    async (codigo) => {
      const r = await pedir(`/departamentos/${codigo}/municipios`).expect(400);
      const cuerpo = r.body as CuerpoError;
      expect(cuerpo.codigo).toBe('VALIDACION');
      expect(cuerpo.errores?.[0]).toEqual({
        campo: 'codigo',
        mensaje: 'El código del departamento debe tener 2 dígitos.',
      });
    },
  );
});
