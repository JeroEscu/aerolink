import { DataSource } from 'typeorm';
import { EstadoUsuario } from '../../src/common/enums/estado-usuario.enum';
import { TipoUsuario } from '../../src/common/enums/tipo-usuario.enum';
import { generarHash } from '../../src/common/seguridad/contrasenas';

export const CONTRASENA_PRUEBA = 'Clave#Segura1';

export interface OpcionesCuenta {
  tipo?: TipoUsuario;
  estado?: EstadoUsuario;
  eliminado?: boolean;
  intentosFallidos?: number;
  usuario?: string;
  correo?: string;
  contrasena?: string;
  /** Número de documento (solo clientes y administradores con registro completo). */
  dni?: string;
  /**
   * Siembra los datos personales. Por defecto `true` en clientes y `false` en
   * los demás; con `true` un administrador ACTIVO queda con registro completo.
   */
  datosPersonales?: boolean;
  /** Valor de `cliente.suscrito_noticias` (solo clientes); por defecto `false`. */
  suscrito?: boolean;
  /** Fecha de nacimiento AAAA-MM-DD (con datos personales); por defecto 1990-05-20. */
  fechaNacimiento?: string;
}

export interface CuentaCreada {
  id: string;
  usuario: string;
  correo: string;
  contrasena: string;
}

let contador = 0;
const hashes = new Map<string, string>();

async function hashDe(contrasena: string): Promise<string> {
  let hash = hashes.get(contrasena);
  if (!hash) {
    hash = await generarHash(contrasena);
    hashes.set(contrasena, hash);
  }
  return hash;
}

/**
 * Crea una cuenta de prueba por SQL parametrizado, con contraseña conocida.
 * - CLIENTE: datos personales completos (salvo `datosPersonales: false`) y fila en `cliente`.
 * - ADMINISTRADOR con datos personales: lugar CO/66/66682 y sin dirección de facturación.
 * - ADMINISTRADOR PENDIENTE_REGISTRO: usuario `adm_…` y sin datos personales.
 * - ROOT: usuario `root` por defecto.
 */
export async function crearCuenta(
  dataSource: DataSource,
  opciones: OpcionesCuenta = {},
): Promise<CuentaCreada> {
  contador += 1;
  const tipo = opciones.tipo ?? TipoUsuario.CLIENTE;
  const estado = opciones.estado ?? EstadoUsuario.ACTIVO;
  const contrasena = opciones.contrasena ?? CONTRASENA_PRUEBA;
  const usuario =
    opciones.usuario ??
    (tipo === TipoUsuario.ROOT
      ? 'root'
      : estado === EstadoUsuario.PENDIENTE_REGISTRO
        ? `adm_${String(contador).padStart(8, '0')}`
        : `usuario${contador}`);
  const correo = opciones.correo ?? `u${contador}@correo.co`;
  const hash = await hashDe(contrasena);

  const personales = opciones.datosPersonales ?? tipo === TipoUsuario.CLIENTE;
  const filas: { id_usuario: string }[] = await dataSource.query(
    `INSERT INTO usuario (tipo, usuario, correo, contrasena_hash, estado, eliminado,
                          intentos_fallidos, tipo_documento, dni, nombres, apellidos,
                          fecha_nacimiento, codigo_pais_nacimiento,
                          codigo_departamento_nacimiento, codigo_municipio_nacimiento,
                          direccion_facturacion, genero, fecha_aceptacion_datos)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
     RETURNING id_usuario`,
    [
      tipo,
      usuario,
      correo,
      hash,
      estado,
      opciones.eliminado ?? false,
      opciones.intentosFallidos ?? 0,
      personales || opciones.dni ? 'CEDULA_CIUDADANIA' : null,
      personales || opciones.dni
        ? (opciones.dni ?? String(10000000 + contador))
        : null,
      personales ? 'Ana' : null,
      personales ? 'Pérez' : null,
      personales ? (opciones.fechaNacimiento ?? '1990-05-20') : null,
      personales ? 'CO' : null,
      personales ? '66' : null,
      personales ? '66682' : null,
      personales && tipo === TipoUsuario.CLIENTE ? 'Calle 1 # 2-3' : null,
      personales ? 'FEMENINO' : null,
      personales ? new Date() : null,
    ],
  );
  const id = filas[0].id_usuario;
  if (tipo === TipoUsuario.CLIENTE) {
    await dataSource.query(
      `INSERT INTO cliente (id_cliente, suscrito_noticias) VALUES ($1, $2)`,
      [id, opciones.suscrito ?? false],
    );
  }
  return { id, usuario, correo, contrasena };
}

/**
 * Siembra un administrador PENDIENTE_REGISTRO (sin datos personales) con una
 * temporal conocida y un usuario provisional `adm_…`. La temporal que devuelve
 * en `contrasena` es la que sirve para iniciar sesión.
 */
export function crearAdministradorPendiente(
  dataSource: DataSource,
  opciones: Pick<OpcionesCuenta, 'correo' | 'usuario' | 'contrasena'> = {},
): Promise<CuentaCreada> {
  return crearCuenta(dataSource, {
    ...opciones,
    tipo: TipoUsuario.ADMINISTRADOR,
    estado: EstadoUsuario.PENDIENTE_REGISTRO,
    datosPersonales: false,
  });
}
