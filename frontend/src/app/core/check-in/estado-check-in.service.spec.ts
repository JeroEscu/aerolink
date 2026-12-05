import { TestBed } from '@angular/core/testing';
import { resumenCheckin, viajeroCheckin } from './check-in-prueba';
import { EstadoCheckin } from './estado-check-in.service';

describe('EstadoCheckin', () => {
  let estado: EstadoCheckin;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [EstadoCheckin] });
    estado = TestBed.inject(EstadoCheckin);
  });

  it('abrir() deja el resumen, el token y los viajeros, en el paso 1', () => {
    estado.abrir(resumenCheckin());
    expect(estado.resumen()?.reserva.codigo).toBe('R000123');
    expect(estado.token()).toBe('token-1');
    expect(estado.viajeros()).toHaveLength(3);
    expect(estado.paso()).toBe(1);
    expect(estado.avisoVencido()).toBeNull();
  });

  it('alIniciar() guarda el token nuevo, las sillas y pasa al paso 2 solo con los iniciados', () => {
    estado.abrir(resumenCheckin());
    estado.alIniciar(
      {
        token: 'token-2',
        viajeros: [
          viajeroCheckin({ idTiquete: 't1', silla: '14C' }),
          viajeroCheckin({ idTiquete: 't2', nombre: 'Laura Gómez Ríos', silla: '22A' }),
          viajeroCheckin({ idTiquete: 't3', estado: 'HECHO', silla: '12B' }),
        ],
      },
      ['t1', 't2'],
    );
    expect(estado.token()).toBe('token-2');
    expect(estado.paso()).toBe(2);
    expect(estado.viajerosIniciados().map((v) => v.silla)).toEqual(['14C', '22A']);
  });

  it('alConfirmar() pasa al paso 3 con el token y los viajeros nuevos', () => {
    estado.abrir(resumenCheckin());
    estado.alConfirmar({ token: 'token-3', viajeros: [viajeroCheckin({ estado: 'HECHO' })] });
    expect(estado.paso()).toBe(3);
    expect(estado.token()).toBe('token-3');
    expect(estado.viajeros()[0].estado).toBe('HECHO');
  });

  it('alCambiarSilla() reemplaza el token y la fila del viajero', () => {
    estado.abrir(resumenCheckin());
    estado.alCambiarSilla(
      'token-9',
      viajeroCheckin({ idTiquete: 't2', silla: '18D', cambioSillaUsado: true }),
    );
    expect(estado.token()).toBe('token-9');
    const laura = estado.viajeros().find((v) => v.idTiquete === 't2')!;
    expect(laura.silla).toBe('18D');
    expect(laura.cambioSillaUsado).toBe(true);
    expect(estado.viajeros().find((v) => v.idTiquete === 't1')?.silla).toBeNull();
  });

  it('vencer() borra el check-in en curso y deja el aviso', () => {
    estado.abrir(resumenCheckin());
    estado.vencer('Tu check-in se venció. Busca tu reserva otra vez.');
    expect(estado.resumen()).toBeNull();
    expect(estado.token()).toBeNull();
    expect(estado.viajeros()).toEqual([]);
    expect(estado.avisoVencido()).toBe('Tu check-in se venció. Busca tu reserva otra vez.');
  });

  it('abrir() de nuevo limpia el aviso de vencido', () => {
    estado.vencer('x');
    estado.abrir(resumenCheckin());
    expect(estado.avisoVencido()).toBeNull();
  });

  it('el aviso del paso se borra al avanzar, al abrir y al reiniciar', () => {
    estado.abrir(resumenCheckin());
    estado.avisoPaso.set({ tipo: 'error', texto: 'x' });
    estado.alIniciar({ token: 't', viajeros: [] }, []);
    expect(estado.avisoPaso()).toBeNull();
    estado.avisoPaso.set({ tipo: 'error', texto: 'x' });
    estado.alConfirmar({ token: 't', viajeros: [] });
    expect(estado.avisoPaso()).toBeNull();
    estado.avisoPaso.set({ tipo: 'error', texto: 'x' });
    estado.abrir(resumenCheckin());
    expect(estado.avisoPaso()).toBeNull();
    estado.avisoPaso.set({ tipo: 'error', texto: 'x' });
    estado.reiniciar();
    expect(estado.avisoPaso()).toBeNull();
  });

  it('el token solo está en memoria: nada se escribe en localStorage', () => {
    localStorage.clear();
    estado.abrir(resumenCheckin());
    estado.alIniciar({ token: 'secreto', viajeros: [] }, []);
    expect(localStorage.length).toBe(0);
  });

  it('volverAlPaso1() conserva el resumen, el token y las sillas, y vacía iniciados y aviso', () => {
    estado.abrir(resumenCheckin());
    estado.alIniciar(
      { token: 'token-2', viajeros: [viajeroCheckin({ idTiquete: 't1', silla: '14C' })] },
      ['t1'],
    );
    estado.avisoPaso.set({ tipo: 'error', texto: 'x' });
    estado.volverAlPaso1();
    expect(estado.paso()).toBe(1);
    expect(estado.iniciados()).toEqual([]);
    expect(estado.avisoPaso()).toBeNull();
    expect(estado.resumen()?.reserva.codigo).toBe('R000123');
    expect(estado.token()).toBe('token-2');
    expect(estado.viajeros()[0].silla).toBe('14C');
  });

  it('el borrador se vacía al abrir, reiniciar y vencer', () => {
    const lleno = { t1: { documento: '123', correo: 'a@b.co' } };
    estado.borrador.set(lleno);
    estado.abrir(resumenCheckin());
    expect(estado.borrador()).toEqual({});
    estado.borrador.set(lleno);
    estado.reiniciar();
    expect(estado.borrador()).toEqual({});
    estado.borrador.set(lleno);
    estado.vencer('x');
    expect(estado.borrador()).toEqual({});
  });
});
