import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { EstadoReserva } from '../src/common/enums/estado-reserva.enum';
import { CuerpoError } from '../src/common/errores/error-api';
import { CHECKIN_RAPIDO_INTENTOS_POR_MINUTO } from '../src/check-in/constantes-check-in';
import { IntentosCheckinService } from '../src/check-in/intentos-check-in.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { firmarToken } from './utilidades/firmar-token';
import { limpiarBase } from './utilidades/limpiar-base';
import { crearEscenario, Escenario } from './utilidades/check-in-prueba';

const LIMITE = CHECKIN_RAPIDO_INTENTOS_POR_MINUTO;
const MENSAJE_429 =
  'Hiciste demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.';

interface Resumen {
  token: string;
}

/**
 * Límite de intentos fallidos del check-in rápido por IP (CK3, SEG-10, plan
 * §4.2): 10 fallos por minuto y el siguiente, aun con datos correctos, recibe
 * 429. Cuentan solo el código o documento que no coincide y los datos que no
 * coinciden al iniciar; no cuentan los éxitos, los 400 ni los estados de la
 * reserva. `TRUST_PROXY` decide de dónde sale la IP.
 */
describe('Límite del check-in rápido (e2e, HU-23 criterio 2)', () => {
  let app: NestExpressApplication;
  let ds: DataSource;
  let intentos: IntentosCheckinService;
  let e: Escenario;

  const http = () => request(app.getHttpServer());
  const buscar = (
    codigoReserva: string,
    documento: string,
    ip?: string,
  ): request.Test => {
    const r = http().post('/api/check-in/rapido');
    return (ip ? r.set('X-Forwarded-For', ip) : r).send({
      codigoReserva,
      documento,
    });
  };
  const fallar = async (veces: number, ip?: string) => {
    for (let i = 0; i < veces; i++) {
      await buscar('R999999', '1088000001', ip).expect(404);
    }
  };
  const bloqueCamila = () => ({
    idTiquete: e.idsTiquete[0],
    documento: '1088000001',
    correo: 'c@correo.co',
  });

  describe('sin TRUST_PROXY', () => {
    beforeAll(async () => {
      delete process.env.TRUST_PROXY;
      app = await crearAppE2e();
      ds = app.get(DataSource);
      intentos = app.get(IntentosCheckinService);
    });
    afterAll(async () => {
      await limpiarBase(ds);
      await app.close();
    });
    beforeEach(async () => {
      await limpiarBase(ds);
      intentos.limpiar();
      e = await crearEscenario(ds);
    });

    it(`tras ${LIMITE} intentos fallidos el siguiente recibe 429, aun con datos correctos`, async () => {
      await fallar(LIMITE);
      const r = await buscar(e.codigoReserva, '1088000001').expect(429);
      expect(r.body).toMatchObject({
        estadoHttp: 429,
        codigo: 'DEMASIADAS_SOLICITUDES',
        mensaje: MENSAJE_429,
      } satisfies Partial<CuerpoError>);
    });

    it(`con ${LIMITE - 1} fallos todavía se puede buscar`, async () => {
      await fallar(LIMITE - 1);
      await buscar(e.codigoReserva, '1088000001').expect(200);
    });

    it('un documento ajeno de una reserva real también cuenta', async () => {
      for (let i = 0; i < LIMITE; i++) {
        await buscar(e.codigoReserva, '9999999999').expect(404);
      }
      await buscar(e.codigoReserva, '1088000001').expect(429);
    });

    it('los intentos exitosos no cuentan', async () => {
      for (let i = 0; i < LIMITE + 5; i++) {
        await buscar(e.codigoReserva, '1088000002').expect(200);
      }
    });

    it('los 400 de validación no cuentan', async () => {
      for (let i = 0; i < LIMITE + 5; i++) {
        await http()
          .post('/api/check-in/rapido')
          .send({ codigoReserva: 'xx', documento: '' })
          .expect(400);
      }
      await buscar(e.codigoReserva, '1088000001').expect(200);
    });

    it('«Esta reserva aún no está pagada» y los estados de ventana no cuentan', async () => {
      const sinPagar = await crearEscenario(ds, {
        estadoReserva: EstadoReserva.RESERVADA,
        cuenta: await crearCuenta(ds),
      });
      const lejos = await crearEscenario(ds, {
        horasParaSalir: 72,
        cuenta: await crearCuenta(ds),
      });
      for (let i = 0; i < LIMITE + 2; i++) {
        await buscar(sinPagar.codigoReserva, '1088000001').expect(409);
        await buscar(lejos.codigoReserva, '1088000001').expect(200);
      }
      await buscar(e.codigoReserva, '1088000001').expect(200);
    });

    it('«Iniciar» con datos que no coinciden cuenta un fallo por petición, sin importar cuántos bloques fallen, y comparte el contador de la búsqueda', async () => {
      const { token } = (
        await buscar(e.codigoReserva, '1088000001').expect(200)
      ).body as Resumen;
      const malos = e.idsTiquete.map((idTiquete) => ({
        idTiquete,
        documento: '1088000999',
        correo: 'x@correo.co',
      }));
      // Mitad de los fallos con «Iniciar» y mitad con la búsqueda.
      for (let i = 0; i < LIMITE / 2; i++) {
        await http()
          .post('/api/check-in/iniciar')
          .set('X-Checkin-Token', token)
          .send({ bloques: malos })
          .expect(400);
      }
      await fallar(LIMITE / 2 - 1);
      // Con 9 fallos todavía se puede iniciar bien.
      await http()
        .post('/api/check-in/iniciar')
        .set('X-Checkin-Token', token)
        .send({ bloques: [bloqueCamila()] })
        .expect(200);
      await fallar(1);
      const r = await http()
        .post('/api/check-in/iniciar')
        .set('X-Checkin-Token', token)
        .send({ bloques: [bloqueCamila()] })
        .expect(429);
      expect((r.body as CuerpoError).mensaje).toBe(MENSAJE_429);
      await buscar(e.codigoReserva, '1088000001').expect(429);
    });

    it('«Iniciar» con la IP bloqueada no toca la base: no asigna sillas', async () => {
      const { token } = (
        await buscar(e.codigoReserva, '1088000001').expect(200)
      ).body as Resumen;
      await fallar(LIMITE);
      await http()
        .post('/api/check-in/iniciar')
        .set('X-Checkin-Token', token)
        .send({ bloques: [bloqueCamila()] })
        .expect(429);
      const f: { n: string }[] = await ds.query(
        `SELECT count(*)::text AS n FROM silla WHERE estado = 'OCUPADA'`,
      );
      expect(f[0].n).toBe('0');
    });

    it('en el identificado nada cuenta: ni los datos que no coinciden', async () => {
      const sesion = firmarToken(e.cuenta.id);
      const { token } = (
        await http()
          .get(`/api/compras/${e.idReserva}/check-in`)
          .set('Authorization', `Bearer ${sesion}`)
          .expect(200)
      ).body as Resumen;
      for (let i = 0; i < LIMITE + 2; i++) {
        await http()
          .post('/api/check-in/iniciar')
          .set('Authorization', `Bearer ${sesion}`)
          .set('X-Checkin-Token', token)
          .send({
            bloques: [{ ...bloqueCamila(), documento: '1088000999' }],
          })
          .expect(400);
      }
      await buscar(e.codigoReserva, '1088000001').expect(200);
    });

    it('sin la variable, X-Forwarded-For se ignora: todas las peticiones comparten el contador', async () => {
      for (let i = 0; i < LIMITE; i++) {
        await buscar('R999999', '1088000001', `203.0.113.${i + 1}`).expect(404);
      }
      await buscar(e.codigoReserva, '1088000001', '198.51.100.7').expect(429);
    });
  });

  describe('con TRUST_PROXY=1', () => {
    beforeAll(async () => {
      process.env.TRUST_PROXY = '1';
      app = await crearAppE2e();
      ds = app.get(DataSource);
      intentos = app.get(IntentosCheckinService);
    });
    afterAll(async () => {
      delete process.env.TRUST_PROXY;
      await limpiarBase(ds);
      await app.close();
    });
    beforeEach(async () => {
      await limpiarBase(ds);
      intentos.limpiar();
      e = await crearEscenario(ds);
    });

    it('la IP es la de X-Forwarded-For: dos IP llevan contadores separados', async () => {
      await fallar(LIMITE, '203.0.113.10');
      const bloqueada = await buscar(
        e.codigoReserva,
        '1088000001',
        '203.0.113.10',
      ).expect(429);
      expect((bloqueada.body as CuerpoError).codigo).toBe(
        'DEMASIADAS_SOLICITUDES',
      );
      await buscar(e.codigoReserva, '1088000001', '203.0.113.11').expect(200);
    });

    it('un cliente que cambia la cabecera por cada intento queda con su IP real si hay un solo proxy', async () => {
      // Con un proxy de confianza se toma la última dirección de la cabecera: la que agregó el proxy.
      for (let i = 0; i < LIMITE; i++) {
        await http()
          .post('/api/check-in/rapido')
          .set('X-Forwarded-For', `1.1.1.${i}, 203.0.113.20`)
          .send({ codigoReserva: 'R999999', documento: '1088000001' })
          .expect(404);
      }
      await http()
        .post('/api/check-in/rapido')
        .set('X-Forwarded-For', '9.9.9.9, 203.0.113.20')
        .send({ codigoReserva: e.codigoReserva, documento: '1088000001' })
        .expect(429);
    });
  });
});
