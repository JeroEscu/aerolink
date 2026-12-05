import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, RouterLink } from '@angular/router';
import { Noticia } from '../../../core/modelos/noticia';
import { TarjetaNoticia } from './tarjeta-noticia';

function noticia(parcial: Partial<Noticia> = {}): Noticia {
  return {
    id: 'a',
    tipo: 'VUELO',
    titulo: 'Nuevo vuelo Pereira → Cartagena',
    codigoVuelo: 1058,
    tipoVuelo: 'NACIONAL',
    origen: 'Pereira',
    destino: 'Cartagena',
    salida: {
      instante: '2026-12-12T13:15:00.000Z',
      fecha: '12/12/2026',
      hora: '08:15',
      ciudad: 'Pereira',
      zona: 'UTC-5',
    },
    fechaPublicacion: '27/11/2026 10:30',
    imagenUrl: 'http://localhost:3000/predeterminadas/vuelo1.jpg',
    precio: { costo: '285000', precioFinal: '285000', porcentaje: null },
    motivo: null,
    ...parcial,
  };
}

describe('TarjetaNoticia', () => {
  let fixture: ComponentFixture<TarjetaNoticia>;
  const el = () => fixture.nativeElement as HTMLElement;
  const texto = () => (el().textContent ?? '').replace(/\s+/g, ' ');

  function abrir(n: Noticia, estado?: { volverA: string }) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(TarjetaNoticia);
    fixture.componentRef.setInput('noticia', n);
    fixture.componentRef.setInput('estadoFicha', estado);
    fixture.detectChanges();
  }

  it('nuevo vuelo sin promoción: insignias, título con la ruta, salida con zona, «Desde» y el costo sin tachar', () => {
    abrir(noticia());
    expect(texto()).toContain('Nuevo vuelo Pereira → Cartagena');
    expect(el().querySelector('.tipo')?.textContent).toContain('Nuevo vuelo');
    expect(el().querySelector('.tipo mat-icon')).not.toBeNull();
    expect(texto()).toContain('Vuelo 1058');
    expect(texto()).toContain('Nacional');
    expect(el().querySelector('.tarjeta__ruta')).toBeNull();
    expect(el().querySelector('.tarjeta__titulo')?.textContent).toContain('Pereira → Cartagena');
    expect(texto()).toContain('12/12/2026 · 08:15 · Pereira, UTC-5 · Publicada el 27/11/2026');
    expect(texto()).toContain('Desde · Económica');
    expect(texto()).toContain('$285.000');
    expect(el().querySelector('s')).toBeNull();
    expect(el().querySelector('.motivo')).toBeNull();
    expect(el().querySelector('img')?.getAttribute('src')).toContain('vuelo1.jpg');
  });

  it('con promoción: precio original tachado, insignia con el porcentaje y precio final', () => {
    abrir(
      noticia({
        tipo: 'PROMOCION',
        titulo: 'Promoción Bogotá → Miami',
        tipoVuelo: 'INTERNACIONAL',
        precio: { costo: '1250000', precioFinal: '1000000', porcentaje: 20 },
      }),
    );
    expect(el().querySelector('.tipo')?.textContent).toContain('Promoción');
    expect(texto()).toContain('Internacional');
    expect(texto()).toContain('Precio con promoción · Económica');
    expect(el().querySelector('s')?.textContent).toContain('$1.250.000');
    expect(el().querySelector('.promo')?.textContent).toContain('-20 %');
    expect(el().querySelector('.visual__final')?.textContent).toContain('$1.000.000');
    expect(texto()).toContain('descuento 20 %');
    expect(texto()).not.toContain('Desde');
  });

  it('aviso con motivo: caja «Motivo», sin precio e imagen en gris', () => {
    abrir(
      noticia({
        tipo: 'CANCELACION',
        titulo: 'Vuelo 1040 cancelado por fuerza mayor',
        codigoVuelo: 1040,
        precio: null,
        motivo: 'Cierre del aeropuerto por tormentas.',
      }),
    );
    expect(el().querySelector('.tipo')?.textContent).toContain('Cancelado');
    expect(el().querySelector('.motivo')?.textContent).toContain('Motivo');
    expect(el().querySelector('.motivo')?.textContent).toContain('Cierre del aeropuerto');
    expect(el().querySelector('.precio')).toBeNull();
    expect(el().querySelector('.tarjeta__imagen--gris')).not.toBeNull();
  });

  it('aviso sin motivo: omite la caja', () => {
    abrir(noticia({ tipo: 'CANCELACION', precio: null, motivo: null }));
    expect(el().querySelector('.motivo')).toBeNull();
    expect(el().querySelector('.precio')).toBeNull();
  });

  it('las demás no llevan la imagen en gris', () => {
    abrir(noticia());
    expect(el().querySelector('.tarjeta__imagen--gris')).toBeNull();
  });

  it('el precio y «Ver vuelo» van juntos en el bloque lateral', () => {
    abrir(noticia());
    const lado = el().querySelector('.tarjeta__lado');
    expect(lado?.querySelector('.precio')).not.toBeNull();
    expect(lado?.querySelector('a.tarjeta__ver')).not.toBeNull();
    expect(el().querySelector('.tarjeta__cuerpo .precio')).toBeNull();
  });

  it('«Ver vuelo» es un botón secundario hacia la ficha, con nombre accesible y estado de la navegación', () => {
    abrir(noticia({ codigoVuelo: 1040 }), { volverA: '/noticias?tipo=avisos&pagina=2' });
    const enlace = fixture.debugElement.query(By.css('a.tarjeta__ver'));
    const a = enlace.nativeElement as HTMLAnchorElement;
    expect(a.getAttribute('href')).toBe('/vuelos/1040');
    expect(a.getAttribute('aria-label')).toBe('Ver vuelo 1040');
    expect(a.classList).toContain('mat-mdc-outlined-button');
    expect(a.textContent).toContain('Ver vuelo');
    expect(a.querySelector('mat-icon')?.textContent?.trim()).toBe('arrow_forward');
    expect(enlace.injector.get(RouterLink).state).toEqual({
      volverA: '/noticias?tipo=avisos&pagina=2',
    });
  });
});
