import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { ClaseVuelo } from '../../../core/modelos/vuelo';
import { SelectorClase } from './selector-clase';

function vuelo(
  cuposEconomica: number,
  cuposPrimera: number,
  promocion: number | null = null,
): ResultadoBusqueda {
  const hora = {
    instante: '2026-11-21T04:45:00.000Z',
    fecha: '01/12/2026',
    hora: '07:00',
    ciudad: 'Bogotá',
    zona: 'UTC-5',
  };
  return {
    codigo: 1056,
    tipo: 'NACIONAL',
    origen: 'Bogotá',
    destino: 'Medellín',
    salida: hora,
    llegada: { ...hora, hora: '08:05', ciudad: 'Medellín' },
    duracionMinutos: 65,
    imagenUrl: '',
    promocion,
    clases: {
      ECONOMICA: {
        costo: 170000,
        precio: promocion === null ? 170000 : 153000,
        cupos: cuposEconomica,
      },
      PRIMERA: { costo: 355000, precio: promocion === null ? 355000 : 319500, cupos: cuposPrimera },
    },
  };
}

describe('SelectorClase (J1, X5, clarificación 6)', () => {
  let fixture: ComponentFixture<SelectorClase>;
  const cambios: ClaseVuelo[] = [];

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (e: Element = el()) => (e.textContent ?? '').replace(/\s+/g, ' ');
  const radios = () => Array.from(el().querySelectorAll<HTMLInputElement>('input[type="radio"]'));

  async function crear(v: ResultadoBusqueda, clase: ClaseVuelo, pasajeros = 3): Promise<void> {
    cambios.length = 0;
    fixture = TestBed.createComponent(SelectorClase);
    fixture.componentRef.setInput('vuelo', v);
    fixture.componentRef.setInput('pasajeros', pasajeros);
    fixture.componentRef.setInput('clase', clase);
    fixture.componentRef.setInput('nombre', 'clase-ida');
    fixture.componentInstance.cambio.subscribe((c) => cambios.push(c));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('es un radiogroup con las dos clases, su precio por tiquete y sus cupos', async () => {
    await crear(vuelo(85, 6), 'ECONOMICA');
    const grupo = el().querySelector('[role="radiogroup"]')!;
    expect(grupo.getAttribute('aria-label')).toBe('Clase del vuelo 1056');
    expect(radios().length).toBe(2);
    expect(texto()).toContain('Económica');
    expect(texto()).toContain('$ 170.000');
    expect(texto()).toContain('por tiquete · 85 cupos disponibles');
    expect(texto()).toContain('Primera clase');
    expect(texto()).toContain('por tiquete · 6 cupos disponibles');
    expect(radios().map((r) => r.checked)).toEqual([true, false]);
    expect(radios().every((r) => !r.disabled)).toBe(true);
  });

  it('con promoción muestra el precio original tachado, el porcentaje y el final', async () => {
    await crear(vuelo(85, 6, 10), 'PRIMERA');
    expect(el().querySelectorAll('s').length).toBe(2);
    expect(texto(el().querySelector('.promo')!)).toContain('-10 %');
    expect(texto()).toContain('$ 153.000');
    expect(texto()).toContain('$ 319.500');
    expect(radios().map((r) => r.checked)).toEqual([false, true]);
  });

  it('una clase sin cupos suficientes queda deshabilitada y dice por qué', async () => {
    await crear(vuelo(85, 0), 'ECONOMICA');
    const [economica, primera] = radios();
    expect(economica.disabled).toBe(false);
    expect(primera.disabled).toBe(true);
    expect(texto()).toContain('Sin cupos suficientes para 3 pasajeros (0 cupos)');
    const razon = el().querySelector(`#${primera.getAttribute('aria-describedby')}`);
    expect(razon?.textContent).toContain('Sin cupos suficientes');
  });

  it('con 1 pasajero y 1 cupo alcanza; con 2 pasajeros y 1 cupo no, y lo dice en singular', async () => {
    await crear(vuelo(1, 1), 'ECONOMICA', 1);
    expect(radios().every((r) => !r.disabled)).toBe(true);
    await crear(vuelo(1, 5), 'PRIMERA', 2);
    expect(radios()[0].disabled).toBe(true);
    expect(texto()).toContain('Sin cupos suficientes para 2 pasajeros (1 cupo)');
  });

  it('elegir la otra clase avisa al padre; elegir la ya elegida no avisa', async () => {
    await crear(vuelo(85, 6), 'ECONOMICA');
    radios()[0].dispatchEvent(new Event('change'));
    expect(cambios).toEqual([]);
    radios()[1].click();
    expect(cambios).toEqual(['PRIMERA']);
  });

  it('una clase deshabilitada no se puede elegir', async () => {
    await crear(vuelo(85, 0), 'ECONOMICA');
    radios()[1].click();
    radios()[1].dispatchEvent(new Event('change'));
    expect(cambios).toEqual([]);
  });

  it('los dos radios comparten nombre (flechas del teclado) y son alcanzables con Tab', async () => {
    await crear(vuelo(85, 6), 'ECONOMICA');
    expect(new Set(radios().map((r) => r.name))).toEqual(new Set(['clase-ida']));
    expect(radios().every((r) => r.tabIndex >= 0)).toBe(true);
  });
});
