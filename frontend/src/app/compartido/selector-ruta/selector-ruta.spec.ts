import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { Ciudad } from '../../core/modelos/vuelo';
import { SelectorRuta } from './selector-ruta';

const ciudad = (id: string, nombre: string, codigoPais: string, hab: boolean): Ciudad => ({
  id,
  nombre,
  codigoPais,
  zonaHoraria: 'America/Bogota',
  habilitadaInternacional: hab,
  imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
});
const CIUDADES: Ciudad[] = [
  ciudad('pei', 'Pereira', 'CO', true),
  ciudad('bog', 'Bogotá', 'CO', true),
  ciudad('let', 'Leticia', 'CO', false),
  ciudad('mad', 'Madrid', 'ES', true),
];

@Component({
  imports: [SelectorRuta],
  template: '<app-selector-ruta [ciudades]="ciudades" [(origen)]="origen" [(destino)]="destino" />',
})
class Anfitrion {
  readonly ciudades = CIUDADES;
  readonly origen = signal('');
  readonly destino = signal('');
}

describe('SelectorRuta (B5)', () => {
  let fixture: ComponentFixture<Anfitrion>;
  let cargador: HarnessLoader;

  const lista = (id: string) => cargador.getHarness(MatSelectHarness.with({ selector: `#${id}` }));
  const opciones = async (id: string) => {
    const select = await lista(id);
    await select.open();
    const textos = await Promise.all((await select.getOptions()).map((o) => o.getText()));
    await select.close();
    return textos;
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(Anfitrion);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  });

  it('B5.1: «Cualquier origen» y «Cualquier destino» son la primera opción y dejan el valor vacío', async () => {
    expect((await opciones('ruta-origen'))[0]).toBe('Cualquier origen');
    expect((await opciones('ruta-destino'))[0]).toBe('Cualquier destino');

    await (await lista('ruta-origen')).clickOptions({ text: 'Pereira' });
    await (await lista('ruta-destino')).clickOptions({ text: 'Madrid' });
    expect(fixture.componentInstance.origen()).toBe('pei');
    expect(fixture.componentInstance.destino()).toBe('mad');

    await (await lista('ruta-origen')).clickOptions({ text: 'Cualquier origen' });
    await (await lista('ruta-destino')).clickOptions({ text: 'Cualquier destino' });
    expect(fixture.componentInstance.origen()).toBe('');
    expect(fixture.componentInstance.destino()).toBe('');
  });

  it('el destino solo ofrece rutas válidas y nunca el origen', async () => {
    await (await lista('ruta-origen')).clickOptions({ text: 'Leticia' });
    expect(await opciones('ruta-destino')).toEqual(['Cualquier destino', 'Pereira', 'Bogotá']);
  });

  it('B5.3: si el origen cambia a uno desde el que el destino no es válido, el destino se vacía', async () => {
    await (await lista('ruta-origen')).clickOptions({ text: 'Pereira' });
    await (await lista('ruta-destino')).clickOptions({ text: 'Madrid' });
    await (await lista('ruta-origen')).clickOptions({ text: 'Leticia' });
    expect(fixture.componentInstance.destino()).toBe('');
    expect(await (await lista('ruta-destino')).getValueText()).toBe('Cualquier destino');
  });

  it('si el destino sigue siendo válido, se conserva', async () => {
    await (await lista('ruta-origen')).clickOptions({ text: 'Pereira' });
    await (await lista('ruta-destino')).clickOptions({ text: 'Bogotá' });
    await (await lista('ruta-origen')).clickOptions({ text: 'Madrid' });
    expect(fixture.componentInstance.destino()).toBe('bog');
  });
});

@Component({
  imports: [SelectorRuta],
  template: `
    <app-selector-ruta
      [ciudades]="ciudades"
      [conCualquiera]="false"
      [errorOrigen]="errorOrigen()"
      [errorDestino]="errorDestino()"
      [(origen)]="origen"
      [(destino)]="destino"
    />
  `,
})
class AnfitrionObligatorio {
  readonly ciudades = CIUDADES;
  readonly origen = signal('');
  readonly destino = signal('');
  readonly errorOrigen = signal('');
  readonly errorDestino = signal('');
}

describe('SelectorRuta sin «Cualquier…» (B2.4 de la 014)', () => {
  let fixture: ComponentFixture<AnfitrionObligatorio>;
  let cargador: HarnessLoader;

  const lista = (id: string) => cargador.getHarness(MatSelectHarness.with({ selector: `#${id}` }));
  const opciones = async (id: string) => {
    const select = await lista(id);
    await select.open();
    const textos = await Promise.all((await select.getOptions()).map((o) => o.getText()));
    await select.close();
    return textos;
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(async () => {
    fixture = TestBed.createComponent(AnfitrionObligatorio);
    cargador = TestbedHarnessEnvironment.loader(fixture);
    await fixture.whenStable();
  });

  it('ninguna lista ofrece «Cualquier origen» ni «Cualquier destino» y los campos quedan sin elegir', async () => {
    expect(await opciones('ruta-origen')).toEqual(['Pereira', 'Bogotá', 'Leticia', 'Madrid']);
    expect(await opciones('ruta-destino')).toEqual(['Pereira', 'Bogotá', 'Leticia', 'Madrid']);
    expect(await (await lista('ruta-origen')).getValueText()).toBe('Ciudad');
    expect(fixture.componentInstance.origen()).toBe('');
    expect(el().querySelector('mat-select')?.textContent).toContain('Ciudad');
  });

  it('sin origen el destino lista todas las ciudades; con origen, nunca esa ciudad ni rutas inválidas', async () => {
    expect(await opciones('ruta-destino')).toContain('Madrid');
    await (await lista('ruta-origen')).clickOptions({ text: 'Leticia' });
    expect(await opciones('ruta-destino')).toEqual(['Pereira', 'Bogotá']);
  });

  it('elegir un origen que no forma ruta con el destino vacía el destino', async () => {
    await (await lista('ruta-destino')).clickOptions({ text: 'Madrid' });
    expect(fixture.componentInstance.destino()).toBe('mad');
    await (await lista('ruta-origen')).clickOptions({ text: 'Leticia' });
    expect(fixture.componentInstance.destino()).toBe('');
    expect(await (await lista('ruta-destino')).getValueText()).toBe('Ciudad');
  });

  it('un error por campo se muestra bajo ese campo, en una línea, con icono, y marca el campo', async () => {
    expect(el().querySelector('mat-error')).toBeNull();
    fixture.componentInstance.errorOrigen.set('Elige el origen');
    await fixture.whenStable();
    fixture.detectChanges();
    const errores = Array.from(el().querySelectorAll('mat-error'));
    expect(errores.length).toBe(1);
    expect(texto(errores[0])).toContain('Elige el origen');
    expect(errores[0].querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    expect(el().querySelector('#ruta-origen')?.getAttribute('aria-invalid')).toBe('true');
    expect(el().querySelector('#ruta-destino')?.getAttribute('aria-invalid')).toBe('false');

    fixture.componentInstance.errorDestino.set('Elige el destino');
    fixture.componentInstance.errorOrigen.set('');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(texto(el())).toContain('Elige el destino');
    expect(texto(el())).not.toContain('Elige el origen');
    expect(el().querySelector('#ruta-origen')?.getAttribute('aria-invalid')).toBe('false');
    expect(el().querySelector('#ruta-destino')?.getAttribute('aria-invalid')).toBe('true');
  });
});
