import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { resumenCheckin, viajeroCheckin } from '../../../core/check-in/check-in-prueba';
import { ResumenCheckin } from '../../../core/check-in/check-in.modelos';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { PasoViajeros } from './paso-viajeros';

function errorApi(
  estado: number,
  codigo: string,
  mensaje: string,
  errores?: { campo: string; mensaje: string }[],
): HttpErrorResponse {
  return new HttpErrorResponse({
    status: estado,
    error: {
      estadoHttp: estado,
      codigo,
      mensaje,
      errores,
      ruta: '/api/check-in/iniciar',
      fecha: '',
    },
  });
}

describe('PasoViajeros', () => {
  const iniciar = vi.fn();
  const descargarPasabordo = vi.fn();
  let estado: EstadoCheckin;
  let fixture: ReturnType<typeof TestBed.createComponent<PasoViajeros>>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const casillas = () =>
    Array.from(el().querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
  const boton = () => el().querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const campo = (id: string) => el().querySelector<HTMLInputElement>(`#${id}`)!;

  async function asentar(): Promise<void> {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  }

  async function montar(parcial: Partial<ResumenCheckin> = {}): Promise<void> {
    estado.abrir(resumenCheckin(parcial));
    fixture = TestBed.createComponent(PasoViajeros);
    await asentar();
  }

  async function escribir(id: string, valor: string): Promise<void> {
    campo(id).value = valor;
    campo(id).dispatchEvent(new Event('input'));
    await asentar();
  }

  async function marcar(i: number): Promise<void> {
    casillas()[i].click();
    await asentar();
  }

  beforeEach(() => {
    iniciar.mockReset();
    descargarPasabordo.mockReset();
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        EstadoCheckin,
        { provide: CheckInApiService, useValue: { iniciar, descargarPasabordo } },
      ],
    });
    estado = TestBed.inject(EstadoCheckin);
  });

  it('lista un recuadro sin marcar por viajero elegible, solo con el nombre, y el hecho con su silla', async () => {
    await montar();
    expect(casillas()).toHaveLength(2);
    expect(casillas().every((c) => !c.checked)).toBe(true);
    expect(texto()).toContain('Camila Restrepo Gil');
    expect(texto()).toContain('Laura Gómez Ríos');
    expect(el().querySelector('input[type="text"], input[type="email"]')).toBeNull();
    expect(texto()).toContain('Andrés Felipe Restrepo Gil');
    expect(texto()).toContain('Check-in hecho');
    expect(texto()).toContain('12B');
    expect(texto()).toContain('Descargar pasabordo');
  });

  it('«Iniciar check-in» está deshabilitado hasta marcar a alguien, con su ayuda', async () => {
    await montar();
    expect(boton().disabled).toBe(true);
    expect(texto()).toContain('Marca al menos un viajero para iniciar.');
    expect(texto()).toContain(
      'Marca uno, varios o todos los viajeros. Si uno falla, no se confirma ninguno.',
    );
    await marcar(0);
    expect(boton().disabled).toBe(false);
    expect(texto()).not.toContain('Marca al menos un viajero para iniciar.');
  });

  it('al marcar a un viajero se despliega su bloque con documento y correo; al desmarcar se oculta', async () => {
    await montar();
    expect(campo('documento-t1')).toBeNull();
    await marcar(0);
    expect(el().querySelector('label[for="documento-t1"]')?.textContent).toContain(
      'Número de documento',
    );
    expect(el().querySelector('label[for="correo-t1"]')?.textContent).toContain(
      'Correo para recibir el pasabordo',
    );
    expect(campo('documento-t2')).toBeNull();
    await marcar(0);
    expect(campo('documento-t1')).toBeNull();
  });

  it('con un bloque vacío o un correo inválido muestra el error junto al campo y no llama a la API', async () => {
    await montar();
    await marcar(0);
    await escribir('correo-t1', 'camila.restrepo');
    boton().click();
    await asentar();
    expect(iniciar).not.toHaveBeenCalled();
    expect(texto()).toContain('Ingresa el número de documento.');
    expect(texto()).toContain('Ingresa un correo válido, por ejemplo nombre@correo.com.');
    expect(document.activeElement).toBe(campo('documento-t1'));
  });

  it('envía solo los marcados, con el documento normalizado y el correo recortado, y pasa al paso 2', async () => {
    iniciar.mockResolvedValue({
      token: 'token-2',
      viajeros: [
        viajeroCheckin({ idTiquete: 't1', silla: '14C' }),
        viajeroCheckin({ idTiquete: 't2', nombre: 'Laura Gómez Ríos', silla: '22A' }),
        viajeroCheckin({ idTiquete: 't3', estado: 'HECHO', silla: '12B' }),
      ],
    });
    await montar();
    await marcar(0);
    await marcar(1);
    await escribir('documento-t1', ' 1088-000001 ');
    await escribir('correo-t1', ' camila@correo.co ');
    await escribir('documento-t2', '1088000002');
    await escribir('correo-t2', 'laura@correo.co');
    boton().click();
    await asentar();
    expect(iniciar).toHaveBeenCalledWith('token-1', [
      { idTiquete: 't1', documento: '1088000001', correo: 'camila@correo.co' },
      { idTiquete: 't2', documento: '1088000002', correo: 'laura@correo.co' },
    ]);
    expect(estado.paso()).toBe(2);
    expect(estado.token()).toBe('token-2');
    expect(estado.iniciados()).toEqual(['t1', 't2']);
  });

  it('al volver del paso 2 al 1 conserva los viajeros marcados con su documento y correo', async () => {
    iniciar.mockResolvedValue({
      token: 'token-2',
      viajeros: [
        viajeroCheckin({ idTiquete: 't1', silla: '14C' }),
        viajeroCheckin({ idTiquete: 't2', nombre: 'Laura Gómez Ríos', silla: '22A' }),
        viajeroCheckin({ idTiquete: 't3', estado: 'HECHO', silla: '12B' }),
      ],
    });
    await montar();
    await marcar(0);
    await escribir('documento-t1', '1088-000001');
    await escribir('correo-t1', 'camila@correo.co');
    boton().click();
    await asentar();
    expect(estado.paso()).toBe(2);

    estado.volverAlPaso1();
    fixture.destroy();
    fixture = TestBed.createComponent(PasoViajeros);
    await asentar();

    expect(casillas().map((c) => c.checked)).toEqual([true, false]);
    expect(campo('documento-t1').value).toBe('1088000001');
    expect(campo('correo-t1').value).toBe('camila@correo.co');
    expect(campo('documento-t2')).toBeNull();
  });

  it('mientras verifica bloquea el botón con «Verificando los datos…»', async () => {
    let resolver!: (v: unknown) => void;
    iniciar.mockReturnValue(new Promise((r) => (resolver = r)));
    await montar();
    await marcar(0);
    await escribir('documento-t1', '1088000001');
    await escribir('correo-t1', 'camila@correo.co');
    boton().click();
    await asentar();
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toContain('Verificando los datos…');
    resolver({ token: 't', viajeros: [] });
    await asentar();
  });

  it('DATOS_NO_COINCIDEN: el mensaje va arriba y en el bloque del viajero que falló, sin cambiar de paso', async () => {
    const mensaje = 'Los datos de Laura Gómez Ríos no coinciden con los de la reserva';
    iniciar.mockRejectedValue(
      errorApi(400, 'DATOS_NO_COINCIDEN', mensaje, [{ campo: 'bloques.1', mensaje }]),
    );
    await montar();
    await marcar(0);
    await marcar(1);
    await escribir('documento-t1', '1088000001');
    await escribir('correo-t1', 'camila@correo.co');
    await escribir('documento-t2', '1033726810');
    await escribir('correo-t2', 'laura@correo.co');
    boton().click();
    await asentar();
    expect(estado.paso()).toBe(1);
    expect(estado.avisoPaso()).toMatchObject({ tipo: 'error', texto: mensaje });
    const error = el().querySelector('#error-bloque-t2')!;
    expect(error.textContent).toContain(mensaje);
    expect(el().querySelector('#error-bloque-t1')).toBeNull();
    expect(campo('documento-t2').getAttribute('aria-describedby')).toContain('error-bloque-t2');
    expect(document.activeElement).toBe(campo('documento-t2'));
    // Lo escrito se conserva para corregirlo.
    expect(campo('documento-t2').value).toBe('1033726810');
  });

  it('CHECKIN_NO_DISPONIBLE con su bloque: muestra el motivo en el viajero', async () => {
    const mensaje = 'Camila Restrepo Gil ya hizo el check-in.';
    iniciar.mockRejectedValue(
      errorApi(409, 'CHECKIN_NO_DISPONIBLE', mensaje, [{ campo: 'bloques.0', mensaje }]),
    );
    await montar();
    await marcar(0);
    await escribir('documento-t1', '1088000001');
    await escribir('correo-t1', 'camila@correo.co');
    boton().click();
    await asentar();
    expect(el().querySelector('#error-bloque-t1')?.textContent).toContain(mensaje);
    expect(estado.avisoPaso()?.texto).toBe(mensaje);
  });

  it('CHECKIN_VENCIDO: borra el check-in en curso y avisa para volver a empezar', async () => {
    iniciar.mockRejectedValue(
      errorApi(409, 'CHECKIN_VENCIDO', 'Tu check-in se venció. Busca tu reserva otra vez.'),
    );
    await montar();
    await marcar(0);
    await escribir('documento-t1', '1088000001');
    await escribir('correo-t1', 'camila@correo.co');
    boton().click();
    await asentar();
    expect(estado.resumen()).toBeNull();
    expect(estado.avisoVencido()).toBe('Tu check-in se venció. Busca tu reserva otra vez.');
  });

  it('SIN_SILLAS, 429 o un error de red: aviso arriba y el botón se puede volver a pulsar', async () => {
    iniciar.mockRejectedValue(
      errorApi(409, 'SIN_SILLAS', 'No hay sillas disponibles en esta clase.'),
    );
    await montar();
    await marcar(0);
    await escribir('documento-t1', '1088000001');
    await escribir('correo-t1', 'camila@correo.co');
    boton().click();
    await asentar();
    expect(estado.avisoPaso()?.texto).toBe('No hay sillas disponibles en esta clase.');
    expect(boton().disabled).toBe(false);
  });

  it('identificado: el bloque del cliente viene marcado, escrito y con el chip «Tú»; los demás en blanco', async () => {
    await montar({
      modalidad: 'IDENTIFICADO',
      autocompletar: { idTiquete: 't1', documento: '1088000001', correo: 'camila@correo.co' },
    });
    expect(casillas()[0].checked).toBe(true);
    expect(casillas()[1].checked).toBe(false);
    expect(campo('documento-t1').value).toBe('1088000001');
    expect(campo('correo-t1').value).toBe('camila@correo.co');
    expect(campo('documento-t2')).toBeNull();
    expect(texto()).toContain('Tú');
    expect(el().querySelectorAll('.viajero__tu')).toHaveLength(1);
    expect(boton().disabled).toBe(false);
  });

  it('sin autocompletar (rápido) no hay chip «Tú» ni campos escritos', async () => {
    await montar();
    expect(el().querySelector('.viajero__tu')).toBeNull();
  });

  it('un viajero no elegible va deshabilitado con su motivo visible', async () => {
    await montar({
      viajeros: [
        viajeroCheckin({
          idTiquete: 't9',
          nombre: 'Mateo Gómez',
          estado: 'NO_ELEGIBLE',
          motivo: 'Mateo Gómez ya hizo el check-in en otra reserva.',
        }),
        viajeroCheckin({ idTiquete: 't1' }),
      ],
    });
    const bloqueada = el().querySelector('.viajero--bloqueado')!;
    expect(bloqueada.querySelector<HTMLInputElement>('input[type="checkbox"]')?.disabled).toBe(
      true,
    );
    expect(bloqueada.textContent).toContain('Mateo Gómez ya hizo el check-in en otra reserva.');
    expect(bloqueada.querySelector('input')?.getAttribute('aria-describedby')).toBe('motivo-t9');
  });

  it('«Descargar pasabordo» de un viajero hecho pide el PDF con el token vigente, para cualquiera (aclaración 2)', async () => {
    const blob = new Blob(['%PDF']);
    descargarPasabordo.mockResolvedValue(blob);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    await montar();
    const descargar = Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Descargar pasabordo'),
    )!;
    expect(descargar.getAttribute('aria-label')).toBe(
      'Descargar pasabordo de Andrés Felipe Restrepo Gil',
    );
    descargar.click();
    await asentar();
    expect(descargarPasabordo).toHaveBeenCalledWith('token-1', 't3');
    vi.restoreAllMocks();
  });

  it('el token no se guarda en el navegador', async () => {
    await montar();
    expect(localStorage.length).toBe(0);
  });
});
