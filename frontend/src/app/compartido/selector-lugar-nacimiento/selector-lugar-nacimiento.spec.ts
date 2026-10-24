import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { MatSelectHarness } from '@angular/material/select/testing';
import { vi } from 'vitest';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import { Ubicacion } from '../../core/modelos/ubicacion';
import { UbicacionesApiService } from '../../core/ubicaciones/ubicaciones-api.service';
import {
  agregarLugarNacimiento,
  crearControlesLugar,
  MENSAJE_ELIGE_DEPARTAMENTO,
  MENSAJE_LISTAS_PENDIENTES,
} from './lugar-nacimiento';
import { MENSAJE_ERROR_LISTA, SelectorLugarNacimiento } from './selector-lugar-nacimiento';

const PAISES: Ubicacion[] = [
  { codigo: 'CO', nombre: 'Colombia' },
  { codigo: 'ES', nombre: 'España' },
  { codigo: 'MX', nombre: 'México' },
];
const DEPARTAMENTOS: Ubicacion[] = [
  { codigo: '05', nombre: 'Antioquia' },
  { codigo: '66', nombre: 'Risaralda' },
];
const MUNICIPIOS: Record<string, Ubicacion[]> = {
  '05': [{ codigo: '05001', nombre: 'Medellín' }],
  '66': [
    { codigo: '66001', nombre: 'Pereira' },
    { codigo: '66682', nombre: 'Santa Rosa de Cabal' },
  ],
};

@Component({
  imports: [SelectorLugarNacimiento],
  template: '<app-selector-lugar-nacimiento [grupo]="grupo" />',
})
class Anfitrion {
  readonly servidor = new ErroresServidor();
  readonly grupo = new FormGroup(crearControlesLugar(this.servidor));
}

describe('SelectorLugarNacimiento (CC1)', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let cargador: HarnessLoader;
  let api: {
    paises: ReturnType<typeof vi.fn>;
    departamentos: ReturnType<typeof vi.fn>;
    municipios: ReturnType<typeof vi.fn>;
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const grupo = () => fixture.componentInstance.grupo;
  const lista = (id: string) => cargador.getHarness(MatSelectHarness.with({ selector: `#${id}` }));

  async function elegir(id: string, opcion: string): Promise<void> {
    await (await lista(id)).clickOptions({ text: opcion });
    await fixture.whenStable();
  }

  async function crear(): Promise<void> {
    TestBed.configureTestingModule({
      providers: [{ provide: UbicacionesApiService, useValue: api }],
    });
    fixture = TestBed.createComponent(Anfitrion);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  }

  beforeEach(() => {
    api = {
      paises: vi.fn(() => Promise.resolve(PAISES)),
      departamentos: vi.fn(() => Promise.resolve(DEPARTAMENTOS)),
      municipios: vi.fn((codigo: string) => Promise.resolve(MUNICIPIOS[codigo] ?? [])),
    };
  });

  describe('HU-1.1: estado inicial', () => {
    beforeEach(() => crear());

    it('muestra Colombia elegida, departamento habilitado y municipio deshabilitado', async () => {
      expect(await (await lista('pais-nacimiento')).getValueText()).toBe('Colombia');
      expect(await (await lista('departamento-nacimiento')).isDisabled()).toBe(false);
      const municipio = await lista('municipio-nacimiento');
      expect(await municipio.isDisabled()).toBe(true);
      expect(el().textContent).not.toContain('Cargando…');
    });

    it('no hay campos de texto para el lugar', () => {
      expect(el().querySelectorAll('input').length).toBe(0);
    });

    it('lista los departamentos y los países en el orden recibido', async () => {
      const departamento = await lista('departamento-nacimiento');
      await departamento.open();
      const nombres = await Promise.all((await departamento.getOptions()).map((o) => o.getText()));
      expect(nombres).toEqual(['Antioquia', 'Risaralda']);
      await departamento.close();
      const pais = await lista('pais-nacimiento');
      await pais.open();
      expect((await pais.getOptions()).length).toBe(3);
    });
  });

  describe('HU-1.2: departamento y municipio encadenados', () => {
    beforeEach(() => crear());

    it('al elegir Risaralda, el municipio se habilita con solo sus municipios', async () => {
      await elegir('departamento-nacimiento', 'Risaralda');
      expect(api.municipios).toHaveBeenCalledWith('66');
      const municipio = await lista('municipio-nacimiento');
      expect(await municipio.isDisabled()).toBe(false);
      await municipio.open();
      const nombres = await Promise.all((await municipio.getOptions()).map((o) => o.getText()));
      expect(nombres).toEqual(['Pereira', 'Santa Rosa de Cabal']);
    });

    it('cambiar de departamento borra el municipio elegido', async () => {
      await elegir('departamento-nacimiento', 'Risaralda');
      await elegir('municipio-nacimiento', 'Pereira');
      expect(grupo().controls.municipioNacimiento.value).toBe('66001');

      await elegir('departamento-nacimiento', 'Antioquia');
      expect(grupo().controls.municipioNacimiento.value).toBe('');
      const municipio = await lista('municipio-nacimiento');
      await municipio.open();
      expect(await Promise.all((await municipio.getOptions()).map((o) => o.getText()))).toEqual([
        'Medellín',
      ]);
    });
  });

  describe('HU-1.3: otro país', () => {
    beforeEach(() => crear());

    it('deshabilita y vacía departamento y municipio, y explica por qué', async () => {
      await elegir('departamento-nacimiento', 'Risaralda');
      await elegir('municipio-nacimiento', 'Pereira');
      await elegir('pais-nacimiento', 'España');

      expect(grupo().controls.departamentoNacimiento.value).toBe('');
      expect(grupo().controls.municipioNacimiento.value).toBe('');
      expect(await (await lista('departamento-nacimiento')).isDisabled()).toBe(true);
      expect(await (await lista('municipio-nacimiento')).isDisabled()).toBe(true);
      expect(el().querySelector('#lugar-ayuda')?.textContent).toContain(
        'Solo se piden si naciste en Colombia.',
      );
    });

    it('con otro país el grupo es válido sin departamento ni municipio', async () => {
      await elegir('pais-nacimiento', 'México');
      expect(grupo().valid).toBe(true);
      expect(grupo().getRawValue()).toEqual({
        paisNacimiento: 'MX',
        departamentoNacimiento: '',
        municipioNacimiento: '',
      });
    });

    it('volver a Colombia habilita el departamento vacío y exige elegirlo', async () => {
      await elegir('pais-nacimiento', 'México');
      await elegir('pais-nacimiento', 'Colombia');
      expect(await (await lista('departamento-nacimiento')).isDisabled()).toBe(false);
      expect(grupo().valid).toBe(false);
      grupo().markAllAsTouched();
      await fixture.whenStable();
      expect(el().textContent).toContain(MENSAJE_ELIGE_DEPARTAMENTO);
    });
  });

  describe('validación con Colombia', () => {
    beforeEach(() => crear());

    it('sin departamento ni municipio no es válido; completo sí', async () => {
      expect(grupo().valid).toBe(false);
      await elegir('departamento-nacimiento', 'Risaralda');
      expect(grupo().valid).toBe(false);
      await elegir('municipio-nacimiento', 'Santa Rosa de Cabal');
      expect(grupo().valid).toBe(true);
    });

    it('un error del servidor se muestra bajo el campo', async () => {
      await elegir('departamento-nacimiento', 'Risaralda');
      await elegir('municipio-nacimiento', 'Pereira');
      const control = grupo().controls.municipioNacimiento;
      fixture.componentInstance.servidor.poner(
        'municipioNacimiento',
        control,
        'Elige un municipio del departamento elegido.',
      );
      await fixture.whenStable();
      expect(el().querySelector('mat-error')?.textContent).toContain(
        'Elige un municipio del departamento elegido.',
      );
    });
  });

  describe('carga de listas', () => {
    it('mientras carga muestra «Cargando…» y el grupo no es válido', async () => {
      api.paises.mockReturnValue(new Promise(() => undefined));
      await crear();
      expect(el().textContent).toContain('Cargando…');
      expect(await (await lista('departamento-nacimiento')).isDisabled()).toBe(true);
      expect(grupo().controls.paisNacimiento.errors?.['listas']?.mensaje).toBe(
        MENSAJE_LISTAS_PENDIENTES,
      );
    });

    it('si falla muestra el aviso con «Reintentar» y no deja enviar; al reintentar carga', async () => {
      api.paises.mockRejectedValueOnce(new Error('sin red'));
      await crear();
      expect(el().querySelector('app-aviso[role="alert"]')?.textContent).toContain(
        MENSAJE_ERROR_LISTA,
      );
      expect(grupo().valid).toBe(false);
      expect(await (await lista('departamento-nacimiento')).isDisabled()).toBe(true);

      const boton = Array.from(el().querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Reintentar'),
      );
      expect(boton).toBeTruthy();
      boton?.click();
      await fixture.whenStable();

      expect(el().querySelector('app-aviso')).toBeNull();
      expect(await (await lista('departamento-nacimiento')).isDisabled()).toBe(false);
      expect(grupo().controls.paisNacimiento.errors).toBeNull();
    });

    it('si falla la lista de municipios también muestra «Reintentar»', async () => {
      await crear();
      api.municipios.mockRejectedValueOnce(new Error('sin red'));
      await elegir('departamento-nacimiento', 'Risaralda');
      expect(el().querySelector('app-aviso[role="alert"]')?.textContent).toContain(
        MENSAJE_ERROR_LISTA,
      );
    });
  });

  describe('al volver a un paso con datos ya elegidos', () => {
    it('conserva el departamento y el municipio', async () => {
      await crear();
      await elegir('departamento-nacimiento', 'Risaralda');
      await elegir('municipio-nacimiento', 'Pereira');

      const nuevo = TestBed.createComponent(Anfitrion);
      nuevo.componentInstance.grupo.setValue({
        paisNacimiento: 'CO',
        departamentoNacimiento: '66',
        municipioNacimiento: '66001',
      });
      await nuevo.whenStable();
      const harness = await TestbedHarnessEnvironment.loader(nuevo).getHarness(
        MatSelectHarness.with({ selector: '#municipio-nacimiento' }),
      );
      expect(await harness.getValueText()).toBe('Pereira');
      expect(await harness.isDisabled()).toBe(false);
    });
  });
});

describe('agregarLugarNacimiento', () => {
  it('con Colombia envía los tres campos', () => {
    const cuerpo = new FormData();
    agregarLugarNacimiento(cuerpo, {
      paisNacimiento: 'CO',
      departamentoNacimiento: '66',
      municipioNacimiento: '66682',
    });
    expect(Object.fromEntries(cuerpo.entries())).toEqual({
      paisNacimiento: 'CO',
      departamentoNacimiento: '66',
      municipioNacimiento: '66682',
    });
  });

  it('con otro país envía solo el país', () => {
    const cuerpo = new FormData();
    agregarLugarNacimiento(cuerpo, {
      paisNacimiento: 'ES',
      departamentoNacimiento: '66',
      municipioNacimiento: '66682',
    });
    expect(Object.fromEntries(cuerpo.entries())).toEqual({ paisNacimiento: 'ES' });
  });
});
