import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { EtiquetaHistorial, HistorialItem } from '../../../core/modelos/reserva';
import { historialItem } from '../../../core/reservas/reservas-prueba';
import { TarjetaHistorial } from './tarjeta-historial';

@Component({
  imports: [TarjetaHistorial],
  template: '<app-tarjeta-historial [item]="item" />',
})
class Anfitrion {
  item: HistorialItem = historialItem();
}

describe('TarjetaHistorial (HU19-V3)', () => {
  function crear(item: HistorialItem) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Anfitrion);
    fixture.componentInstance.item = item;
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, texto: (el.textContent ?? '').replace(/\s+/g, ' ') };
  }

  it('muestra código, etiqueta, vuelo, salida, clase, pasajeros y total con «$» pegado', () => {
    const { el, texto } = crear(historialItem({ id: 'h9', codigo: 'R000345' }));
    expect(el.querySelector('.codigo-reserva')?.textContent).toBe('R000345');
    expect(texto).toContain('Realizada');
    expect(texto).toContain('Vuelo 1055 · Medellín → Bogotá');
    expect(texto).toContain('26/11/2026 · 06:40 UTC-5');
    expect(texto).toContain('Económica · 2 pasajeros');
    expect(texto).toContain('Total');
    expect(texto).toContain('$306.000');
  });

  it.each<[EtiquetaHistorial, string, string]>([
    ['VENCIDA', 'Vencida', 'event_busy'],
    ['CANCELADA', 'Cancelada', 'block'],
    ['REALIZADA', 'Realizada', 'check_circle'],
    ['CANCELADA_AEROLINEA', 'Cancelada por la aerolínea', 'error'],
    ['REEMBOLSADA_AUTOMATICAMENTE', 'Reembolsada automáticamente', 'currency_exchange'],
  ])('%s lleva su icono y su texto «%s»', (etiqueta, textoInsignia, icono) => {
    const { el } = crear(historialItem({ etiqueta }));
    const insignia = el.querySelector('app-insignia-reserva')!;
    expect(insignia.querySelector('mat-icon')?.textContent?.trim()).toBe(icono);
    expect(insignia.textContent).toContain(textoInsignia);
  });

  it('no tiene botones: solo el enlace al detalle con su nombre accesible', () => {
    const { el } = crear(historialItem({ id: 'h9', codigo: 'R000345' }));
    expect(el.querySelector('button')).toBeNull();
    const enlace = el.querySelector('a')!;
    expect(enlace.getAttribute('href')).toBe('/mis-viajes/h9');
    expect(enlace.getAttribute('aria-label')).toBe('Ver detalle de R000345');
  });
});
