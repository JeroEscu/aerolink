import { esContrasenaValida } from '../validaciones/contrasena';
import { esUsuarioReservado, esUsuarioValido } from '../validaciones/usuario';
import {
  generarContrasenaTemporal,
  generarUsuarioProvisional,
} from './credenciales-temporales';

describe('generarContrasenaTemporal (HU-6.8)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('en 10 000 iteraciones: 16 caracteres, las cuatro clases, válida y sin repetidos', () => {
    const vistas = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const clave = generarContrasenaTemporal();
      expect(clave).toHaveLength(16);
      expect(clave).toMatch(/[A-Z]/);
      expect(clave).toMatch(/[a-z]/);
      expect(clave).toMatch(/[0-9]/);
      expect(clave).toMatch(/[^A-Za-z0-9]/);
      expect(clave).not.toMatch(/[0OolI1\s]/);
      // Nada que se escape en HTML ni se copie mal desde un correo.
      expect(clave).not.toMatch(/[&<>"'`\\]/);
      expect(clave).toMatch(/^[A-Za-z0-9!#$%*+\-=?@_]{16}$/);
      expect(esContrasenaValida(clave)).toBe(true);
      vistas.add(clave);
    }
    expect(vistas.size).toBe(10_000);
  });

  it('no usa Math.random', () => {
    const espia = jest.spyOn(Math, 'random');
    generarContrasenaTemporal();
    generarUsuarioProvisional();
    expect(espia).not.toHaveBeenCalled();
  });
});

describe('generarUsuarioProvisional', () => {
  it('tiene el formato adm_ más 8 caracteres [a-z0-9] y es reservado', () => {
    for (let i = 0; i < 1000; i++) {
      const usuario = generarUsuarioProvisional();
      expect(usuario).toMatch(/^adm_[a-z0-9]{8}$/);
      // Un usuario elegido por la persona no puede empezar por adm_.
      expect(esUsuarioValido(usuario)).toBe(true);
      expect(esUsuarioReservado(usuario)).toBe(true);
    }
  });
});
