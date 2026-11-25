import { TestBed } from '@angular/core/testing';
import { EtiquetaReserva } from '../../core/modelos/reserva';
import { InsigniaReserva } from './insignia-reserva';

describe('InsigniaReserva', () => {
  it.each<[EtiquetaReserva, string, string]>([
    ['RESERVADA', 'Reservada', 'schedule'],
    ['VENCIDA', 'Vencida', 'event_busy'],
    ['CANCELADA', 'Cancelada', 'block'],
    ['PAGADA', 'Pagada', 'check_circle'],
    ['REALIZADA', 'Realizada', 'check_circle'],
    ['CANCELADA_AEROLINEA', 'Cancelada por la aerolínea', 'error'],
    ['ELIGE_SOLUCION', 'Elige tu solución', 'pending_actions'],
    ['REEMBOLSADA_AUTOMATICAMENTE', 'Reembolsada automáticamente', 'currency_exchange'],
  ])('%s muestra icono y texto «%s»', (etiqueta, texto, icono) => {
    const fixture = TestBed.createComponent(InsigniaReserva);
    fixture.componentRef.setInput('etiqueta', etiqueta);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe(icono);
    expect(el.querySelector('span')?.textContent?.trim()).toBe(texto);
    expect(el.classList).toContain(`insignia--${etiqueta.toLowerCase()}`);
    expect(el.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
  });
});
