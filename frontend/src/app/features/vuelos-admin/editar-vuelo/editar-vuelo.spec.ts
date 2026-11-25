import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { vi } from 'vitest';
import {
  CalculoVuelo,
  DatosEditados,
  HoraVuelo,
  ModoEdicion,
  VueloEdicion,
  VueloEditado,
} from '../../../core/modelos/vuelo';
import { rangoFechasVuelo } from '../../../core/vuelos/horizonte';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { EditarVuelo, normalizarPuerta } from './editar-vuelo';

/** Día relativo a hoy en Colombia: el calendario solo admite de hoy a hoy + 365. */
function dia(n: number): { iso: string; dmy: string; fecha: Date } {
  const { min } = rangoFechasVuelo();
  const d = new Date(min.getFullYear(), min.getMonth(), min.getDate() + n);
  const dos = (x: number) => String(x).padStart(2, '0');
  return {
    iso: `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`,
    dmy: `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()}`,
    fecha: d,
  };
}
const F = dia(10);

const hora = (fecha: string, h: string, ciudad: string, instante: string): HoraVuelo => ({
  instante,
  fecha,
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

const salida = hora(F.dmy, '07:00', 'Pereira', `${F.iso}T12:00:00.000Z`);
const llegada = hora(F.dmy, '07:45', 'Bogotá', `${F.iso}T12:45:00.000Z`);

function vueloBase(modo: ModoEdicion = 'DATOS', parcial: Partial<VueloEdicion> = {}): VueloEdicion {
  return {
    codigo: 1011,
    estado: 'PROGRAMADO',
    tipo: 'NACIONAL',
    idOrigen: 'c-per',
    origen: 'Pereira',
    idDestino: 'c-bog',
    destino: 'Bogotá',
    fecha: F.iso,
    hora: '07:00',
    salida,
    llegada,
    duracionMinutos: 45,
    costoEconomica: 210000,
    costoPrimera: 480000,
    puerta: null,
    imagenUrl: 'http://localhost/recursos/vuelo-por-defecto.svg',
    tieneImagen: false,
    version: 3,
    modo,
    ...parcial,
  };
}

const datos = (parcial: Partial<DatosEditados> = {}): DatosEditados => ({
  salida,
  llegada,
  costoEconomica: 210000,
  costoPrimera: 480000,
  puerta: null,
  imagenUrl: 'http://localhost/a.svg',
  ...parcial,
});

function editado(parcial: Partial<VueloEditado> = {}): VueloEditado {
  return {
    codigo: 1011,
    origen: 'Pereira',
    destino: 'Bogotá',
    version: 4,
    duracionMinutos: 45,
    antes: datos(),
    ahora: datos({ costoEconomica: 220000, puerta: 'A3' }),
    imagenOmitida: false,
    ...parcial,
  };
}

function error(estado: number, codigo: string, mensaje: string, errores: object[] = []) {
  return new HttpErrorResponse({
    status: estado,
    error: { estadoHttp: estado, codigo, mensaje, errores },
  });
}

describe('normalizarPuerta', () => {
  it('recorta y pasa a mayúsculas; vacía queda vacía', () => {
    expect(normalizarPuerta(' a3 ')).toBe('A3');
    expect(normalizarPuerta('   ')).toBe('');
  });
});

describe('EditarVuelo', () => {
  let fixture: ComponentFixture<EditarVuelo>;
  const obtenerParaEditar = vi.fn();
  const editar = vi.fn();
  const calcular = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const boton = (t: string) =>
    Array.from(el().querySelectorAll<HTMLButtonElement | HTMLAnchorElement>('button, a')).find(
      (b) => b.textContent?.includes(t),
    );
  const formulario = () =>
    (
      fixture.componentInstance as unknown as {
        formulario: { patchValue(v: object): void; controls: Record<string, { value: unknown }> };
      }
    ).formulario;

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function crear(vuelo: VueloEdicion | Error, foco: string | null = null): Promise<void> {
    obtenerParaEditar.mockReset();
    if (vuelo instanceof Error || vuelo instanceof HttpErrorResponse) {
      obtenerParaEditar.mockRejectedValue(vuelo);
    } else {
      obtenerParaEditar.mockResolvedValue(vuelo);
    }
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: VuelosApiService,
          useValue: { obtenerParaEditar, editar, calcular },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: { get: () => '1011' },
              queryParamMap: { get: (k: string) => (k === 'foco' ? foco : null) },
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(EditarVuelo);
    await asentar();
  }

  beforeEach(() => {
    editar.mockReset();
    calcular.mockReset();
  });

  const guardar = () => q<HTMLButtonElement>('button[type="submit"]');

  it('DATOS (HU10-V1): campos editables, origen y destino bloqueados, guardar inactivo sin cambios', async () => {
    await crear(vueloBase());
    expect(q('h1')?.textContent).toContain('Editar vuelo 1011');
    expect(texto()).toContain('PROGRAMADO');
    expect(texto()).toContain('Pereira → Bogotá · Nacional');
    expect(texto()).toContain('Este vuelo no tiene ventas ni reservas vigentes');
    expect(texto()).toContain('El origen y el destino no se pueden cambiar.');
    expect(q<HTMLInputElement>('#fecha')?.value).toBe(F.dmy);
    expect(q<HTMLInputElement>('#hora')?.value).toBe('07:00');
    expect(q<HTMLInputElement>('#costo-economica')?.value).toBe('210.000');
    expect(q<HTMLInputElement>('#puerta')?.placeholder).toBe('Por asignar');
    expect(q('.editar__tarjeta')?.textContent).toContain('45 min');
    expect(guardar()?.disabled).toBe(true);
  });

  it('E1: en DATOS los costos llevan «$» y «COP» y la etiqueta dice «, en COP»', async () => {
    await crear(vueloBase());
    for (const id of ['costo-economica', 'costo-primera']) {
      const campo = q(`#${id}`)?.closest('mat-form-field');
      expect(campo?.querySelector('.prefijo')?.textContent?.trim()).toBe('$');
      expect(campo?.querySelector('.sufijo')?.textContent?.trim()).toBe('COP');
      expect(q(`label[for="${id}"] .solo-lectores`)?.textContent).toBe(', en COP');
    }
  });

  it('E1: con costos bloqueados se ven como «$210.000 COP» y la etiqueta dice «, en COP»', async () => {
    await crear(vueloBase('PUERTA'));
    const economica = q('p.bloqueado[aria-labelledby="costo-economica-etiqueta"]');
    expect(economica?.textContent?.replace(/\s+/g, ' ')).toContain('$210.000 COP');
    expect(q('p.bloqueado[aria-labelledby="costo-primera-etiqueta"]')?.textContent).toContain(
      '$480.000 COP',
    );
    expect(q('#costo-economica-etiqueta .solo-lectores')?.textContent).toBe(', en COP');
  });

  it('un cambio activa «Guardar cambios» y volver al valor guardado lo inactiva', async () => {
    await crear(vueloBase());
    formulario().patchValue({ costoEconomica: '220.000' });
    await asentar();
    expect(guardar()?.disabled).toBe(false);
    formulario().patchValue({ costoEconomica: '210.000' });
    await asentar();
    expect(guardar()?.disabled).toBe(true);
  });

  it('puerta: se escribe en mayúsculas y vaciarla vuelve a «Por asignar»', async () => {
    await crear(vueloBase('DATOS', { puerta: 'A3' }));
    const entrada = q<HTMLInputElement>('#puerta') as HTMLInputElement;
    expect(entrada.value).toBe('A3');
    entrada.value = 'b12';
    entrada.dispatchEvent(new Event('input'));
    await asentar();
    expect(entrada.value).toBe('B12');

    editar.mockResolvedValue(editado());
    formulario().patchValue({ puerta: '' });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(editar.mock.calls[0][1].puerta).toBe('');
  });

  it('puerta con formato no válido en modo PUERTA: no llama a la API y muestra el mensaje', async () => {
    await crear(vueloBase('PUERTA'));
    formulario().patchValue({ puerta: 'B 12-A' });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(editar).not.toHaveBeenCalled();
    expect(texto()).toContain('La puerta debe tener de 1 a 10 caracteres');
    expect(texto()).toContain('Revisa el campo marcado');
  });

  it('HU10-V6: con errores del navegador igual se envía y se muestran a la vez los del servidor', async () => {
    await crear(vueloBase());
    const anticipacion = 'La salida debe ser al menos 3 horas después de ahora.';
    const primera = 'El costo de primera clase no puede ser menor que el de económica.';
    editar.mockRejectedValue(
      error(400, 'VALIDACION', 'Datos no válidos.', [
        { campo: 'fecha', mensaje: anticipacion },
        { campo: 'hora', mensaje: anticipacion },
        { campo: 'costoPrimera', mensaje: primera },
        { campo: 'puerta', mensaje: 'La puerta debe tener de 1 a 10 caracteres.' },
      ]),
    );
    formulario().patchValue({
      costoEconomica: '480.000',
      costoPrimera: '210.000',
      puerta: 'B 12-A',
    });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(editar).toHaveBeenCalledTimes(1);
    expect(texto()).toContain('Revisa los 4 campos marcados');
    expect(texto().split(anticipacion).length - 1).toBe(1);
    expect(texto()).toContain(primera);
    expect(texto()).toContain('La puerta debe tener de 1 a 10 caracteres');
    expect(q('#fecha')?.className).toContain('ng-invalid');
  });

  it('sin fecha u hora no hay nada que enviar: marca los campos y no llama a la API', async () => {
    await crear(vueloBase());
    formulario().patchValue({ hora: '', costoEconomica: '220.000' });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(editar).not.toHaveBeenCalled();
    expect(texto()).toContain('Este campo es obligatorio.');
  });

  it('F3: con una imagen rechazada en el navegador no se envía nada y se muestra el error de imagen', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:vista');
    URL.revokeObjectURL = vi.fn();
    await crear(vueloBase());
    formulario().patchValue({ costoEconomica: '220.000' });
    const gif = new File(['x'], 'animado.gif', { type: 'image/gif' });
    const entrada = q<HTMLInputElement>('#imagen') as HTMLInputElement;
    Object.defineProperty(entrada, 'files', { value: [gif], configurable: true });
    entrada.dispatchEvent(new Event('change'));
    await asentar();
    guardar()?.click();
    await asentar();
    expect(editar).not.toHaveBeenCalled();
    expect(texto()).toContain('Revisa el campo marcado');
    expect(q('app-selector-imagen-vuelo [role="alert"]')).not.toBeNull();
  });

  it('F2: ante VUELO_MODIFICADO el foco va a la banda y «Recargar vuelo» deja el foco en el título', async () => {
    await crear(vueloBase());
    editar.mockRejectedValue(error(409, 'VUELO_MODIFICADO', 'El vuelo cambió, recarga'));
    formulario().patchValue({ puerta: 'A3' });
    await asentar();
    guardar()?.click();
    await asentar();
    const banda = q('.banda--accion');
    expect(banda).not.toBeNull();
    expect(document.activeElement).toBe(banda);
    obtenerParaEditar.mockResolvedValue(vueloBase('DATOS', { version: 4 }));
    boton('Recargar vuelo')?.click();
    await asentar();
    expect(document.activeElement).toBe(q('h1'));
    expect(document.activeElement).not.toBe(document.body);
  });

  it('m5: al quitar la imagen el resumen dice «Ilustración por defecto»', async () => {
    await crear(vueloBase('DATOS', { tieneImagen: true }));
    editar.mockResolvedValue(
      editado({ antes: datos({ imagenUrl: 'a.jpg' }), ahora: datos({ imagenUrl: 'defecto.svg' }) }),
    );
    boton('Quitar')?.click();
    await asentar();
    guardar()?.click();
    await asentar();
    expect(editar.mock.calls[0][1].quitarImagen).toBe(true);
    expect(texto()).toContain('Ilustración por defecto');
    expect(texto()).not.toContain('Imagen nueva');
  });

  it('A3.1: la fecha es de solo lectura, sin «Borrar fecha», y rige el rango de hoy a hoy + 365', async () => {
    await crear(vueloBase());
    expect(q<HTMLInputElement>('#fecha')?.readOnly).toBe(true);
    expect(q<HTMLInputElement>('#fecha')?.hasAttribute('placeholder')).toBe(false);
    expect(q('button[aria-label^="Borrar la fecha"]')).toBeNull();
    const { min, max } = rangoFechasVuelo();
    const mover = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const control = () =>
      (
        fixture.componentInstance as unknown as {
          formulario: { controls: { fecha: { errors: unknown } } };
        }
      ).formulario.controls.fecha;
    const errores = (f: Date) => {
      formulario().patchValue({ fecha: f });
      return control().errors;
    };
    expect(errores(mover(min, -1))).not.toBeNull();
    expect(errores(min)).toBeNull();
    expect(errores(max)).toBeNull();
    expect(errores(mover(max, 1))).not.toBeNull();
  });

  it('m6: en solo lectura la puerta vacía dice «Por asignar»', async () => {
    await crear(vueloBase('LECTURA', { estado: 'CANCELADO', puerta: null }));
    expect(q('p.bloqueado[aria-labelledby="puerta-etiqueta"]')?.textContent).toContain(
      'Por asignar',
    );
    expect(q('#puerta-ayuda')).toBeNull();
  });

  it('?foco=puerta lleva el foco al campo de la puerta', async () => {
    await crear(vueloBase(), 'puerta');
    await asentar();
    expect(document.activeElement?.id).toBe('puerta');
  });

  it('PUERTA (HU10-V2): solo la puerta es editable y el aviso explica por qué', async () => {
    await crear(vueloBase('PUERTA', { puerta: 'C1' }));
    expect(texto()).toContain('solo puedes cambiar la puerta de embarque');
    expect(q('#fecha')).toBeNull();
    expect(q('p.bloqueado[aria-labelledby="fecha-etiqueta"]')?.textContent).toContain(F.dmy);
    expect(q('#fecha-etiqueta')?.tagName).toBe('SPAN');
    expect(q('#costo-economica')).toBeNull();
    expect(q('p.bloqueado[aria-labelledby="costo-economica-etiqueta"]')).not.toBeNull();
    expect(q('app-selector-imagen-vuelo')).toBeNull();
    expect(texto()).toContain('No se puede cambiar');
    expect(q<HTMLInputElement>('#puerta')?.value).toBe('C1');
    expect(texto()).toContain('Estos datos no cambian.');

    editar.mockResolvedValue(editado());
    formulario().patchValue({ puerta: 'a3' });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(editar).toHaveBeenCalledWith('1011', { version: 3, puerta: 'A3' });
  });

  it('LECTURA (HU10-V3): título «Vuelo N», todo bloqueado y solo «Volver a la lista»', async () => {
    await crear(vueloBase('LECTURA', { estado: 'REALIZADO', puerta: 'B4' }));
    expect(q('h1')?.textContent).toContain('Vuelo 1011');
    expect(q('h1')?.textContent).not.toContain('Editar');
    expect(texto()).toContain('Este vuelo ya está REALIZADO');
    expect(q('form input')).toBeNull();
    expect(guardar()).toBeNull();
    expect(boton('Volver a la lista')).toBeTruthy();
    expect(texto()).toContain('B4');
  });

  it('al cambiar fecha u hora recalcula «Datos calculados» con el tipo del vuelo', async () => {
    const nuevo: CalculoVuelo = {
      zonaOrigen: 'UTC-5',
      tipo: 'NACIONAL',
      duracionMinutos: 45,
      salida: hora(F.dmy, '09:15', 'Pereira', `${F.iso}T14:15:00.000Z`),
      llegada: hora(F.dmy, '10:00', 'Bogotá', `${F.iso}T15:00:00.000Z`),
    };
    calcular.mockResolvedValue(nuevo);
    await crear(vueloBase());
    expect(calcular).not.toHaveBeenCalled();
    formulario().patchValue({ hora: '09:15' });
    await new Promise((r) => setTimeout(r, 380));
    await asentar();
    expect(calcular).toHaveBeenCalledWith({
      tipo: 'NACIONAL',
      idOrigen: 'c-per',
      idDestino: 'c-bog',
      fecha: F.iso,
      hora: '09:15',
    });
    expect(q('.editar__tarjeta')?.textContent).toContain('09:15 · Pereira, UTC-5');
    expect(q('.editar__tarjeta')?.textContent).toContain(`${F.dmy} · 10:00 · Bogotá, UTC-5`);
  });

  it('envía solo el contenido de DATOS con la versión y muestra el resultado con lo que cambió (HU10-V5)', async () => {
    await crear(vueloBase());
    editar.mockResolvedValue(editado());
    formulario().patchValue({ costoEconomica: '220.000', puerta: 'a3' });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(editar).toHaveBeenCalledWith('1011', {
      version: 3,
      puerta: 'A3',
      fecha: F.iso,
      hora: '07:00',
      costoEconomica: '220000',
      costoPrimera: '480000',
    });
    expect(q('h1')?.textContent).toContain('Cambios guardados');
    expect(texto()).toContain('Vuelo 1011 · Pereira → Bogotá');
    expect(texto()).toContain('Económica$210.000$220.000');
    expect(texto()).not.toContain('COP');
    expect(texto()).toContain('PuertaPor asignarA3');
    // La salida, la llegada y la primera clase no cambiaron: no aparecen.
    expect(texto()).not.toContain('Llegada');
    expect(texto()).not.toContain('Primera clase');
    expect(boton('Ver en la lista')).toBeTruthy();
    expect(boton('Seguir editando')).toBeTruthy();
  });

  it('imagenOmitida: avisa que se conservó la imagen anterior', async () => {
    await crear(vueloBase());
    editar.mockResolvedValue(editado({ imagenOmitida: true }));
    formulario().patchValue({ puerta: 'A3' });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(texto()).toContain('No pudimos guardar la imagen nueva');
    expect(texto()).toContain('Se conservó la imagen anterior');
  });

  it('VUELO_MODIFICADO (HU10-V4): banda con «Recargar vuelo» y guardar inactivo', async () => {
    await crear(vueloBase());
    editar.mockRejectedValue(error(409, 'VUELO_MODIFICADO', 'El vuelo cambió, recarga'));
    formulario().patchValue({ puerta: 'A3' });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(texto()).toContain('El vuelo cambió, recarga.');
    expect(boton('Recargar vuelo')).toBeTruthy();
    expect(guardar()?.disabled).toBe(true);

    obtenerParaEditar.mockResolvedValue(vueloBase('DATOS', { version: 4, puerta: 'Z9' }));
    boton('Recargar vuelo')?.click();
    await asentar();
    expect(q<HTMLInputElement>('#puerta')?.value).toBe('Z9');
    expect(texto()).not.toContain('El vuelo cambió, recarga.');
  });

  it('VUELO_CON_VENTAS: recarga en modo PUERTA con el mensaje del servidor', async () => {
    await crear(vueloBase());
    const mensaje =
      'Este vuelo tiene ventas o reservas vigentes: solo puedes cambiar la puerta de embarque.';
    editar.mockRejectedValue(error(409, 'VUELO_CON_VENTAS', mensaje));
    formulario().patchValue({ costoEconomica: '220.000' });
    await asentar();
    obtenerParaEditar.mockResolvedValue(vueloBase('PUERTA', { version: 4 }));
    guardar()?.click();
    await asentar();
    expect(texto()).toContain(mensaje);
    expect(q('#costo-economica')).toBeNull();
    expect(q('p.bloqueado[aria-labelledby="costo-economica-etiqueta"]')).not.toBeNull();
    expect(q<HTMLInputElement>('#puerta')).not.toBeNull();
  });

  it('VUELO_NO_EDITABLE: recarga en solo lectura con el mensaje', async () => {
    await crear(vueloBase());
    editar.mockRejectedValue(error(409, 'VUELO_NO_EDITABLE', 'El vuelo ya no se puede editar.'));
    formulario().patchValue({ puerta: 'A3' });
    await asentar();
    obtenerParaEditar.mockResolvedValue(vueloBase('LECTURA', { estado: 'REALIZADO' }));
    guardar()?.click();
    await asentar();
    expect(texto()).toContain('El vuelo ya no se puede editar.');
    expect(boton('Volver a la lista')).toBeTruthy();
    expect(guardar()).toBeNull();
  });

  it('choque (409 CONFLICTO): mensaje del vuelo existente y la hora marcada', async () => {
    await crear(vueloBase());
    const mensaje = `Ya existe el vuelo 1004 de Pereira a Bogotá con salida el ${F.dmy} a las 07:00.`;
    editar.mockRejectedValue(error(409, 'CONFLICTO', mensaje, [{ campo: 'hora', mensaje }]));
    formulario().patchValue({ costoEconomica: '220.000' });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(texto()).toContain('vuelo 1004');
    expect(texto()).toContain('Cambia la hora de salida.');
    expect(q('#hora')?.className).toContain('ng-invalid');
  });

  it('400 del servidor: cada campo muestra su error y el resumen los cuenta', async () => {
    await crear(vueloBase());
    editar.mockRejectedValue(
      error(400, 'VALIDACION', 'Datos no válidos.', [
        { campo: 'costoPrimera', mensaje: 'Primera no puede ser menor.' },
        { campo: 'puerta', mensaje: 'Puerta no válida.' },
      ]),
    );
    formulario().patchValue({ costoEconomica: '220.000' });
    await asentar();
    guardar()?.click();
    await asentar();
    expect(texto()).toContain('Revisa los 2 campos marcados');
    expect(texto()).toContain('Primera no puede ser menor.');
    expect(texto()).toContain('Puerta no válida.');
  });

  it('404: estado vacío con enlace a la lista', async () => {
    await crear(error(404, 'NO_ENCONTRADO', 'No existe.'));
    expect(texto()).toContain('Vuelo no encontrado');
    expect(boton('Volver a la lista')).toBeTruthy();
  });

  it('error de red al cargar: mensaje y «Reintentar»', async () => {
    await crear(new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') }));
    expect(texto()).toContain('No se pudo cargar el vuelo');
    expect(boton('Reintentar')).toBeTruthy();
  });

  it('mientras carga muestra una barra de progreso', async () => {
    obtenerParaEditar.mockReset();
    obtenerParaEditar.mockReturnValue(new Promise(() => undefined));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: VuelosApiService, useValue: { obtenerParaEditar, editar, calcular } },
      ],
    });
    fixture = TestBed.createComponent(EditarVuelo);
    fixture.detectChanges();
    expect(q('mat-progress-bar')).not.toBeNull();
  });
});
