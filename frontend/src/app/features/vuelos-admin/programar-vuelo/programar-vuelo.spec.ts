import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { CalculoVuelo, Ciudad, HoraVuelo, VueloProgramado } from '../../../core/modelos/vuelo';
import { rangoFechasVuelo } from '../../../core/vuelos/horizonte';
import { VuelosApiService } from '../../../core/vuelos/vuelos-api.service';
import { ProgramarVuelo } from './programar-vuelo';
import { conMiles, costoValido, digitosDeCosto } from './validadores-vuelo';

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

const ciudad = (id: string, nombre: string, zona: string, pais = 'CO'): Ciudad => ({
  id,
  nombre,
  codigoPais: pais,
  zonaHoraria: zona,
  habilitadaInternacional: true,
  imagenUrl: `http://localhost:3000/predeterminadas/ciudades/${id}.png`,
});
const GENERICA = 'http://localhost:3000/predeterminadas/vuelo1.jpg';
const ciudades = [
  ciudad('c-med', 'Medellín', 'America/Bogota'),
  ciudad('c-bog', 'Bogotá', 'America/Bogota'),
  ciudad('c-lon', 'Londres', 'Europe/London', 'GB'),
  ciudad('c-mad', 'Madrid', 'Europe/Madrid', 'ES'),
  { ...ciudad('c-per', 'Pereira', 'America/Bogota'), habilitadaInternacional: false },
];

const hora = (fecha: string, h: string, c: string, zona: string): HoraVuelo => ({
  instante: '2026-11-21T04:45:00.000Z',
  fecha,
  hora: h,
  ciudad: c,
  zona,
});

const calculoCompleto: CalculoVuelo = {
  zonaOrigen: 'UTC-5',
  tipo: 'INTERNACIONAL',
  duracionMinutos: 665,
  salida: hora('20/11/2026', '23:45', 'Medellín', 'UTC-5'),
  llegada: hora('21/11/2026', '15:50', 'Londres', 'UTC+0'),
};

const creado: VueloProgramado = {
  codigo: 1018,
  tipo: 'INTERNACIONAL',
  origen: 'Medellín',
  destino: 'Londres',
  duracionMinutos: 665,
  salida: calculoCompleto.salida!,
  llegada: calculoCompleto.llegada!,
  costoEconomica: 3350000,
  costoPrimera: 7600000,
  imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
  imagenOmitida: false,
};

function error400(errores: { campo: string; mensaje: string }[]): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 400,
    error: { estadoHttp: 400, codigo: 'VALIDACION', mensaje: 'Datos no válidos.', errores },
  });
}

describe('ProgramarVuelo', () => {
  let fixture: ComponentFixture<ProgramarVuelo>;
  const calcular = vi.fn();
  const programar = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const formulario = () =>
    (
      fixture.componentInstance as unknown as {
        formulario: {
          patchValue(v: object): void;
          controls: Record<string, { value: unknown; errors: unknown }>;
        };
      }
    ).formulario;

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  /** Espera el antirrebote del cálculo (300 ms). */
  async function esperarCalculo(): Promise<void> {
    await new Promise((resolver) => setTimeout(resolver, 380));
    await asentar();
  }

  const ruta = { tipo: 'INTERNACIONAL', idOrigen: 'c-med', idDestino: 'c-lon' };
  const salida = { fecha: F.fecha, hora: '23:45' };
  const costos = { costoEconomica: '3.350.000', costoPrimera: '7.600.000' };

  beforeEach(async () => {
    calcular.mockReset();
    programar.mockReset();
    calcular.mockResolvedValue(calculoCompleto);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: VuelosApiService,
          useValue: {
            ciudades: () => Promise.resolve(ciudades),
            imagenGenerica: () => Promise.resolve(GENERICA),
            calcular,
            programar,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(ProgramarVuelo);
    await asentar();
  });

  async function enviar(): Promise<void> {
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await asentar();
  }

  it('E1: los costos llevan «$» y «COP» y la etiqueta dice «, en COP» a los lectores de pantalla', () => {
    for (const id of ['costo-economica', 'costo-primera']) {
      const campo = q(`#${id}`)?.closest('mat-form-field');
      expect(campo?.querySelector('.prefijo')?.textContent?.trim()).toBe('$');
      expect(campo?.querySelector('.sufijo')?.textContent?.trim()).toBe('COP');
      expect(q(`label[for="${id}"] .solo-lectores`)?.textContent).toBe(', en COP');
    }
    // Los demás campos no llevan «COP».
    expect(q('#fecha')?.closest('mat-form-field')?.textContent).not.toContain('COP');
  });

  it('vacío: «Datos calculados» sin valores y el aviso de la hora del origen sin zona', () => {
    expect(q('h1')?.textContent).toContain('Programar vuelo');
    expect(q('.programar__tarjeta h2')?.textContent).toContain('Datos calculados');
    expect(texto()).toContain('Elige origen, destino y salida para ver el tipo');
    expect(texto()).toContain('La zona se muestra al elegir el origen');
    expect(calcular).not.toHaveBeenCalled();
  });

  it('al llenar ruta y salida pide el cálculo con la fecha como texto y muestra la tarjeta', async () => {
    formulario().patchValue({ ...ruta, ...salida });
    await esperarCalculo();
    expect(calcular).toHaveBeenCalledTimes(1);
    expect(calcular).toHaveBeenCalledWith({
      tipo: 'INTERNACIONAL',
      idOrigen: 'c-med',
      idDestino: 'c-lon',
      fecha: F.iso,
      hora: '23:45',
    });
    const tarjeta = q('.programar__tarjeta')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(tarjeta).toContain('Internacional');
    expect(tarjeta).toContain('11 h 05 min');
    expect(tarjeta).toContain('23:45 · Medellín, UTC-5');
    expect(tarjeta).toContain('21/11/2026 · 15:50 · Londres, UTC+0');
    expect(texto()).toContain(
      'Escribe la hora de la ciudad de origen en formato de 12 horas (AM/PM): Medellín, UTC-5.',
    );
  });

  it('con solo origen pide solo el origen y muestra la zona', async () => {
    calcular.mockResolvedValue({
      zonaOrigen: 'UTC+1',
      tipo: null,
      duracionMinutos: null,
      salida: null,
      llegada: null,
    });
    formulario().patchValue({ tipo: 'INTERNACIONAL', idOrigen: 'c-mad' });
    await esperarCalculo();
    expect(calcular).toHaveBeenCalledWith({ tipo: 'INTERNACIONAL', idOrigen: 'c-mad' });
    expect(texto()).toContain('Madrid, UTC+1');
  });

  it('ruta no válida: el error queda en el destino y la tarjeta se vacía', async () => {
    formulario().patchValue({ ...ruta, ...salida });
    await esperarCalculo();
    calcular.mockRejectedValue(
      error400([
        {
          campo: 'idDestino',
          mensaje:
            'No hay vuelos entre dos ciudades del exterior. Elige una ciudad de Colombia como origen o destino.',
        },
      ]),
    );
    // La lista ya no deja armar esta ruta; el backend la rechaza igual (ARQ-5).
    formulario().patchValue({ idOrigen: 'c-mad' });
    formulario().patchValue({ idDestino: 'c-lon' });
    await esperarCalculo();
    expect(q('mat-error')?.textContent).toContain('No hay vuelos entre dos ciudades del exterior');
    expect(q('mat-error mat-icon')).not.toBeNull();
    expect(texto()).toContain('Elige una ruta válida para calcular');
    expect(q('.programar__tarjeta')?.textContent).not.toContain('11 h 05 min');
    expect(q('#destino')?.className).toContain('ng-invalid');
  });

  it('el error de ruta se quita al cambiar el destino', async () => {
    calcular.mockRejectedValue(error400([{ campo: 'idDestino', mensaje: 'Ruta no válida.' }]));
    formulario().patchValue({ idOrigen: 'c-mad', idDestino: 'c-lon' });
    await esperarCalculo();
    expect(formulario().controls['idDestino'].errors).not.toBeNull();
    calcular.mockResolvedValue(calculoCompleto);
    formulario().patchValue({ idDestino: 'c-med' });
    await esperarCalculo();
    expect(formulario().controls['idDestino'].errors).toBeNull();
  });

  it('enviar vacío no llama a la API y muestra un resumen con la cantidad de campos', async () => {
    await enviar();
    expect(programar).not.toHaveBeenCalled();
    expect(texto()).toContain('Revisa los 6 campos marcados antes de programar el vuelo.');
    expect(el().querySelectorAll('mat-error').length).toBeGreaterThanOrEqual(6);
  });

  it('costo de primera menor que el de económica se marca en el campo de primera', async () => {
    formulario().patchValue({ costoEconomica: '1.200.000', costoPrimera: '900.000' });
    await enviar();
    expect(texto()).toContain('El costo de primera clase no puede ser menor que el de económica.');
    // Al subir primera, el error desaparece.
    formulario().patchValue({ costoPrimera: '1.200.000' });
    await asentar();
    expect(formulario().controls['costoPrimera'].errors).toBeNull();
  });

  it('los costos se escriben con separador de miles y viajan como dígitos', async () => {
    const entrada = q<HTMLInputElement>('#costo-economica') as HTMLInputElement;
    entrada.value = '3350000abc';
    entrada.dispatchEvent(new Event('input'));
    await asentar();
    expect(entrada.value).toBe('3.350.000');

    formulario().patchValue({ ...ruta, ...salida, ...costos });
    programar.mockResolvedValue(creado);
    await enviar();
    expect(programar).toHaveBeenCalledWith({
      tipo: 'INTERNACIONAL',
      idOrigen: 'c-med',
      idDestino: 'c-lon',
      fecha: F.iso,
      hora: '23:45',
      costoEconomica: '3350000',
      costoPrimera: '7600000',
      imagen: null,
    });
  });

  it('éxito sin imagenOmitida: muestra el código, el resumen y los accesos, sin aviso de imagen', async () => {
    formulario().patchValue({ ...ruta, ...salida, ...costos });
    programar.mockResolvedValue(creado);
    await enviar();
    expect(q('h1')?.textContent).toContain('Vuelo programado');
    expect(texto()).toContain('1018');
    expect(texto()).toContain('Medellín → Londres');
    expect(texto()).toContain('$3.350.000');
    expect(texto()).not.toContain('$3.350.000 COP');
    expect(texto()).toContain('20/11/2026 · 23:45 · Medellín, UTC-5');
    expect(texto()).toContain('Ver en la lista');
    expect(texto()).toContain('Programar otro vuelo');
    expect(texto()).not.toContain('No pudimos guardar la imagen');
    expect(texto()).toContain('se avisó por correo a los clientes suscritos');
  });

  describe('imagen predeterminada (E4)', () => {
    const vista = () => el().querySelector<HTMLImageElement>('app-selector-imagen-vuelo img');
    const botones = () =>
      Array.from(el().querySelectorAll('app-selector-imagen-vuelo button')).map((b) =>
        (b.textContent ?? '').trim(),
      );

    it('sin destino muestra la genérica con la nota y solo «Cambiar imagen»', () => {
      expect(vista()?.getAttribute('src')).toBe(GENERICA);
      expect(texto()).toContain('Elige el destino para ver su imagen predeterminada');
      expect(botones()).toEqual(['Cambiar imagen']);
    });

    it('al elegir el destino y cambiarlo, la vista previa pasa de una ciudad a la otra', async () => {
      formulario().patchValue({ tipo: 'INTERNACIONAL', idOrigen: 'c-med', idDestino: 'c-lon' });
      await asentar();
      expect(vista()?.getAttribute('src')).toBe(
        'http://localhost:3000/predeterminadas/ciudades/c-lon.png',
      );
      expect(texto()).not.toContain('Elige el destino para ver su imagen predeterminada');
      formulario().patchValue({ idDestino: 'c-mad' });
      await asentar();
      expect(vista()?.getAttribute('src')).toBe(
        'http://localhost:3000/predeterminadas/ciudades/c-mad.png',
      );
    });

    it('con un archivo elegido aparece «Usar la predeterminada», que lo descarta', async () => {
      formulario().patchValue({ ...ruta });
      elegirImagen('mia.png', 'image/png', 1000);
      await asentar();
      expect(botones().some((t) => t.includes('Usar la predeterminada'))).toBe(true);
      Array.from(el().querySelectorAll<HTMLButtonElement>('app-selector-imagen-vuelo button'))
        .find((b) => b.textContent?.includes('Usar la predeterminada'))
        ?.click();
      await asentar();
      expect(formulario().controls['imagen'].value).toBeNull();
      expect(vista()?.getAttribute('src')).toBe(
        'http://localhost:3000/predeterminadas/ciudades/c-lon.png',
      );
      expect(botones()).toEqual(['Cambiar imagen']);
    });
  });

  it('éxito con imagenOmitida: avisa que se usó la imagen predeterminada', async () => {
    formulario().patchValue({ ...ruta, ...salida, ...costos });
    programar.mockResolvedValue({ ...creado, imagenOmitida: true });
    await enviar();
    expect(texto()).toContain('No pudimos guardar la imagen');
    expect(texto()).toContain('imagen predeterminada');
  });

  it('«Programar otro vuelo» vuelve al formulario vacío', async () => {
    formulario().patchValue({ ...ruta, ...salida, ...costos });
    programar.mockResolvedValue(creado);
    await enviar();
    const otro = Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Programar otro vuelo'),
    );
    otro?.click();
    await asentar();
    expect(q('h1')?.textContent).toContain('Programar vuelo');
    expect(formulario().controls['costoEconomica'].value).toBe('');
  });

  it('varios errores del servidor: cada campo muestra el suyo y el resumen cuenta cuántos', async () => {
    formulario().patchValue({ ...ruta, ...salida, ...costos });
    programar.mockRejectedValue(
      error400([
        { campo: 'fecha', mensaje: 'La salida debe ser al menos 3 horas después de ahora.' },
        { campo: 'costoPrimera', mensaje: 'Primera no puede ser menor.' },
      ]),
    );
    await enviar();
    expect(texto()).toContain('Revisa los 2 campos marcados');
    expect(texto()).toContain('La salida debe ser al menos 3 horas después de ahora.');
    expect(texto()).toContain('Primera no puede ser menor.');
  });

  it('anticipación fuera de rango: fecha y hora quedan marcadas y el resumen cuenta dos', async () => {
    formulario().patchValue({ ...ruta, ...salida, ...costos });
    const mensaje = 'La salida debe ser al menos 3 horas después de ahora.';
    programar.mockRejectedValue(
      error400([
        { campo: 'fecha', mensaje },
        { campo: 'hora', mensaje },
      ]),
    );
    await enviar();
    expect(q('#fecha')?.className).toContain('ng-invalid');
    expect(q('#hora')?.className).toContain('ng-invalid');
    expect(el().querySelectorAll('mat-error').length).toBe(2);
    expect(texto()).toContain('Revisa los 2 campos marcados');
    // HU09-V3: el mensaje se dice una sola vez, con los dos campos marcados.
    expect(texto().split(mensaje).length - 1).toBe(1);
  });

  describe('fecha por calendario (U13)', () => {
    it('A3.1: el campo es de solo lectura, Enter no envía y no hay «Borrar fecha»', async () => {
      formulario().patchValue({ ...ruta, ...salida, ...costos });
      programar.mockResolvedValue(creado);
      const campo = q<HTMLInputElement>('#fecha')!;
      expect(campo.readOnly).toBe(true);
      expect(campo.hasAttribute('placeholder')).toBe(false);
      campo.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      await asentar();
      expect(programar).not.toHaveBeenCalled();
      expect(q('button[aria-label^="Borrar la fecha"]')).toBeNull();
    });

    it('A3.2: fuera de hoy a hoy + 365 es inválida; los extremos valen', async () => {
      const { min, max } = rangoFechasVuelo();
      const mover = (d: Date, n: number) =>
        new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
      const errores = (f: Date) => {
        formulario().patchValue({ fecha: f });
        return formulario().controls['fecha'].errors;
      };
      expect(errores(mover(min, -1))).not.toBeNull();
      expect(errores(min)).toBeNull();
      expect(errores(max)).toBeNull();
      expect(errores(mover(max, 1))).not.toBeNull();
    });

    it('fuera del rango muestra el rango elegible en español', async () => {
      formulario().patchValue({ ...ruta, ...salida, ...costos, fecha: new Date(2000, 0, 1) });
      await enviar();
      expect(texto()).toContain('Elige una fecha entre hoy y el ');
    });

    it('A3.6: hoy con una hora cercana sigue mostrando el error de la anticipación', async () => {
      formulario().patchValue({ ...ruta, ...costos, fecha: rangoFechasVuelo().min, hora: '23:45' });
      const mensaje = 'La salida debe ser al menos 3 horas después de ahora.';
      programar.mockRejectedValue(
        error400([
          { campo: 'fecha', mensaje },
          { campo: 'hora', mensaje },
        ]),
      );
      await enviar();
      expect(texto()).toContain(mensaje);
    });
  });

  function elegirImagen(nombre: string, tipo: string, bytes: number): void {
    const archivo = new File(['x'], nombre, { type: tipo });
    Object.defineProperty(archivo, 'size', { value: bytes });
    const entrada = q<HTMLInputElement>('#imagen') as HTMLInputElement;
    Object.defineProperty(entrada, 'files', { value: [archivo], configurable: true });
    entrada.dispatchEvent(new Event('change'));
  }

  describe('imagen rechazada en el navegador (F1)', () => {
    beforeEach(() => {
      URL.createObjectURL = vi.fn(() => 'blob:vista');
      URL.revokeObjectURL = vi.fn();
    });

    it.each([
      ['un GIF', 'vuelo-final.gif', 'image/gif', 1000],
      ['un archivo de más de 2 MB', 'grande.png', 'image/png', 2 * 1024 * 1024 + 1],
    ])(
      '%s invalida el envío: no llama a la API y el resumen cuenta la imagen',
      async (_n, nombre, tipo, bytes) => {
        formulario().patchValue({ ...ruta, ...salida, ...costos });
        elegirImagen(nombre, tipo, bytes);
        await asentar();
        expect(formulario().controls['imagen'].errors).not.toBeNull();
        await enviar();
        expect(programar).not.toHaveBeenCalled();
        expect(q('h1')?.textContent).toContain('Programar vuelo');
        expect(texto()).toContain('Revisa el campo marcado');
        expect(q('app-selector-imagen-vuelo [role="alert"]')).not.toBeNull();
        // El foco va al selector de imagen, no queda donde estaba.
        expect(document.activeElement?.closest('app-selector-imagen-vuelo')).not.toBeNull();
      },
    );

    it('«Usar la predeterminada» limpia el error y permite programar', async () => {
      formulario().patchValue({ ...ruta, ...salida, ...costos });
      elegirImagen('vuelo-final.gif', 'image/gif', 1000);
      await asentar();
      const quitar = Array.from(
        el().querySelectorAll<HTMLButtonElement>('app-selector-imagen-vuelo button'),
      ).find((b) => b.textContent?.includes('Usar la predeterminada'));
      quitar?.click();
      await asentar();
      expect(formulario().controls['imagen'].errors).toBeNull();
      programar.mockResolvedValue(creado);
      await enviar();
      expect(programar).toHaveBeenCalledTimes(1);
      expect(programar.mock.calls[0][0].imagen).toBeNull();
    });

    it('elegir otra imagen válida limpia el error y se envía esa imagen', async () => {
      formulario().patchValue({ ...ruta, ...salida, ...costos });
      elegirImagen('vuelo-final.gif', 'image/gif', 1000);
      await asentar();
      elegirImagen('londres.png', 'image/png', 1000);
      await asentar();
      expect(formulario().controls['imagen'].errors).toBeNull();
      programar.mockResolvedValue(creado);
      await enviar();
      expect(programar.mock.calls[0][0].imagen.name).toBe('londres.png');
    });
  });

  it('choque (409): muestra el mensaje del vuelo existente y marca la hora', async () => {
    formulario().patchValue({ ...ruta, ...salida, ...costos });
    const mensaje =
      'Ya existe el vuelo 1004 de Pereira a Bogotá con salida el 02/11/2026 a las 06:45 (UTC-5).';
    programar.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: {
          estadoHttp: 409,
          codigo: 'CONFLICTO',
          mensaje,
          errores: [{ campo: 'hora', mensaje }],
        },
      }),
    );
    await enviar();
    expect(texto()).toContain('No se puede programar el vuelo.');
    expect(texto()).toContain('vuelo 1004');
    expect(q('#hora')?.className).toContain('ng-invalid');
    expect(texto()).toContain('Cambia la hora de salida.');
  });

  it('413: el error del tamaño queda en la imagen', async () => {
    formulario().patchValue({ ...ruta, ...salida, ...costos });
    programar.mockRejectedValue(
      new HttpErrorResponse({
        status: 413,
        error: {
          estadoHttp: 413,
          codigo: 'CARGA_DEMASIADO_GRANDE',
          mensaje: 'El archivo supera el tamaño máximo de 2 MB.',
        },
      }),
    );
    // El archivo llega al control como si el selector lo hubiera aceptado.
    (formulario() as unknown as { patchValue(v: object): void }).patchValue({
      imagen: new File(['x'], 'grande.png', { type: 'image/png' }),
    });
    await enviar();
    expect(q('app-selector-imagen-vuelo [role="alert"]')?.textContent).toContain(
      'El archivo supera el tamaño máximo de 2 MB.',
    );
  });

  it('los textos del formulario están en español y la hora usa el campo nativo', () => {
    expect(q<HTMLInputElement>('#hora')?.type).toBe('time');
    expect(texto()).toContain('Costo clase económica');
    expect(texto()).toContain('Imagen (opcional)');
  });
});

describe('ProgramarVuelo: tipo de vuelo (V13)', () => {
  let fixture: ComponentFixture<ProgramarVuelo>;
  const calcular = vi.fn();
  const programar = vi.fn();
  const el = () => fixture.nativeElement as HTMLElement;
  const formulario = () =>
    (
      fixture.componentInstance as unknown as {
        formulario: {
          patchValue(v: object): void;
          controls: Record<string, { value: unknown }>;
        };
      }
    ).formulario;
  const asentar = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  };
  /** Nombres que ofrece una lista, leídos del componente (sin abrir el panel). */
  const opciones = (lista: 'opcionesOrigen' | 'opcionesDestino'): string[] =>
    (
      fixture.componentInstance as unknown as Record<string, () => { nombre: string }[]>
    )[lista]().map((c) => c.nombre);

  beforeEach(async () => {
    calcular.mockReset();
    programar.mockReset();
    calcular.mockResolvedValue(calculoCompleto);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: VuelosApiService,
          useValue: {
            ciudades: () => Promise.resolve(ciudades),
            imagenGenerica: () => Promise.resolve(GENERICA),
            calcular,
            programar,
          },
        },
      ],
    });
    fixture = TestBed.createComponent(ProgramarVuelo);
    await asentar();
  });

  it('B0.1: el selector «Tipo de vuelo» está sobre «Ruta», con Nacional elegido', () => {
    const grupo = el().querySelector('mat-button-toggle-group');
    expect(grupo).not.toBeNull();
    expect(el().querySelector('#tipo-etiqueta')?.textContent).toContain('Tipo de vuelo');
    expect(grupo?.getAttribute('aria-labelledby')).toBe('tipo-etiqueta');
    const botones = Array.from(el().querySelectorAll('mat-button-toggle'));
    expect(botones.map((b) => b.textContent?.trim())).toEqual(['Nacional', 'Internacional']);
    expect(botones[0].classList).toContain('mat-button-toggle-checked');
    expect(formulario().controls['tipo'].value).toBe('NACIONAL');
    expect(
      grupo!.compareDocumentPosition(el().querySelector('#origen')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('B0.2: nacional ofrece solo colombianas y el destino excluye el origen', async () => {
    expect(opciones('opcionesOrigen')).toEqual(['Medellín', 'Bogotá', 'Pereira']);
    formulario().patchValue({ idOrigen: 'c-med' });
    await asentar();
    expect(opciones('opcionesDestino')).toEqual(['Bogotá', 'Pereira']);
  });

  it('B0.2: internacional ofrece solo habilitadas y el destino, el otro lado', async () => {
    formulario().patchValue({ tipo: 'INTERNACIONAL' });
    await asentar();
    expect(opciones('opcionesOrigen')).toEqual(['Medellín', 'Bogotá', 'Londres', 'Madrid']);
    formulario().patchValue({ idOrigen: 'c-med' });
    await asentar();
    expect(opciones('opcionesDestino')).toEqual(['Londres', 'Madrid']);
    formulario().patchValue({ idOrigen: 'c-lon' });
    await asentar();
    expect(opciones('opcionesDestino')).toEqual(['Medellín', 'Bogotá']);
  });

  it('B0.2: en internacional, si el origen cambia de lado, el destino se vacía', async () => {
    formulario().patchValue({ tipo: 'INTERNACIONAL' });
    formulario().patchValue({ idOrigen: 'c-med', idDestino: 'c-lon' });
    await asentar();
    formulario().patchValue({ idOrigen: 'c-bog' });
    await asentar();
    expect(formulario().controls['idDestino'].value).toBe('c-lon');
    formulario().patchValue({ idOrigen: 'c-mad' });
    await asentar();
    expect(formulario().controls['idDestino'].value).toBe('');
  });

  it('B0.3: al cambiar el tipo se vacían origen, destino y la tarjeta', async () => {
    formulario().patchValue({
      idOrigen: 'c-med',
      idDestino: 'c-bog',
      fecha: F.fecha,
      hora: '23:45',
    });
    await new Promise((r) => setTimeout(r, 380));
    await asentar();
    expect(el().querySelector('.programar__tarjeta')?.textContent).toContain('11 h 05 min');
    el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
    await asentar();
    expect(formulario().controls['tipo'].value).toBe('INTERNACIONAL');
    expect(formulario().controls['idOrigen'].value).toBe('');
    expect(formulario().controls['idDestino'].value).toBe('');
    expect(el().querySelector('.programar__tarjeta')?.textContent).not.toContain('11 h 05 min');
  });

  it('m3: al cambiar el tipo, origen y destino quedan vacíos pero sin error ni «obligatorio»', async () => {
    formulario().patchValue({ idOrigen: 'c-med', idDestino: 'c-bog' });
    (formulario() as unknown as { markAllAsTouched(): void }).markAllAsTouched();
    await asentar();
    el().querySelectorAll<HTMLButtonElement>('mat-button-toggle button')[1].click();
    await asentar();
    expect(formulario().controls['idOrigen'].value).toBe('');
    const marcados = Array.from(el().querySelectorAll('mat-select')).filter((n) =>
      n.className.includes('ng-touched'),
    );
    expect(marcados).toHaveLength(0);
    for (const id of ['origen', 'destino']) {
      expect(el().querySelector(`#${id}`)?.closest('mat-form-field')?.className).not.toContain(
        'mat-form-field-invalid',
      );
    }
  });

  it('envía el tipo elegido al programar', async () => {
    formulario().patchValue({
      idOrigen: 'c-med',
      idDestino: 'c-bog',
      fecha: F.fecha,
      hora: '23:45',
      costoEconomica: '100.000',
      costoPrimera: '200.000',
    });
    programar.mockResolvedValue(creado);
    el().querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await asentar();
    expect(programar.mock.calls[0][0].tipo).toBe('NACIONAL');
  });

  it('«Programar otro vuelo» vuelve a Nacional', async () => {
    formulario().patchValue({
      tipo: 'INTERNACIONAL',
      idOrigen: 'c-med',
      idDestino: 'c-lon',
      fecha: F.fecha,
      hora: '23:45',
      costoEconomica: '100.000',
      costoPrimera: '200.000',
    });
    programar.mockResolvedValue(creado);
    el().querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    await asentar();
    Array.from(el().querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent?.includes('Programar otro vuelo'))
      ?.click();
    await asentar();
    expect(formulario().controls['tipo'].value).toBe('NACIONAL');
  });
});

describe('validadores de costos', () => {
  it('conMiles y digitosDeCosto', () => {
    expect(conMiles('3350000')).toBe('3.350.000');
    expect(conMiles('999')).toBe('999');
    expect(digitosDeCosto('3.350.000')).toBe('3350000');
  });

  it.each([
    ['', 'required'],
    ['0', 'costo'],
    ['100.000.000', 'costo'],
    ['99.999.999', null],
    ['1', null],
  ])('costoValido(%s)', (valor, clave) => {
    const resultado = costoValido({ value: valor } as never);
    if (clave === null) {
      expect(resultado).toBeNull();
    } else {
      expect(resultado).toHaveProperty(clave);
    }
  });
});
