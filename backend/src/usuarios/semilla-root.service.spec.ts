import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Repository } from 'typeorm';
import { EstadoUsuario } from '../common/enums/estado-usuario.enum';
import { TipoUsuario } from '../common/enums/tipo-usuario.enum';
import { Usuario } from './entities/usuario.entity';
import { SemillaRootService } from './semilla-root.service';

const CONTRASENA = 'Secreta#Prueba9';

function crear(
  variables: Record<string, string> = {},
  existentes: Partial<Usuario>[] = [],
) {
  const valores: Record<string, string> = {
    ROOT_USUARIO: 'Root',
    ROOT_CORREO: 'Root@Aerolink.Test',
    ROOT_PASSWORD_INICIAL: CONTRASENA,
    ...variables,
  };
  const save = jest.fn<Promise<void>, [Usuario]>().mockResolvedValue(undefined);
  const repo = {
    find: jest.fn().mockResolvedValue(existentes),
    create: jest.fn((d: Partial<Usuario>) => d),
    save,
    update: jest.fn().mockResolvedValue(undefined),
  };
  const config = {
    getOrThrow: (k: string) => valores[k],
  } as unknown as ConfigService;
  const servicio = new SemillaRootService(
    repo as unknown as Repository<Usuario>,
    config,
  );
  return { servicio, repo };
}

describe('SemillaRootService', () => {
  let escrito: string[];

  beforeEach(() => {
    escrito = [];
    const guardar = (...args: unknown[]) => {
      escrito.push(args.map(String).join(' '));
    };
    jest.spyOn(Logger.prototype, 'log').mockImplementation(guardar);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(guardar);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(guardar);
  });
  afterEach(() => jest.restoreAllMocks());

  it('crea a root ACTIVO en minúsculas con hash argon2id', async () => {
    const { servicio, repo } = crear();
    await servicio.sembrar();
    expect(repo.save).toHaveBeenCalledTimes(1);
    const guardado = repo.save.mock.calls[0][0];
    expect(guardado).toMatchObject({
      tipo: TipoUsuario.ROOT,
      usuario: 'root',
      correo: 'root@aerolink.test',
      estado: EstadoUsuario.ACTIVO,
    });
    expect(guardado.contrasenaHash.startsWith('$argon2id$')).toBe(true);
  });

  it('si root existe, solo sincroniza usuario y correo y no toca la contraseña', async () => {
    const { servicio, repo } = crear(
      { ROOT_USUARIO: 'superroot', ROOT_PASSWORD_INICIAL: 'Otra#Distinta1' },
      [
        {
          idUsuario: 'id-1',
          tipo: TipoUsuario.ROOT,
          usuario: 'root',
          correo: 'root@aerolink.test',
        },
      ],
    );
    await servicio.sembrar();
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.update).toHaveBeenCalledWith('id-1', {
      usuario: 'superroot',
      correo: 'root@aerolink.test',
    });
  });

  it('si root ya coincide, no escribe nada', async () => {
    const { servicio, repo } = crear({}, [
      {
        idUsuario: 'id-1',
        tipo: TipoUsuario.ROOT,
        usuario: 'root',
        correo: 'root@aerolink.test',
      },
    ]);
    await servicio.sembrar();
    expect(repo.save).not.toHaveBeenCalled();
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('rechaza un ROOT_USUARIO inválido y lo dice', async () => {
    const { servicio, repo } = crear({ ROOT_USUARIO: 'a b' });
    await expect(servicio.sembrar()).rejects.toThrow(
      'El usuario de root (ROOT_USUARIO) no es válido',
    );
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('rechaza un reservado distinto de root', async () => {
    const { servicio } = crear({ ROOT_USUARIO: 'adm_12345678' });
    await expect(servicio.sembrar()).rejects.toThrow('ROOT_USUARIO');
  });

  it('acepta root como usuario', async () => {
    const { servicio, repo } = crear({ ROOT_USUARIO: 'root' });
    await servicio.sembrar();
    expect(repo.save).toHaveBeenCalled();
  });

  it('rechaza un ROOT_CORREO inválido', async () => {
    const { servicio } = crear({ ROOT_CORREO: 'no-es-correo' });
    await expect(servicio.sembrar()).rejects.toThrow('ROOT_CORREO');
  });

  it('rechaza una contraseña inválida aunque root ya exista', async () => {
    const { servicio } = crear({ ROOT_PASSWORD_INICIAL: 'debil' }, [
      {
        idUsuario: 'id-1',
        tipo: TipoUsuario.ROOT,
        usuario: 'root',
        correo: 'root@aerolink.test',
      },
    ]);
    await expect(servicio.sembrar()).rejects.toThrow('ROOT_PASSWORD_INICIAL');
  });

  it('falla si otra cuenta usa el usuario', async () => {
    const { servicio } = crear({}, [
      {
        idUsuario: 'x',
        tipo: TipoUsuario.CLIENTE,
        usuario: 'root',
        correo: 'otro@x.co',
      },
    ]);
    await expect(servicio.sembrar()).rejects.toThrow(
      'ROOT_USUARIO) ya lo usa otra cuenta',
    );
  });

  it('falla si otra cuenta usa el correo', async () => {
    const { servicio } = crear({}, [
      {
        idUsuario: 'x',
        tipo: TipoUsuario.CLIENTE,
        usuario: 'ana.p',
        correo: 'root@aerolink.test',
      },
    ]);
    await expect(servicio.sembrar()).rejects.toThrow(
      'ROOT_CORREO) ya lo usa otra cuenta',
    );
  });

  it('si la tabla no existe, indica db:preparar', async () => {
    const { servicio, repo } = crear();
    repo.find.mockRejectedValue(
      Object.assign(new Error('x'), { code: '42P01' }),
    );
    await expect(servicio.sembrar()).rejects.toThrow('npm run db:preparar');
  });

  it('ni los errores ni el log contienen la contraseña ni el hash', async () => {
    const mensajes: string[] = [];
    const casos: [Record<string, string>, Partial<Usuario>[]][] = [
      [{}, []],
      [{ ROOT_USUARIO: 'a b' }, []],
      [{ ROOT_CORREO: 'malo' }, []],
      [{ ROOT_PASSWORD_INICIAL: 'Debil1' }, []],
      [{}, [{ tipo: TipoUsuario.CLIENTE, usuario: 'root', correo: 'z@z.co' }]],
    ];
    let hash = '';
    for (const [vars, existentes] of casos) {
      const { servicio, repo } = crear(vars, existentes);
      try {
        await servicio.sembrar();
        hash = repo.save.mock.calls[0][0].contrasenaHash;
      } catch (e) {
        mensajes.push((e as Error).message);
      }
    }
    const todo = [...mensajes, ...escrito].join('\n');
    expect(todo).not.toContain(CONTRASENA);
    expect(todo).not.toContain('Debil1');
    expect(hash).not.toBe('');
    expect(todo).not.toContain(hash);
    expect(todo).not.toContain('argon2');
  });
});
