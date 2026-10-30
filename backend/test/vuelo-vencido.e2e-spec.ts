import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { crearNoticia, crearVuelo } from './utilidades/fabricas-vuelos';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';

const HORA = 3_600_000;

/**
 * Prueba obligatoria de V4 (B3.3): un PROGRAMADO con salida pasada, sin que la
 * tarea haya corrido, se comporta como REALIZADO en todas las consultas.
 */
describe('Vuelo PROGRAMADO con salida pasada, sin que corra la tarea (e2e, V4)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let tokenAdmin: string;

  const http = () => request(app.getHttpServer());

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
    const admin = await crearCuenta(ds, {
      tipo: TipoUsuario.ADMINISTRADOR,
      datosPersonales: true,
    });
    tokenAdmin = firmarToken(admin.id);
  });

  it('B3.3: no aparece en el inicio, en noticias ni entre los programados; en la ficha y al filtrar REALIZADO aparece como REALIZADO', async () => {
    const vencido = await crearVuelo(ds, {
      salida: new Date(Date.now() - HORA),
    });
    await crearNoticia(ds, { codigoVuelo: vencido.codigo });
    // La base sigue diciendo PROGRAMADO: la tarea no ha corrido.
    const guardado: { estado: string }[] = await ds.query(
      `SELECT estado FROM vuelo WHERE codigo_vuelo = $1`,
      [vencido.codigo],
    );
    expect(guardado[0].estado).toBe('PROGRAMADO');

    const inicio = await http().get('/api/vuelos/destacados').expect(200);
    expect(inicio.body).toEqual([]);

    const noticias = await http().get('/api/noticias').expect(200);
    expect((noticias.body as { elementos: unknown[] }).elementos).toEqual([]);

    const lista = (consulta: Record<string, string>) =>
      http()
        .get('/api/admin/vuelos')
        .query(consulta)
        .set('Authorization', `Bearer ${tokenAdmin}`)
        .expect(200);
    const programados = await lista({ estado: 'PROGRAMADO' });
    expect((programados.body as { elementos: unknown[] }).elementos).toEqual(
      [],
    );
    const sinFiltro = await lista({});
    expect((sinFiltro.body as { elementos: unknown[] }).elementos).toEqual([]);

    const ficha = await http().get(`/api/vuelos/${vencido.codigo}`).expect(200);
    expect(ficha.body).toMatchObject({ estado: 'REALIZADO', clases: null });

    const realizados = await lista({ estado: 'REALIZADO' });
    expect(
      (realizados.body as { elementos: { codigo: number; estado: string }[] })
        .elementos,
    ).toMatchObject([{ codigo: vencido.codigo, estado: 'REALIZADO' }]);
  });
});
