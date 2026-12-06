import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ContenidoBot } from '../../core/modelos/chatbot';
import { RespuestaChatbot } from './respuesta-chatbot';

const vuelo = (codigo: number) => ({
  codigo,
  tipo: 'NACIONAL' as const,
  origen: 'Pereira',
  destino: 'Madrid',
  salida: {
    instante: '2026-12-08T03:30:00.000Z',
    fecha: '08/12/2026',
    hora: '22:30',
    ciudad: 'Pereira',
    zona: 'UTC-5',
  },
  precioDesde: 3500000,
});

describe('RespuestaChatbot', () => {
  let fixture: ComponentFixture<RespuestaChatbot>;
  const el = () => fixture.nativeElement as HTMLElement;
  const botones = () => [...el().querySelectorAll('button')];
  const boton = (texto: string) =>
    botones().find((b) => b.textContent?.includes(texto)) as HTMLButtonElement;

  function montar(contenido: ContenidoBot): void {
    fixture = TestBed.createComponent(RespuestaChatbot);
    fixture.componentRef.setInput('contenido', contenido);
    fixture.detectChanges();
  }

  it('pinta un párrafo con partes y deja las negritas en <span class="negrita">', () => {
    montar({
      bloques: [
        {
          tipo: 'PARRAFO',
          partes: [
            { texto: 'La reserva vale ' },
            { texto: '24 horas', negrita: true },
            { texto: '.' },
          ],
        },
      ],
      acciones: [],
      vuelos: [],
    });
    expect(el().querySelector('.mensaje__texto')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'La reserva vale 24 horas.',
    );
    expect(el().querySelector('.negrita')?.textContent).toBe('24 horas');
  });

  it('no interpreta HTML: un texto con etiquetas se ve literal', () => {
    montar({
      bloques: [
        { tipo: 'PARRAFO', partes: [{ texto: '<img src=x onerror=alert(1)><b>hola</b>' }] },
      ],
      acciones: [],
      vuelos: [],
    });
    expect(el().querySelector('img')).toBeNull();
    expect(el().querySelector('b')).toBeNull();
    expect(el().textContent).toContain('<img src=x onerror=alert(1)><b>hola</b>');
  });

  it('pinta una lista con título y elementos', () => {
    montar({
      bloques: [
        {
          tipo: 'LISTA',
          titulo: 'Plazos y límites',
          elementos: [
            [{ texto: 'Máximo ' }, { texto: '5 tiquetes', negrita: true }],
            [{ texto: 'Otro' }],
          ],
        },
      ],
      acciones: [],
      vuelos: [],
    });
    expect(el().querySelector('.mensaje__titulo')?.textContent).toBe('Plazos y límites');
    const items = el().querySelectorAll('li');
    expect(items).toHaveLength(2);
    expect(items[0].querySelector('.negrita')?.textContent).toBe('5 tiquetes');
  });

  it('MENU pinta los 5 botones y emite la opción elegida', () => {
    montar({ bloques: [], acciones: [{ tipo: 'MENU' }], vuelos: [] });
    expect(botones().map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'search Buscar vuelos',
      'shopping_cart Cómo reservar y comprar',
      'sell Promociones',
      'hourglass_top Plazos y límites',
      'payments Pagos',
    ]);
    const emitidas: string[] = [];
    fixture.componentInstance.elegirOpcion.subscribe((o) => emitidas.push(o.boton));
    boton('Plazos y límites').click();
    expect(emitidas).toEqual(['PLAZOS']);
  });

  it('las acciones salen en el orden en que llegan, con los textos de plan §5.4', () => {
    montar({
      bloques: [],
      acciones: [
        { tipo: 'ENLACE', destino: 'CHECK_IN' },
        { tipo: 'ENLACE', destino: 'INICIAR_SESION' },
        { tipo: 'ENLACE', destino: 'REGISTRARSE' },
        { tipo: 'ENLACE', destino: 'PROMOCIONES' },
        { tipo: 'BUSCAR_DE_NUEVO' },
        { tipo: 'OMITIR_FECHA' },
        { tipo: 'VOLVER_AL_MENU' },
      ],
      vuelos: [],
    });
    expect(botones().map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'airplane_ticket Hacer check-in',
      'person Iniciar sesión',
      'how_to_reg Registrarse',
      'sell Ver promociones',
      'search Buscar otros vuelos',
      'event_busy Omitir fecha',
      'arrow_back Volver al menú',
    ]);
  });

  it('cada acción emite su evento', () => {
    montar({
      bloques: [],
      acciones: [
        { tipo: 'ENLACE', destino: 'CARRITO' },
        { tipo: 'BUSCAR_DE_NUEVO' },
        { tipo: 'OMITIR_FECHA' },
        { tipo: 'VOLVER_AL_MENU' },
      ],
      vuelos: [],
    });
    const c = fixture.componentInstance;
    const eventos: string[] = [];
    c.abrirEnlace.subscribe((d) => eventos.push('enlace:' + d));
    c.buscarDeNuevo.subscribe(() => eventos.push('buscar'));
    c.omitirFecha.subscribe(() => eventos.push('omitir'));
    c.volverAlMenu.subscribe(() => eventos.push('volver'));
    boton('Ir al carrito').click();
    boton('Buscar otros vuelos').click();
    boton('Omitir fecha').click();
    boton('Volver al menú').click();
    expect(eventos).toEqual(['enlace:CARRITO', 'buscar', 'omitir', 'volver']);
  });

  it('«Ver todos en Buscar vuelos» emite sus criterios', () => {
    montar({
      bloques: [],
      acciones: [{ tipo: 'VER_TODOS', criterios: { codigo: 12 } }],
      vuelos: [],
    });
    const recibidos: object[] = [];
    fixture.componentInstance.verTodos.subscribe((c) => recibidos.push(c));
    boton('Ver todos en Buscar vuelos').click();
    expect(recibidos).toEqual([{ codigo: 12 }]);
  });

  it('una tarjeta de vuelo muestra ruta, código, salida con zona, precio y «Ver vuelo»', () => {
    montar({ bloques: [], acciones: [], vuelos: [vuelo(1044)] });
    const texto = el().querySelector('.vuelo')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(texto).toContain('Pereira');
    expect(texto).toContain('Madrid');
    expect(texto).toContain('Vuelo 1044');
    expect(texto).toContain('08/12/2026 · 22:30 · Pereira, UTC-5');
    expect(texto).toContain('Desde $3.500.000');
    const ver = boton('Ver vuelo');
    expect(ver.getAttribute('aria-label')).toBe('Ver vuelo 1044');
    const codigos: number[] = [];
    fixture.componentInstance.verVuelo.subscribe((c) => codigos.push(c));
    ver.click();
    expect(codigos).toEqual([1044]);
  });

  it('pinta una tarjeta por vuelo', () => {
    montar({ bloques: [], acciones: [], vuelos: [vuelo(1), vuelo(2), vuelo(3)] });
    expect(el().querySelectorAll('.vuelo')).toHaveLength(3);
  });
});
