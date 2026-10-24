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

  describe('005: lugar de nacimiento y administrador sin dirección', () => {
    const contar = async (tabla: string): Promise<number> => {
      const filas: { n: string }[] = await dataSource.query(
        `SELECT count(*) AS n FROM ${tabla}`,
      );
      return Number(filas[0].n);
    };

    /** Cliente completo; `lugar` = [país, departamento, municipio]. */
    const clienteConLugar = (lugar: (string | null)[], direccion = 'Calle 1') =>
      dataSource.query(
        `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, tipo_documento, dni,
                              nombres, apellidos, fecha_nacimiento,
                              codigo_pais_nacimiento, codigo_departamento_nacimiento,
                              codigo_municipio_nacimiento, direccion_facturacion, genero,
                              fecha_aceptacion_datos)
         VALUES ('CLIENTE', 'cli', 'cli@correo.co', $1, 'CEDULA_CIUDADANIA', '123',
                 'Ana', 'Pérez', '1990-05-20', $2, $3, $4, $5, 'FEMENINO', now())`,
        [HASH, ...lugar, direccion],
      );

    it('los catálogos existen con RLS activado', async () => {
      for (const nombre of ['pais', 'departamento', 'municipio']) {
        const filas: { relrowsecurity: boolean }[] = await dataSource.query(
          `SELECT relrowsecurity FROM pg_class WHERE relname = $1`,
          [nombre],
        );
        expect(filas[0].relrowsecurity).toBe(true);
      }
    });

    it('siembra 249 países, 33 departamentos y los municipios de la DIVIPOLA', async () => {
      expect(await contar('pais')).toBe(249);
      expect(await contar('departamento')).toBe(33);
      expect(await contar('municipio')).toBe(1122);
      const co: unknown[] = await dataSource.query(
        `SELECT nombre FROM pais WHERE codigo = 'CO'`,
      );
      expect(co).toEqual([{ nombre: 'Colombia' }]);
      const deptos: { codigo: string }[] = await dataSource.query(
        `SELECT codigo FROM departamento WHERE codigo IN ('11', '66')`,
      );
      expect(deptos).toHaveLength(2);
      const mun: unknown[] = await dataSource.query(
        `SELECT codigo_departamento, nombre FROM municipio WHERE codigo = '66682'`,
      );
      expect(mun).toEqual([
        { codigo_departamento: '66', nombre: 'Santa Rosa de Cabal' },
      ]);
      const bogota: unknown[] = await dataSource.query(
        `SELECT nombre FROM municipio WHERE codigo = '11001'`,
      );
      expect(bogota).toEqual([{ nombre: 'Bogotá, D. C.' }]);
    });

    it('limpiarBase conserva los catálogos', async () => {
      await limpiarBase(dataSource);
      expect(await contar('pais')).toBe(249);
      expect(await contar('municipio')).toBe(1122);
    });

    it('el municipio debe empezar con el código de su departamento', async () => {
      await expect(
        dataSource.query(
          `INSERT INTO municipio (codigo, codigo_departamento, nombre) VALUES ('67001', '66', 'X')`,
        ),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('rechaza códigos con formato inválido', async () => {
      await expect(
        dataSource.query(
          `INSERT INTO pais (codigo, nombre) VALUES ('co', 'X')`,
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        dataSource.query(
          `INSERT INTO departamento (codigo, nombre) VALUES ('AB', 'X')`,
        ),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('la columna lugar_nacimiento ya no existe', async () => {
      const filas: unknown[] = await dataSource.query(
        `SELECT 1 FROM information_schema.columns
         WHERE table_name = 'usuario' AND column_name = 'lugar_nacimiento'`,
      );
      expect(filas).toHaveLength(0);
    });

    it('acepta un cliente de Colombia y uno extranjero', async () => {
      await clienteConLugar(['CO', '66', '66682']);
      await limpiarBase(dataSource);
      await clienteConLugar(['ES', null, null]);
    });

    it('rechaza un cliente sin país', async () => {
      await expect(clienteConLugar([null, null, null])).rejects.toMatchObject({
        code: '23514',
      });
    });

    it('rechaza Colombia sin departamento o sin municipio', async () => {
      await expect(clienteConLugar(['CO', null, null])).rejects.toMatchObject({
        code: '23514',
      });
      await expect(clienteConLugar(['CO', '66', null])).rejects.toMatchObject({
        code: '23514',
      });
    });

    it('rechaza un municipio de otro departamento', async () => {
      await expect(
        clienteConLugar(['CO', '05', '66682']),
      ).rejects.toMatchObject({ code: '23503' });
    });

    it('rechaza un país extranjero con departamento o municipio', async () => {
      await expect(clienteConLugar(['ES', '66', null])).rejects.toMatchObject({
        code: '23514',
      });
      await expect(
        clienteConLugar(['ES', '66', '66682']),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('rechaza un país que no existe en el catálogo', async () => {
      await expect(clienteConLugar(['ZZ', null, null])).rejects.toMatchObject({
        code: '23503',
      });
    });

    it('un administrador pendiente puede existir sin lugar', async () => {
      await insertar(
        'ADMINISTRADOR',
        'adm_ab12cd34',
        'adm@aerolink.test',
        'PENDIENTE_REGISTRO',
      );
    });

    it('rechaza un administrador con dirección de facturación', async () => {
      await expect(
        dataSource.query(
          `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, direccion_facturacion)
           VALUES ('ADMINISTRADOR', 'ana.p', 'ana@correo.co', $1, 'Calle 1')`,
          [HASH],
        ),
      ).rejects.toMatchObject({ code: '23514' });
    });

    it('la fábrica crea un administrador activo con lugar y sin dirección', async () => {
      const { id } = await crearCuenta(dataSource, {
        tipo: TipoUsuario.ADMINISTRADOR,
        datosPersonales: true,
      });
      const filas: unknown[] = await dataSource.query(
        `SELECT codigo_pais_nacimiento AS pais, codigo_municipio_nacimiento AS mun,
                direccion_facturacion AS dir FROM usuario WHERE id_usuario = $1`,
        [id],
      );
      expect(filas).toEqual([{ pais: 'CO', mun: '66682', dir: null }]);
    });
  });
});
