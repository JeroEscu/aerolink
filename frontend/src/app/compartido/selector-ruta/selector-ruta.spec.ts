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
