import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OrdenBusqueda, PaginaBusqueda, ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { AccionTarjeta } from '../tarjeta-resultado/tarjeta-resultado';
import { ListaResultados } from './lista-resultados';

const hora = (h: string, ciudad: string) => ({
  instante: '2026-11-21T04:45:00.000Z',
  fecha: '31/10/2026',
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

function resultado(codigo: number): ResultadoBusqueda {
  return {
    codigo,
    tipo: 'NACIONAL',
    origen: 'Bogotá',
    destino: 'Medellín',
    salida: hora('14:20', 'Bogotá'),
    llegada: hora('15:10', 'Medellín'),
    duracionMinutos: 50,
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
    promocion: null,
    clases: {
      ECONOMICA: { costo: 185000, precio: 185000, cupos: 61 },
      PRIMERA: { costo: 410000, precio: 410000, cupos: 14 },
    },
  };
}

function pagina(codigos: number[], total = codigos.length, numero = 1): PaginaBusqueda {
  return { elementos: codigos.map(resultado), total, pagina: numero, tamano: 10 };
}

@Component({
  imports: [ListaResultados],
  template: `
    <app-lista-resultados
      [pagina]="datos()"
      [orden]="orden()"
      [volverA]="volverA()"
      [accion]="accion()"
      (ordenar)="ordenados.push($event)"
      (cambiarPagina)="paginas.push($event)"
      (elegir)="acciones.push($event)"
    >
      <p class="vacio-del-padre">Sin vuelos aquí</p>
    </app-lista-resultados>
  `,
})
class Anfitrion {
  datos = signal(pagina([1008, 1011], 23));
  orden = signal<OrdenBusqueda>('SALIDA');
  volverA = signal('/vuelos?clase=PRIMERA');
  accion = signal<AccionTarjeta>('NINGUNA');
  ordenados: string[] = [];
  paginas: number[] = [];
  acciones: number[] = [];
}

describe('ListaResultados', () => {
  let fixture: ComponentFixture<Anfitrion>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ');
  const botonPrecio = () => el().querySelectorAll<HTMLButtonElement>('.orden__boton')[1];
  const botonSalida = () => el().querySelectorAll<HTMLButtonElement>('.orden__boton')[0];

  async function crear(): Promise<Anfitrion> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(Anfitrion);
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  async function cambiar(f: (a: Anfitrion) => void): Promise<void> {
    f(fixture.componentInstance);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('muestra el conteo «Mostrando a–b de N», las tarjetas y el paginador', async () => {
    await crear();
    expect(texto(el().querySelector('.resultados__conteo')!)).toBe('Mostrando 1–10 de 23 vuelos');
    expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(2);
    expect(el().querySelector('app-paginador-numerado')).not.toBeNull();
    expect(el().querySelector('.vacio-del-padre')).toBeNull();
  });

  it('trae un encabezado enfocable «Resultados de la búsqueda», también sin vuelos', async () => {
    await crear();
    const h2 = () => el().querySelector<HTMLElement>('h2.solo-lectores')!;
    expect(texto(h2())).toBe('Resultados de la búsqueda');
    expect(h2().getAttribute('tabindex')).toBe('-1');
    expect(el().querySelector('.resultados__cabecera')).not.toBeNull();
    await cambiar((a) => a.datos.set(pagina([])));
    expect(texto(h2())).toBe('Resultados de la búsqueda');
  });

  it('con pocos resultados dice «N vuelos encontrados» y con uno, «1 vuelo encontrado»', async () => {
    await crear();
    await cambiar((a) => a.datos.set(pagina([1, 2, 3, 4, 5, 6])));
    expect(texto(el().querySelector('.resultados__conteo')!)).toBe('6 vuelos encontrados');
    await cambiar((a) => a.datos.set(pagina([1])));
    expect(texto(el().querySelector('.resultados__conteo')!)).toBe('1 vuelo encontrado');
  });

  it('sin vuelos muestra el contenido proyectado, conserva el conteo y no pagina', async () => {
    await crear();
    await cambiar((a) => a.datos.set(pagina([])));
    expect(texto(el().querySelector('.vacio-del-padre')!)).toBe('Sin vuelos aquí');
    expect(texto(el().querySelector('.resultados__conteo')!)).toBe('0 vuelos encontrados');
    expect(el().querySelectorAll('app-tarjeta-resultado').length).toBe(0);
    expect(el().querySelector('app-paginador-numerado')).toBeNull();
  });

  it('«Ordenar por»: Salida activo por defecto; Precio avisa y alterna el texto accesible', async () => {
    const a = await crear();
    expect(botonSalida().getAttribute('aria-pressed')).toBe('true');
    expect(botonPrecio().getAttribute('aria-pressed')).toBe('false');
    expect(botonPrecio().getAttribute('aria-label')).toBe('Ordenar por precio, de menor a mayor');
    botonPrecio().click();
    botonSalida().click();
    expect(a.ordenados).toEqual(['PRECIO', 'SALIDA']);

    await cambiar((x) => x.orden.set('PRECIO_ASC'));
    expect(botonPrecio().getAttribute('aria-pressed')).toBe('true');
    expect(botonPrecio().getAttribute('aria-label')).toContain('de menor a mayor');
    expect(botonPrecio().querySelector('mat-icon')?.textContent).toBe('arrow_upward');

    await cambiar((x) => x.orden.set('PRECIO_DESC'));
    expect(botonPrecio().getAttribute('aria-label')).toContain('de mayor a menor');
    expect(botonPrecio().querySelector('mat-icon')?.textContent).toBe('arrow_downward');
    expect(botonSalida().getAttribute('aria-pressed')).toBe('false');
  });

  it('cambiar de página avisa con el número', async () => {
    const a = await crear();
    const siguiente = Array.from(el().querySelectorAll('app-paginador-numerado button')).find((b) =>
      b.textContent?.includes('Siguiente'),
    ) as HTMLButtonElement;
    siguiente.click();
    expect(a.paginas).toEqual([2]);
  });

  it('por defecto las tarjetas solo traen «Ver detalle» (acción NINGUNA)', async () => {
    await crear();
    expect(el().querySelector('button.tarjeta__accion')).toBeNull();
    expect(el().querySelectorAll('a.tarjeta__detalle').length).toBe(2);
    expect(texto(el())).not.toContain('Buscar regreso');
  });

  it('la acción de la tarjeta avisa con el código y respeta el tipo de acción', async () => {
    const a = await crear();
    await cambiar((x) => x.accion.set('ELEGIR_VUELO'));
    const botones = el().querySelectorAll<HTMLButtonElement>('button.tarjeta__accion');
    expect(botones.length).toBe(2);
    expect(botones[1].getAttribute('aria-label')).toBe('Elegir vuelo: vuelo 1011');
    botones[1].click();
    botones[0].click();
    expect(a.acciones).toEqual([1011, 1008]);

    await cambiar((x) => x.accion.set('ELEGIR_IDA'));
    const segundo = el().querySelectorAll<HTMLButtonElement>('button.tarjeta__accion')[1];
    expect(segundo.getAttribute('aria-label')).toBe('Elegir ida: vuelo 1011');
  });

  it('pasa volverA a «Ver detalle» (U14)', async () => {
    await crear();
    const enlace = el().querySelector('a.tarjeta__detalle')!;
    expect(enlace.getAttribute('href')).toBe('/vuelos/1008');
  });
});
