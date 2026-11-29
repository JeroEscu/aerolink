import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { CHATBOT_MENSAJES_POR_MINUTO } from '../src/chatbot/constantes-chatbot';
import { CuerpoError } from '../src/common/errores/error-api';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { limpiarBase } from './utilidades/limpiar-base';

describe('Límite de peticiones del chatbot (e2e, HU-26 criterio 7)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;

  const enviar = (cuerpo: object) =>
    request(app.getHttpServer()).post('/api/chatbot/mensajes').send(cuerpo);

  beforeAll(async () => {
    app = await crearAppE2e(undefined, { conLimite: true });
    ds = app.get(DataSource);
    await limpiarBase(ds);
  });

  afterAll(async () => {
    await app.close();
  });

  it('20 peticiones seguidas responden 200 y la 21.ª responde 429 en el formato único', async () => {
    expect(CHATBOT_MENSAJES_POR_MINUTO).toBe(20);
    // Cuentan todas: botones, textos y pasos de la búsqueda (8.6).
    const tipos: object[] = [
      { boton: 'PLAZOS' },
      { texto: 'hola' },
      { texto: 'Pereira', busqueda: { paso: 'ORIGEN' } },
    ];
    for (let i = 0; i < CHATBOT_MENSAJES_POR_MINUTO; i += 1) {
      await enviar(tipos[i % tipos.length]).expect(200);
    }
    const r = await enviar({ texto: 'hola' }).expect(429);
    const cuerpo = r.body as CuerpoError;
    expect(cuerpo).toMatchObject({
      estadoHttp: 429,
      codigo: 'DEMASIADAS_SOLICITUDES',
      ruta: '/api/chatbot/mensajes',
    });
    expect(typeof cuerpo.mensaje).toBe('string');
    expect(cuerpo.mensaje.length).toBeGreaterThan(0);
    expect(typeof cuerpo.fecha).toBe('string');

    // Un cuerpo inválido también cuenta contra el límite, y el límite no toca otras rutas.
    await enviar({}).expect(429);
    await request(app.getHttpServer())
      .get('/api/vuelos/destacados')
      .expect(200);
  });
});
