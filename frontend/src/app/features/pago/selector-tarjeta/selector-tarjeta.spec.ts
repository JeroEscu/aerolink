import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Tarjeta } from '../../../core/modelos/billetera';
import { SelectorTarjeta } from './selector-tarjeta';

const t = (parcial: Partial<Tarjeta>): Tarjeta => ({
  id: 'a',
  tipo: 'DEBITO',
  ultimos4: '4417',
  titular: 'Camila Restrepo',
  vencimiento: '2028-08',
  vencida: false,
  saldo: '1485000',
  ...parcial,
});

describe('SelectorTarjeta (HU17-V9)', () => {
  let fixture: ComponentFixture<SelectorTarjeta>;
  const elegidas: string[] = [];
  const el = () => fixture.nativeElement as HTMLElement;
  const radios = () => Array.from(el().querySelectorAll<HTMLInputElement>('input[type="radio"]'));
  const texto = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();

  async function crear(seleccionada: string | null, deshabilitado = false): Promise<void> {
    fixture = TestBed.createComponent(SelectorTarjeta);
    fixture.componentRef.setInput('tarjetas', [
      t({}),
      t({ id: 'b', tipo: 'CREDITO', ultimos4: '9032', vencimiento: '2029-03', saldo: '320000' }),
      t({ id: 'c', ultimos4: '2288', vencimiento: '2026-05', vencida: true, saldo: '285000' }),
    ]);
    fixture.componentRef.setInput('seleccionada', seleccionada);
    fixture.componentRef.setInput('deshabilitado', deshabilitado);
    fixture.componentInstance.seleccion.subscribe((id) => elegidas.push(id));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => (elegidas.length = 0));

  it('es un grupo de opciones con nombre; muestra tipo, últimos 4, vencimiento y saldo', async () => {
    await crear('a');
    expect(el().querySelector('mat-radio-group')!.getAttribute('aria-label')).toBe(
      'Tarjeta de pago',
    );
    const opciones = Array.from(el().querySelectorAll('.opcion')).map(texto);
    expect(opciones[0]).toContain('Débito •••• 4417');
    expect(opciones[0]).toContain('Vence 08/2028');
    expect(opciones[0]).toContain('Saldo $ 1.485.000');
    expect(opciones[1]).toContain('Crédito •••• 9032');
  });

  it('la elegida está marcada y tiene la clase de tarjeta elegida', async () => {
    await crear('b');
    expect(radios().map((r) => r.checked)).toEqual([false, true, false]);
    expect(el().querySelectorAll('.opcion--elegida').length).toBe(1);
    expect(el().querySelectorAll('.opcion--elegida')[0].textContent).toContain('9032');
  });

  it('la vencida está deshabilitada, dice «Venció» y lleva la insignia «Vencida»', async () => {
    await crear('a');
    expect(radios().map((r) => r.disabled)).toEqual([false, false, true]);
    const vencida = texto(el().querySelector('.opcion--vencida')!);
    expect(vencida).toContain('Venció 05/2026');
    expect(vencida).toContain('Vencida');
  });

  it('elegir una vigente avisa su id; la vencida no se puede elegir', async () => {
    await crear('a');
    radios()[1].click();
    expect(elegidas).toEqual(['b']);
    radios()[2].click();
    expect(elegidas).toEqual(['b']);
  });

  it('deshabilitado (mientras se paga) no deja cambiar de tarjeta', async () => {
    await crear('a', true);
    expect(radios().every((r) => r.disabled)).toBe(true);
  });

  it('se puede elegir con el teclado (la opción recibe foco)', async () => {
    await crear('a');
    radios()[0].focus();
    expect(document.activeElement).toBe(radios()[0]);
  });
});
