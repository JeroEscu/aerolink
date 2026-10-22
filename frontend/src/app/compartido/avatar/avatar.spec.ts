import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Avatar } from './avatar';

@Component({
  imports: [Avatar],
  template: '<app-avatar [imagen]="imagen()" iniciales="CR" />',
})
class Anfitrion {
  readonly imagen = signal<string | null>(null);
}

describe('Avatar', () => {
  let fixture: ComponentFixture<Anfitrion>;
  const el = () => fixture.nativeElement as HTMLElement;
  const img = () => el().querySelector('img');
  const iniciales = () => el().querySelector('.avatar__iniciales');

  beforeEach(async () => {
    fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
  });

  it('con imagen muestra la imagen y no las iniciales', async () => {
    fixture.componentInstance.imagen.set('http://x/a.png');
    await fixture.whenStable();
    expect(img()?.getAttribute('src')).toBe('http://x/a.png');
    expect(img()?.getAttribute('alt')).toBe('');
    expect(iniciales()).toBeNull();
  });

  it('sin imagen muestra las iniciales', () => {
    expect(img()).toBeNull();
    expect(iniciales()?.textContent).toBe('CR');
  });

  it('si la imagen da error vuelve a las iniciales, y una URL nueva reintenta', async () => {
    fixture.componentInstance.imagen.set('http://x/rota.png');
    await fixture.whenStable();
    img()?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(img()).toBeNull();
    expect(iniciales()?.textContent).toBe('CR');

    fixture.componentInstance.imagen.set('http://x/nueva.png');
    await fixture.whenStable();
    expect(img()?.getAttribute('src')).toBe('http://x/nueva.png');
    expect(iniciales()).toBeNull();
  });
});
