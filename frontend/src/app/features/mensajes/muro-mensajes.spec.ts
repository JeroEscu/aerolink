import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MensajeMuro } from '../../core/modelos/mensaje';
import { provideRouter } from '@angular/router';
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

  it('la marca muestra «Marcado como atendido por» sin «Nueva» y sin insignia de respuesta', () => {
    const fixture = TestBed.createComponent(MuroMensajes);
    fixture.componentRef.setInput('mensajes', [
      {
        id: 'm3',
        contenido: 'Atendido por teléfono',
        fechaHora: '2026-11-27T16:20:00.000Z',
        estado: 'RESPONDIDO',
        respuesta: null,
        marcado: { por: 'Carlos Medina Ruiz', fechaHora: '2026-11-28T10:00:00.000Z' },
      },
    ]);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.nota')?.textContent).toContain(
      'Marcado como atendido por Carlos Medina Ruiz',
    );
    expect(el.textContent).not.toContain('Nueva');
    expect(el.querySelector('.burbuja--respuesta')).toBeNull();
  });

  it('con enlaceDe los no resaltados son enlaces y el resaltado lleva aria-current', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(MuroMensajes);
    fixture.componentRef.setInput('mensajes', mensajes);
    fixture.componentRef.setInput('resaltado', 'm2');
    fixture.componentRef.setInput('enlaceDe', (id: string) => `/admin/mensajes/${id}`);
    fixture.componentRef.setInput('estadoEnlace', { volverA: '/admin/mensajes' });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const enlaces = el.querySelectorAll('a.enlace-mensaje');
    expect(enlaces.length).toBe(1);
    expect(enlaces[0].getAttribute('href')).toBe('/admin/mensajes/m1');
    expect(enlaces[0].getAttribute('aria-label')).toMatch(/^Abrir mensaje del .*, Respondido$/);
    expect(el.querySelector('.burbuja--resaltada')?.getAttribute('aria-current')).toBe('page');
  });

  it('sin enlaceDe (panel del cliente) no hay enlaces', () => {
    const fixture = TestBed.createComponent(MuroMensajes);
    fixture.componentRef.setInput('mensajes', mensajes);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('a')).toBeNull();
  });
});
