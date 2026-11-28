import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MensajeMuro } from '../../core/modelos/mensaje';
import { MuroMensajes } from './muro-mensajes';

const mensajes: MensajeMuro[] = [
  {
    id: 'm1',
    contenido: 'Hola <b>negrita</b>\nsegunda línea',
    fechaHora: '2026-11-20T14:12:00.000Z',
    estado: 'RESPONDIDO',
    respuesta: {
      id: 'r1',
      contenido: 'Respuesta',
      fechaHora: '2026-11-20T15:05:00.000Z',
      respondidoPor: 'Carlos Medina Ruiz',
      nueva: true,
    },
  },
  {
    id: 'm2',
    contenido: 'Pendiente uno',
    fechaHora: '2026-11-27T16:20:00.000Z',
    estado: 'PENDIENTE',
    respuesta: null,
  },
];

@Component({
  imports: [MuroMensajes],
  template: '<app-muro-mensajes [mensajes]="lista" [resaltado]="resaltado" />',
})
class Anfitrion {
  lista = mensajes;
  resaltado: string | null = 'm2';
}

describe('MuroMensajes', () => {
  function montar(): HTMLElement {
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('muestra cada mensaje con su estado y la fecha en hora de Colombia', () => {
    const el = montar();
    const textos = el.textContent ?? '';
    expect(textos).toContain('Respondido');
    expect(textos).toContain('Pendiente');
    expect(textos).toContain('20/11/2026 · 09:12');
  });

  it('la respuesta lleva quién respondió, su fecha y la insignia «Nueva»', () => {
    const el = montar();
    const respuesta = el.querySelector('.burbuja--respuesta') as HTMLElement;
    expect(respuesta.textContent).toContain('Respondido por');
    expect(respuesta.querySelector('strong')?.textContent).toBe('Carlos Medina Ruiz');
    expect(respuesta.textContent).toContain('20/11/2026 · 10:05');
    expect(respuesta.textContent).toContain('Nueva');
  });

  it('muestra el texto plano, sin interpretar HTML', () => {
    const el = montar();
    expect(el.querySelector('.burbuja--mensaje b')).toBeNull();
    expect(el.querySelector('.burbuja--mensaje .texto')?.textContent).toContain(
      'Hola <b>negrita</b>',
    );
  });

  it('resalta el mensaje elegido', () => {
    const el = montar();
    const resaltadas = el.querySelectorAll('.burbuja--resaltada');
    expect(resaltadas.length).toBe(1);
    expect(resaltadas[0].textContent).toContain('Pendiente uno');
  });

  it('mantiene el orden recibido (más antiguo arriba)', () => {
    const el = montar();
    const orden = Array.from(el.querySelectorAll('.burbuja--mensaje .texto')).map((t) =>
      t.textContent?.trim(),
    );
    expect(orden[0]).toContain('Hola');
    expect(orden[1]).toContain('Pendiente uno');
  });
});
