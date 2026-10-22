import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReglasContrasena } from './reglas-contrasena';

describe('ReglasContrasena', () => {
  let fixture: ComponentFixture<ReglasContrasena>;

  const items = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('li'));
  const cumplen = () => items().map((li) => li.classList.contains('regla--cumple'));

  async function escribir(valor: string): Promise<void> {
    fixture.componentRef.setInput('valor', valor);
    await fixture.whenStable();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(ReglasContrasena);
    await fixture.whenStable();
  });

  it('muestra las 5 reglas, ninguna cumplida al empezar', () => {
    expect(items().map((li) => li.querySelector('span')?.firstChild?.textContent?.trim())).toEqual([
      '8 a 64 caracteres',
      'Mayúscula',
      'Minúscula',
      'Número',
      'Carácter especial',
    ]);
    expect(cumplen()).toEqual([false, false, false, false, false]);
  });

  it('marca cada regla en vivo según lo que se escribe', async () => {
    await escribir('a');
    expect(cumplen()).toEqual([false, false, true, false, false]);
    await escribir('aB');
    expect(cumplen()).toEqual([false, true, true, false, false]);
    await escribir('aB1');
    expect(cumplen()).toEqual([false, true, true, true, false]);
    await escribir('aB1!');
    expect(cumplen()).toEqual([false, true, true, true, true]);
    await escribir('aB1!aaaa');
    expect(cumplen()).toEqual([true, true, true, true, true]);
  });

  it('el estado no depende solo del color: cada regla anuncia «cumple» o «falta»', async () => {
    expect(items()[0].textContent).toContain('falta');
    await escribir('Abc12345!');
    expect(items().every((li) => li.textContent?.includes('cumple'))).toBe(true);
  });

  it('el espacio cuenta como carácter especial y la Ñ como mayúscula', async () => {
    await escribir('Ñ a');
    expect(cumplen()).toEqual([false, true, true, false, true]);
  });
});
