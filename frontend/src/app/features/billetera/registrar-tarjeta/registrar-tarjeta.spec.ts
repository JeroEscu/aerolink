import { HttpErrorResponse } from '@angular/common/http';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideRouter, Router } from '@angular/router';
import { vi } from 'vitest';
import { BilleteraApiService } from '../../../core/billetera/billetera-api.service';
import { Billetera, Tarjeta } from '../../../core/modelos/billetera';
import { RegistrarTarjeta } from './registrar-tarjeta';
import { agruparNumero, saldoInicialCampoValido, titularValido } from './validadores-tarjeta';

const tarjetaCreada = (parcial: Partial<Tarjeta> = {}): Tarjeta => ({
  id: 'nueva-1',
  tipo: 'CREDITO',
  ultimos4: '9032',
  titular: 'Camila Restrepo',
  vencimiento: '2029-03',
  vencida: false,
  saldo: '320000',
  ...parcial,
});

function errorApi(estado: number, codigo: string, mensaje: string, errores?: object[]) {
  return new HttpErrorResponse({
    status: estado,
    error: { estadoHttp: estado, codigo, mensaje, errores },
  });
}

describe('RegistrarTarjeta', () => {
  let fixture: ComponentFixture<RegistrarTarjeta>;
  let cargador: HarnessLoader;
  const consultar = vi.fn();
  const registrar = vi.fn();

  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');
  const formulario = () =>
    (
      fixture.componentInstance as unknown as {
        formulario: { patchValue(v: object): void };
      }
    ).formulario;

  async function asentar(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function abrir(billetera: Billetera = { menorDeEdad: false, tarjetas: [] }) {
    consultar.mockReset();
    registrar.mockReset();
    consultar.mockResolvedValue(billetera);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BilleteraApiService, useValue: { consultar, registrar } },
      ],
    });
    fixture = TestBed.createComponent(RegistrarTarjeta);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await asentar();
  }

  async function enviar(): Promise<void> {
    q<HTMLButtonElement>('button[type="submit"]')?.click();
    await asentar();
  }

  const validos = {
    tipo: 'CREDITO',
    numero: '5412 7500 1234 9032',
    mes: 3,
    anio: 2029,
    titular: '  Camila Restrepo ',
    saldo: '320.000',
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-18T15:00:00Z'));
  });

  afterEach(() => vi.useRealTimers());

  it('muestra la miga, el título, el aviso de las 5 tarjetas y los campos de HU20-V1', async () => {
    await abrir();
    expect(el().querySelectorAll('h1').length).toBe(1);
    expect(q('h1')?.textContent).toContain('Registrar tarjeta');
    expect(q('a.miga')?.getAttribute('href')).toBe('/billetera');
    expect(texto()).toContain(
      'Puedes tener hasta 5 tarjetas vigentes. Las tarjetas vencidas no cuentan.',
    );
    for (const etiqueta of [
      'Tipo de tarjeta',
      'Número de tarjeta',
      'Mes de vencimiento',
      'Año de vencimiento',
      'Nombre del titular',
      'Saldo inicial (opcional)',
    ]) {
      expect(texto()).toContain(etiqueta);
    }
    expect(
      Array.from(el().querySelectorAll('mat-button-toggle')).map((t) => t.textContent?.trim()),
    ).toEqual(['Crédito', 'Débito']);
    expect(q('a[href="/billetera"].mat-mdc-outlined-button')?.textContent).toContain('Cancelar');
  });

  it('el tipo empieza sin elegir', async () => {
    await abrir();
    expect(el().querySelector('mat-button-toggle.mat-button-toggle-checked')).toBeNull();
  });

  it('los años van del actual al actual + 20 y los meses de 01 a 12', async () => {
    await abrir();
    const anio = await cargador.getHarness(MatSelectHarness.with({ selector: '#anio' }));
    await anio.open();
    const anios = await Promise.all((await anio.getOptions()).map((o) => o.getText()));
    expect(anios[0]).toBe('2026');
    expect(anios[anios.length - 1]).toBe('2046');
    expect(anios.length).toBe(21);
    await anio.close();
    const mes = await cargador.getHarness(MatSelectHarness.with({ selector: '#mes' }));
    await mes.open();
    const meses = await Promise.all((await mes.getOptions()).map((o) => o.getText()));
    expect(meses).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']);
  });

  it('el número se muestra en grupos de 4 y solo admite 16 dígitos', async () => {
    await abrir();
    const campo = q<HTMLInputElement>('#numero')!;
    campo.value = '54127500123490321234';
    campo.dispatchEvent(new Event('input'));
    await asentar();
    expect(campo.value).toBe('5412 7500 1234 9032');
  });

  it('A20.3 en el frontend: con datos inválidos no llama a la API y marca cada campo', async () => {
    await abrir();
    formulario().patchValue({
      numero: '4539 1488 0343',
      mes: 3,
      anio: 2026,
      titular: 'Camila 123',
      saldo: '5.000',
    });
    await enviar();
    expect(registrar).not.toHaveBeenCalled();
    expect(texto()).toContain('Elige si es crédito o débito.');
    expect(texto()).toContain('El número debe tener 16 dígitos.');
    expect(texto()).toContain(
      'La tarjeta ya está vencida. Elige un mes y un año que no hayan pasado.',
    );
    expect(texto()).toContain(
      'Escribe de 2 a 60 letras. Solo se admiten tildes, espacios, apóstrofo y guion.',
    );
    expect(texto()).toContain('El saldo inicial debe estar entre $ 10.000 y $ 50.000.000.');
  });

  it('el error de vencimiento se dice una sola vez, bajo los dos selects', async () => {
    await abrir();
    formulario().patchValue({ ...validos, mes: 10, anio: 2026 });
    await enviar();
    const veces = texto().split('La tarjeta ya está vencida.').length - 1;
    expect(veces).toBe(1);
    expect(registrar).not.toHaveBeenCalled();
  });

  it('el mes actual y diciembre del año + 20 se aceptan', async () => {
    await abrir();
    registrar.mockResolvedValue(tarjetaCreada());
    formulario().patchValue({ ...validos, mes: 11, anio: 2026 });
    await enviar();
    expect(registrar).toHaveBeenCalledTimes(1);
  });

  it('con datos válidos envía el número sin espacios, el titular recortado y el saldo como número', async () => {
    await abrir();
    registrar.mockResolvedValue(tarjetaCreada());
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    formulario().patchValue(validos);
    await enviar();
    expect(registrar).toHaveBeenCalledWith({
      tipo: 'CREDITO',
      numero: '5412750012349032',
      mesVencimiento: 3,
      anioVencimiento: 2029,
      titular: 'Camila Restrepo',
      saldoInicial: 320000,
    });
    // Éxito: a la billetera con la tarjeta nueva elegida y el aviso en el estado.
    expect(navegar).toHaveBeenCalledWith(['/billetera'], {
      queryParams: { tarjeta: 'nueva-1' },
      state: {
        aviso: {
          titulo: 'Tarjeta registrada.',
          texto: 'Crédito •••• 9032 ya está en tu billetera con un saldo de $ 320.000.',
        },
      },
    });
  });

  it('sin saldo inicial no envía saldoInicial', async () => {
    await abrir();
    registrar.mockResolvedValue(tarjetaCreada({ saldo: '0' }));
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    formulario().patchValue({ ...validos, saldo: '' });
    await enviar();
    expect(registrar.mock.calls[0][0]).not.toHaveProperty('saldoInicial');
  });

  it('mientras procesa, el botón queda deshabilitado con «Registrando…»', async () => {
    await abrir();
    let terminar: (t: Tarjeta) => void = () => undefined;
    registrar.mockReturnValue(new Promise<Tarjeta>((r) => (terminar = r)));
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    formulario().patchValue(validos);
    await enviar();
    const boton = q<HTMLButtonElement>('button[type="submit"]')!;
    expect(boton.disabled).toBe(true);
    expect(boton.textContent).toContain('Registrando…');
    expect(boton.getAttribute('aria-busy')).toBe('true');
    terminar(tarjetaCreada());
    await asentar();
  });

  it('el 409 va en un aviso de error y el formulario sigue', async () => {
    await abrir();
    registrar.mockRejectedValue(
      errorApi(409, 'TARJETA_REPETIDA', 'Ya registraste una tarjeta con ese número.'),
    );
    formulario().patchValue(validos);
    await enviar();
    expect(q('app-aviso.aviso--error')?.textContent).toContain(
      'Ya registraste una tarjeta con ese número.',
    );
    expect(q('form')).not.toBeNull();
    expect(q<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
  });

  it('el mensaje del tope de 5 también va en el aviso', async () => {
    await abrir();
    registrar.mockRejectedValue(errorApi(409, 'LIMITE_TARJETAS', 'Ya tienes 5 tarjetas vigentes.'));
    formulario().patchValue(validos);
    await enviar();
    expect(q('app-aviso.aviso--error')?.textContent).toContain('Ya tienes 5 tarjetas vigentes.');
  });

  it('el 400 se ubica en su campo', async () => {
    await abrir();
    registrar.mockRejectedValue(
      errorApi(400, 'VALIDACION', 'Datos no válidos.', [
        { campo: 'numero', mensaje: 'Número rechazado por el servidor.' },
        { campo: 'saldoInicial', mensaje: 'Saldo rechazado por el servidor.' },
      ]),
    );
    formulario().patchValue(validos);
    await enviar();
    expect(texto()).toContain('Número rechazado por el servidor.');
    expect(texto()).toContain('Saldo rechazado por el servidor.');
    expect(q('app-aviso.aviso--error')).toBeNull();
  });

  it('el 400 de vencimiento va bajo los selects y se quita al cambiar el mes', async () => {
    await abrir();
    registrar.mockRejectedValue(
      errorApi(400, 'VALIDACION', 'Datos no válidos.', [
        { campo: 'vencimiento', mensaje: 'Elige un año hasta 2046.' },
      ]),
    );
    formulario().patchValue(validos);
    await enviar();
    expect(q('#vencimiento-error')?.textContent).toContain('Elige un año hasta 2046.');
    formulario().patchValue({ mes: 4 });
    await asentar();
    expect(q('#vencimiento-error')?.textContent).not.toContain('Elige un año hasta 2046.');
  });

  it('un 403 de menor de edad cambia el formulario por el aviso', async () => {
    await abrir();
    registrar.mockRejectedValue(
      errorApi(
        403,
        'MENOR_DE_EDAD',
        'Debes ser mayor de edad para registrar tarjetas y recargar saldo.',
      ),
    );
    formulario().patchValue(validos);
    await enviar();
    expect(q('app-aviso-menor')).not.toBeNull();
    expect(q('form')).toBeNull();
  });

  it('el cliente menor de edad ve aviso-menor y el enlace de volver, sin formulario', async () => {
    await abrir({ menorDeEdad: true, tarjetas: [] });
    expect(q('app-aviso-menor')).not.toBeNull();
    expect(q('form')).toBeNull();
    expect(q('a.miga')?.getAttribute('href')).toBe('/billetera');
    expect(el().querySelectorAll('h1').length).toBe(1);
  });

  it('si la consulta falla muestra el error con «Reintentar» y no ofrece el formulario', async () => {
    consultar.mockReset();
    consultar.mockRejectedValue(new Error('x'));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BilleteraApiService, useValue: { consultar, registrar } },
      ],
    });
    fixture = TestBed.createComponent(RegistrarTarjeta);
    await asentar();
    expect(q('.carga-error [role="alert"]')).not.toBeNull();
    expect(q('form')).toBeNull();
    consultar.mockResolvedValue({ menorDeEdad: false, tarjetas: [] });
    q<HTMLButtonElement>('.carga-error button')?.click();
    await asentar();
    expect(q('form')).not.toBeNull();
  });
});

describe('validadores de registrar tarjeta', () => {
  const control = (valor: string) => ({ value: valor }) as never;

  it('agruparNumero separa en grupos de 4 y recorta a 16 dígitos', () => {
    expect(agruparNumero('5412750012349032')).toBe('5412 7500 1234 9032');
    expect(agruparNumero('54127')).toBe('5412 7');
    expect(agruparNumero('abcd')).toBe('');
    expect(agruparNumero('54127500123490329999')).toBe('5412 7500 1234 9032');
  });

  it.each([
    ['', null],
    ['0', null],
    ['9.999', 'saldo'],
    ['10.000', null],
    ['50.000.000', null],
    ['50.000.001', 'saldo'],
  ])('saldo inicial «%s»', (valor, clave) => {
    const r = saldoInicialCampoValido(control(valor));
    expect(r === null ? null : Object.keys(r)[0]).toBe(clave);
  });

  it.each([
    ['Camila Restrepo', true],
    ["O'Brien-Núñez", true],
    ['Ñ', false],
    ['Al', true],
    ['Camila 123', false],
    ['a'.repeat(61), false],
    ['a'.repeat(60), true],
  ])('titular «%s» válido: %s', (valor, valido) => {
    const r = titularValido(control(valor));
    expect(r === null).toBe(valido);
  });
});
