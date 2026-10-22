import { NestExpressApplication } from '@nestjs/platform-express';
import { DataSource } from 'typeorm';
import { TipoUsuario } from '../src/common/enums/tipo-usuario.enum';
import { crearAppE2e } from './utilidades/crear-app-e2e';
import { crearCuenta } from './utilidades/fabricas';
import { limpiarBase } from './utilidades/limpiar-base';

const INSERTAR = `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, estado)
                  VALUES ($1, $2, $3, $4, $5)`;
const HASH = '$argon2id$prueba';

describe('Migración y restricciones de usuario (e2e)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;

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

  const insertar = (
    tipo: string,
    usuario: string,
    correo: string,
    estado = 'ACTIVO',
  ) => dataSource.query(INSERTAR, [tipo, usuario, correo, HASH, estado]);

  it('la tabla usuario existe con RLS activado y valores por defecto', async () => {
    await insertar('ADMINISTRADOR', 'ana.p', 'ana@correo.co');
    const filas: Record<string, unknown>[] = await dataSource.query(
      `SELECT id_usuario, estado, intentos_fallidos, eliminado, fecha_creacion,
              fecha_aceptacion_datos FROM usuario`,
    );
    expect(filas).toHaveLength(1);
    expect(filas[0].id_usuario).toMatch(/^[0-9a-f-]{36}$/);
    expect(filas[0].estado).toBe('ACTIVO');
    expect(filas[0].intentos_fallidos).toBe(0);
    expect(filas[0].eliminado).toBe(false);
    expect(filas[0].fecha_creacion).toBeInstanceOf(Date);
    expect(filas[0].fecha_aceptacion_datos).toBeNull();

    const rls: { relrowsecurity: boolean }[] = await dataSource.query(
      `SELECT relrowsecurity FROM pg_class WHERE relname = $1`,
      ['usuario'],
    );
    expect(rls[0].relrowsecurity).toBe(true);
  });

  it('rechaza un usuario repetido aunque cambien las mayúsculas', async () => {
    await insertar('ADMINISTRADOR', 'ana.p', 'ana@correo.co');
    await expect(
      insertar('ADMINISTRADOR', 'ANA.P', 'otra@correo.co'),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('rechaza un correo repetido aunque cambien las mayúsculas', async () => {
    await insertar('ADMINISTRADOR', 'ana.p', 'ana@correo.co');
    await expect(
      insertar('ADMINISTRADOR', 'luis.q', 'ANA@Correo.CO'),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('rechaza un estado inválido', async () => {
    await expect(
      insertar('ADMINISTRADOR', 'ana.p', 'ana@correo.co', 'INEXISTENTE'),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('rechaza un tipo inválido', async () => {
    await expect(
      insertar('SUPERUSUARIO', 'ana.p', 'ana@correo.co'),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('rechaza intentos fallidos negativos', async () => {
    await expect(
      dataSource.query(
        `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, intentos_fallidos)
         VALUES ($1, $2, $3, $4, $5)`,
        ['ADMINISTRADOR', 'ana.p', 'ana@correo.co', HASH, -1],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('rechaza un segundo root', async () => {
    await insertar('ROOT', 'root', 'root@aerolink.test');
    await expect(
      insertar('ROOT', 'root2', 'root2@aerolink.test'),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('permite varios usuarios que no son root', async () => {
    await insertar('ADMINISTRADOR', 'ana.p', 'ana@correo.co');
    await insertar('ADMINISTRADOR', 'adm_ab12cd34', 'adm@aerolink.test');
    const total: { n: string }[] = await dataSource.query(
      `SELECT count(*) AS n FROM usuario`,
    );
    expect(total[0].n).toBe('2');
  });

  describe('002: cuentas de cliente', () => {
    const tabla = async (nombre: string) => {
      const filas: { relrowsecurity: boolean }[] = await dataSource.query(
        `SELECT relrowsecurity FROM pg_class WHERE relname = $1`,
        [nombre],
      );
      return filas[0];
    };

    it('las tablas nuevas existen con RLS activado', async () => {
      expect((await tabla('cliente')).relrowsecurity).toBe(true);
      expect((await tabla('recuperacion_contrasena')).relrowsecurity).toBe(
        true,
      );
    });

    it('rechaza un cliente sin datos personales completos', async () => {
      await expect(
        dataSource.query(
          `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash)
           VALUES ('CLIENTE', 'ana.p', 'ana@correo.co', $1)`,
          [HASH],
        ),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('un administrador puede existir sin datos personales', async () => {
      await insertar('ADMINISTRADOR', 'adm_ab12cd34', 'adm@aerolink.test');
    });

    it('rechaza un documento repetido entre clientes', async () => {
      await crearCuenta(dataSource, { dni: '12345678' });
      await expect(
        crearCuenta(dataSource, { dni: '12345678' }),
      ).rejects.toMatchObject({ code: '23505' });
    });

    it('acepta el mismo número con otro tipo de documento', async () => {
      await crearCuenta(dataSource, { dni: '12345678' });
      const otra = await crearCuenta(dataSource, { dni: '87654321' });
      await dataSource.query(
        `UPDATE usuario SET tipo_documento = 'PASAPORTE', dni = '12345678' WHERE id_usuario = $1`,
        [otra.id],
      );
    });

    it('acepta el mismo documento en un cliente y en un administrador', async () => {
      await crearCuenta(dataSource, { dni: '12345678' });
      await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        dni: '12345678',
      });
    });

    it('genero OTRO exige genero_otro y al revés', async () => {
      const { id } = await crearCuenta(dataSource);
      await expect(
        dataSource.query(
          `UPDATE usuario SET genero = 'OTRO' WHERE id_usuario = $1`,
          [id],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        dataSource.query(
          `UPDATE usuario SET genero_otro = 'Fluido' WHERE id_usuario = $1`,
          [id],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await dataSource.query(
        `UPDATE usuario SET genero = 'OTRO', genero_otro = 'Fluido' WHERE id_usuario = $1`,
        [id],
      );
    });

    it('rechaza un tipo de documento o un género inválidos', async () => {
      const { id } = await crearCuenta(dataSource);
      await expect(
        dataSource.query(
          `UPDATE usuario SET tipo_documento = 'LICENCIA' WHERE id_usuario = $1`,
          [id],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        dataSource.query(
          `UPDATE usuario SET genero = 'XYZ' WHERE id_usuario = $1`,
          [id],
        ),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('cliente y recuperacion_contrasena se borran en cascada con el usuario', async () => {
      const { id } = await crearCuenta(dataSource);
      await dataSource.query(
        `INSERT INTO recuperacion_contrasena (id_usuario, token_hash, fecha_expiracion)
         VALUES ($1, $2, now() + interval '1 hour')`,
        [id, 'a'.repeat(64)],
      );
      await dataSource.query(`DELETE FROM usuario WHERE id_usuario = $1`, [id]);
      const clientes: { n: string }[] = await dataSource.query(
        `SELECT count(*) AS n FROM cliente`,
      );
      const enlaces: { n: string }[] = await dataSource.query(
        `SELECT count(*) AS n FROM recuperacion_contrasena`,
      );
      expect(clientes[0].n).toBe('0');
      expect(enlaces[0].n).toBe('0');
    });

    it('suscrito_noticias es falso por defecto y el hash del enlace es único', async () => {
      const { id } = await crearCuenta(dataSource);
      const filas: { suscrito_noticias: boolean }[] = await dataSource.query(
        `SELECT suscrito_noticias FROM cliente WHERE id_cliente = $1`,
        [id],
      );
      expect(filas[0].suscrito_noticias).toBe(false);

      const insertarEnlace = () =>
        dataSource.query(
          `INSERT INTO recuperacion_contrasena (id_usuario, token_hash, fecha_expiracion)
           VALUES ($1, $2, now() + interval '1 hour')`,
          [id, 'b'.repeat(64)],
        );
      await insertarEnlace();
      await expect(insertarEnlace()).rejects.toMatchObject({ code: '23505' });
    });
  });
});
