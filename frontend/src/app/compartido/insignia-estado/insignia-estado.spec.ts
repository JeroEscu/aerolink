import { TestBed } from '@angular/core/testing';
import { EstadoAdministrador } from '../../core/modelos/administrador';
import { InsigniaEstado } from './insignia-estado';

describe('InsigniaEstado', () => {
  it.each([
    ['ACTIVO', 'Activo', 'check_circle'],
    ['BLOQUEADO', 'Bloqueado', 'lock'],
    ['DESACTIVADO', 'Desactivado', 'block'],
    ['PENDIENTE_REGISTRO', 'Pendiente', 'schedule'],
  ] as [EstadoAdministrador, string, string][])(
    '%s se muestra con icono y texto «%s»',
    async (estado, texto, icono) => {
      const fixture = TestBed.createComponent(InsigniaEstado);
      fixture.componentRef.setInput('estado', estado);
      await fixture.whenStable();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('span')?.textContent).toBe(texto);
      expect(el.querySelector('mat-icon')?.textContent?.trim()).toBe(icono);
      expect(el.querySelector('mat-icon')?.getAttribute('aria-hidden')).toBe('true');
    },
  );
});
