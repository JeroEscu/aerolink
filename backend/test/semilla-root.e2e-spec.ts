import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { generarHash, verificar } from '../src/common/seguridad/contrasenas';
import { Usuario } from '../src/usuarios/entities/usuario.entity';
import { SemillaRootService } from '../src/usuarios/semilla-root.service';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { limpiarBase } from './utilidades/limpiar-base';

interface FilaRoot {
  usuario: string;
  correo: string;
  estado: string;
  contrasena_hash: string;
  tipo: string;
}

describe('Semilla de root (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;

  /** Un servicio con variables propias sobre la base real. */
  const semilla = (variables: Record<string, string>) =>
    new SemillaRootService(dataSource.getRepository(Usuario), {
      getOrThrow: (k: string) => variables[k] ?? process.env[k],
    } as unknown as ConfigService);

  const filasRoot = (): Promise<FilaRoot[]> =>
    dataSource.query(
      `SELECT tipo, usuario, correo, estado, contrasena_hash FROM usuario WHERE tipo = $1`,
      ['ROOT'],
    );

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

  it('sin root, crea un único root ACTIVO en minúsculas con argon2id', async () => {
    await semilla({
      ROOT_USUARIO: 'Root',
      ROOT_CORREO: 'Root@Aerolink.Test',
      ROOT_PASSWORD_INICIAL: 'Prueba#2026-E2e',
    }).sembrar();
    const filas = await filasRoot();
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      usuario: 'root',
      correo: 'root@aerolink.test',
      estado: 'ACTIVO',
    });
    expect(filas[0].contrasena_hash.startsWith('$argon2id$')).toBe(true);
    expect(await verificar(filas[0].contrasena_hash, 'Prueba#2026-E2e')).toBe(
      true,
    );
  });

  it('al arrancar la aplicación se siembra root con las variables de entorno', async () => {
    const otraApp = await crearAppE2e();
    try {
      const filas = await filasRoot();
      expect(filas).toHaveLength(1);
      expect(filas[0].usuario).toBe(app.get(ConfigService).get('ROOT_USUARIO'));
    } finally {
      await otraApp.close();
    }
  });

  it('ejecutarla de nuevo no crea otro root ni cambia la contraseña', async () => {
    await semilla({}).sembrar();
    const antes = (await filasRoot())[0].contrasena_hash;
    await semilla({ ROOT_PASSWORD_INICIAL: 'Distinta#Clave9' }).sembrar();
    await semilla({}).sembrar();
    const filas = await filasRoot();
    expect(filas).toHaveLength(1);
    expect(filas[0].contrasena_hash).toBe(antes);
  });

  it('si cambian ROOT_USUARIO o ROOT_CORREO, root queda con los nuevos', async () => {
    await semilla({}).sembrar();
    await semilla({
      ROOT_USUARIO: 'Jefe.Root',
      ROOT_CORREO: 'Nuevo@Aerolink.Test',
    }).sembrar();
    const filas = await filasRoot();
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      usuario: 'jefe.root',
      correo: 'nuevo@aerolink.test',
    });
  });

  it('no arranca si otra cuenta usa el usuario o el correo', async () => {
    await dataSource.query(
      `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash) VALUES ($1, $2, $3, $4)`,
      [
        'ADMINISTRADOR',
        'ana.p',
        'ana@correo.co',
        await generarHash('Clave#Segura1'),
      ],
    );
    await expect(semilla({ ROOT_USUARIO: 'ana.p' }).sembrar()).rejects.toThrow(
      'ROOT_USUARIO',
    );
    await expect(
      semilla({ ROOT_CORREO: 'ANA@correo.co' }).sembrar(),
    ).rejects.toThrow('ROOT_CORREO');
    expect(await filasRoot()).toHaveLength(0);
  });
});
