import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { environment } from '../../../environments/environment';
import { ContadorPendientesService } from '../../core/mensajes/contador-pendientes.service';
import { MensajeAbierto, MensajeMuro } from '../../core/modelos/mensaje';
import { MensajeAbiertoPagina } from './mensaje-abierto';

@Component({ template: 'bandeja' })
class Bandeja {}

const BASE = `${environment.apiUrl}/admin/mensajes`;

const respondido: MensajeMuro = {
  id: 'm1',
  contenido: 'Hola, ¿puedo cambiar el nombre?',
  fechaHora: '2026-11-20T14:12:00.000Z',
  estado: 'RESPONDIDO',
  respuesta: {
    id: 'r1',
    contenido: 'No se puede.',
    fechaHora: '2026-11-20T15:05:00.000Z',
    respondidoPor: 'Carlos Medina Ruiz',
    nueva: false,
  },
};
const pendiente: MensajeMuro = {
  id: 'm2',
  contenido: 'Hice una recarga y no la veo.',
  fechaHora: '2026-11-27T16:20:00.000Z',
  estado: 'PENDIENTE',
  respuesta: null,
};

const abierto = (mensaje: MensajeMuro): MensajeAbierto => ({
  mensaje,
  cliente: { nombre: 'Camila Restrepo Gil', usuario: 'camila.restrepo' },
  muro: [respondido, mensaje],
});

describe('MensajeAbiertoPagina (HU-29)', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let pendientes: ContadorPendientesService;

  const el = () => harness.routeNativeElement as HTMLElement;
  const q = <T extends HTMLElement = HTMLElement>(s: string) => el().querySelector<T>(s);
  const enviarBtn = () => q<HTMLButtonElement>('button[type="submit"]') as HTMLButtonElement;

  async function asentar(): Promise<void> {
    await harness.fixture.whenStable();
    harness.detectChanges();
    await new Promise((r) => setTimeout(r, 0));
    harness.detectChanges();
  }

  async function abrir(
    respuesta: MensajeAbierto | { estado: number },
    url = '/admin/mensajes/m2',
  ): Promise<void> {
    await harness.navigateByUrl(url, MensajeAbiertoPagina);
    const peticion = http.expectOne(`${BASE}/m2`);
    if ('estado' in respuesta && typeof respuesta.estado === 'number') {
      peticion.flush(
        { mensaje: 'El mensaje no existe' },
        { status: respuesta.estado, statusText: 'x' },
      );
    } else {
      peticion.flush(respuesta);
    }
    await asentar();
  }

  function escribir(texto: string): void {
    const campo = q<HTMLTextAreaElement>('textarea') as HTMLTextAreaElement;
    campo.value = texto;
    campo.dispatchEvent(new Event('input'));
    harness.detectChanges();
  }

  function enviar(): void {
    (q('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    harness.detectChanges();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'admin/mensajes', component: Bandeja },
          { path: 'admin/mensajes/:id', component: MensajeAbiertoPagina },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    pendientes = TestBed.inject(ContadorPendientesService);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  it('6.3: muestra el título, el muro como contexto con el mensaje resaltado y la caja «Tu respuesta»', async () => {
    await abrir(abierto(pendiente));
    expect(q('h1')?.textContent).toContain('Mensaje de Camila Restrepo Gil');
    expect(q('.usuario')?.textContent).toBe('@camila.restrepo');
    expect(el().textContent).toContain(
      'Muro del cliente · abre otro mensaje para verlo o responderlo',
    );
    expect(el().querySelectorAll('.burbuja--mensaje').length).toBe(2);
    expect(q('.burbuja--resaltada')?.textContent).toContain('Hice una recarga');
    expect(q('label.campo__etiqueta')?.textContent).toContain('Tu respuesta');
    expect(q('.respuesta__contador')?.textContent?.replace(/\s/g, '')).toBe('0/1000');
    expect(enviarBtn().textContent).toContain('Enviar respuesta');
  });

  it('abrirlo no cambia nada: solo hace el GET', async () => {
    await abrir(abierto(pendiente));
    http.expectNone(`${BASE}/m2/respuesta`);
  });

  it('6.4: responder muestra el aviso de éxito, el estado «Respondido», «Volver a la bandeja» y refresca el contador', async () => {
    await abrir(abierto(pendiente));
    const refrescar = vi.spyOn(pendientes, 'refrescar').mockResolvedValue();
    escribir('  Ya aparece en tu billetera.  ');
    enviar();
    const peticion = http.expectOne(`${BASE}/m2/respuesta`);
    expect(peticion.request.body).toEqual({ contenido: 'Ya aparece en tu billetera.' });
    peticion.flush({
      ...pendiente,
      estado: 'RESPONDIDO',
      respuesta: {
        id: 'r2',
        contenido: 'Ya aparece en tu billetera.',
        fechaHora: '2026-11-27T19:02:00.000Z',
        respondidoPor: 'Ana María Ruiz Vélez',
        nueva: false,
      },
    });
    await asentar();

    expect(q('app-aviso')?.textContent).toContain(
      'Respuesta enviada. El mensaje ahora está como «Respondido».',
    );
    expect(el().querySelectorAll('.insignia--respondido').length).toBe(2);
    expect(el().textContent).toContain('Ana María Ruiz Vélez');
    expect(q('textarea')).toBeNull();
    expect(el().textContent).toContain('Volver a la bandeja');
    expect(refrescar).toHaveBeenCalled();
  });

  it('6.7: una respuesta vacía muestra el error junto al campo y no llama a la API', async () => {
    await abrir(abierto(pendiente));
    escribir('   ');
    enviar();
    expect(q('.respuesta__error')?.textContent).toContain('Escribe una respuesta antes de enviar.');
    http.expectNone(`${BASE}/m2/respuesta`);
  });

  it('6.7: de más de 1000 caracteres muestra «1.034/1000» y deshabilita «Enviar respuesta»', async () => {
    await abrir(abierto(pendiente));
    escribir('a'.repeat(1034));
    expect(q('.respuesta__error')?.textContent).toContain(
      'La respuesta no puede pasar de 1000 caracteres.',
    );
    expect(q('.respuesta__contador')?.textContent?.replace(/\s/g, '')).toBe('1.034/1000');
    expect(enviarBtn().disabled).toBe(true);
  });

  it('6.6: un 409 muestra el aviso con el nombre, conserva el texto y deshabilita «Enviar respuesta»', async () => {
    await abrir(abierto(pendiente));
    const refrescar = vi.spyOn(pendientes, 'refrescar').mockResolvedValue();
    escribir('Mi respuesta');
    enviar();
    http.expectOne(`${BASE}/m2/respuesta`).flush(
      {
        codigo: 'MENSAJE_YA_RESPONDIDO',
        mensaje: 'Este mensaje ya fue respondido por Carlos Medina Ruiz',
      },
      { status: 409, statusText: 'Conflict' },
    );
    await asentar();
    // Se vuelve a leer el muro para ver la respuesta que ganó.
    http.expectOne(`${BASE}/m2`).flush(
      abierto({
        ...pendiente,
        estado: 'RESPONDIDO',
        respuesta: { ...respondido.respuesta!, id: 'r9', contenido: 'Ya lo revisé.' },
      }),
    );
    await asentar();

    expect(q('app-aviso')?.textContent).toContain(
      'Este mensaje ya fue respondido por Carlos Medina Ruiz',
    );
    expect(q<HTMLTextAreaElement>('textarea')?.value).toBe('Mi respuesta');
    expect(enviarBtn().disabled).toBe(true);
    expect(el().textContent).toContain('Ya lo revisé.');
    expect(refrescar).toHaveBeenCalled();
  });

  it('un error de red al enviar deja el texto y el botón activo', async () => {
    await abrir(abierto(pendiente));
    escribir('Hola');
    enviar();
    http.expectOne(`${BASE}/m2/respuesta`).error(new ProgressEvent('error'), { status: 0 });
    await asentar();
    expect(q('app-aviso')?.textContent).toContain('No hay conexión con el servidor.');
    expect(q<HTMLTextAreaElement>('textarea')?.value).toBe('Hola');
    expect(enviarBtn().disabled).toBe(false);
  });

  it('6.3: un mensaje ya respondido se abre solo para lectura, sin caja', async () => {
    await abrir(abierto({ ...respondido, id: 'm2' }));
    expect(q('textarea')).toBeNull();
    expect(q('button[type="submit"]')).toBeNull();
    expect(el().textContent).toContain('Volver a la bandeja');
  });

  it('404: muestra «El mensaje no existe» con «Volver a la bandeja»', async () => {
    await abrir({ estado: 404 });
    expect(q('app-aviso')?.textContent).toContain('El mensaje no existe');
    expect(el().textContent).toContain('Volver a la bandeja');
    expect(q('textarea')).toBeNull();
  });

  it.each([
    ['/admin/mensajes?estado=respondidos&pagina=2', '/admin/mensajes?estado=respondidos&pagina=2'],
    ['//malo.example/admin/mensajes', '/admin/mensajes'],
    ['https://malo.example/admin/mensajes', '/admin/mensajes'],
    ['/otra/ruta', '/admin/mensajes'],
    [42, '/admin/mensajes'],
  ])(
    'el destino de volver %j es %s (solo se acepta la propia bandeja)',
    async (volverA, esperado) => {
      vi.spyOn(TestBed.inject(Location), 'getState').mockReturnValue({ volverA });
      await harness.navigateByUrl('/admin/mensajes/m2', MensajeAbiertoPagina);
      http.expectOne(`${BASE}/m2`).flush(abierto(pendiente));
      await asentar();
      expect(q('a.enlace-flecha')?.getAttribute('href')).toBe(esperado);
    },
  );

  describe('marcar como respondido', () => {
    const marcadoPor = {
      ...pendiente,
      estado: 'RESPONDIDO' as const,
      respuesta: null,
      marcado: { por: 'Carlos Medina Ruiz', fechaHora: '2026-11-28T10:00:00.000Z' },
    };
    const botonMarcar = () => q<HTMLButtonElement>('.respuesta__marcar') as HTMLButtonElement;
    const dialogo = (resultado: boolean | undefined) =>
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => of(resultado),
      } as never);

    it('el botón solo aparece con un mensaje PENDIENTE', async () => {
      await abrir(abierto(pendiente));
      expect(botonMarcar().textContent).toContain('Marcar como respondido');
    });

    it('no aparece en un mensaje ya respondido', async () => {
      await abrir(abierto({ ...respondido, id: 'm2' }));
      expect(q('.respuesta__marcar')).toBeNull();
    });

    it('el diálogo lleva el texto exacto y cancelar no llama a la API', async () => {
      await abrir(abierto(pendiente));
      const abrirDialogo = dialogo(false);
      botonMarcar().click();
      await asentar();
      const config = abrirDialogo.mock.calls[0][1] as { data: Record<string, string> };
      expect(config.data).toEqual({
        titulo: 'Marcar como respondido',
        mensaje: '¿Marcar este mensaje como respondido sin escribir respuesta?',
        accion: 'Marcar',
      });
      http.expectNone(`${BASE}/m2/marca`);
    });

    it('éxito: aviso, nota en el muro, sin caja, volver, contador y foco en el título', async () => {
      await abrir(abierto(pendiente));
      const refrescar = vi.spyOn(pendientes, 'refrescar').mockResolvedValue();
      escribir('texto que se descarta');
      dialogo(true);
      botonMarcar().click();
      await asentar();
      const req = http.expectOne(`${BASE}/m2/marca`);
      expect(req.request.method).toBe('POST');
      req.flush(marcadoPor);
      await asentar();
      expect(q('app-aviso')?.textContent).toContain('Mensaje marcado como respondido.');
      expect(el().textContent).toContain('Marcado como atendido por Carlos Medina Ruiz');
      expect(q('textarea')).toBeNull();
      expect(el().textContent).toContain('Volver a la bandeja');
      expect(refrescar).toHaveBeenCalled();
      expect(document.activeElement).toBe(q('h1'));
    });

    it('409: conserva el texto, deshabilita los dos botones y relee el muro', async () => {
      await abrir(abierto(pendiente));
      vi.spyOn(pendientes, 'refrescar').mockResolvedValue();
      escribir('Mi respuesta');
      dialogo(true);
      botonMarcar().click();
      await asentar();
      http.expectOne(`${BASE}/m2/marca`).flush(
        {
          codigo: 'MENSAJE_YA_RESPONDIDO',
          mensaje: 'Este mensaje ya fue respondido por Ana Gil',
        },
        { status: 409, statusText: 'Conflict' },
      );
      await asentar();
      http.expectOne(`${BASE}/m2`).flush(abierto(marcadoPor));
      await asentar();
      expect(q('app-aviso')?.textContent).toContain('ya fue respondido por Ana Gil');
      expect(q<HTMLTextAreaElement>('textarea')?.value).toBe('Mi respuesta');
      expect(botonMarcar().disabled).toBe(true);
      expect(enviarBtn().disabled).toBe(true);
    });
  });

  it('el muro enlaza a los otros mensajes y el resaltado no es enlace', async () => {
    await abrir(abierto(pendiente));
    const enlaces = el().querySelectorAll('a.enlace-mensaje');
    expect(enlaces.length).toBe(1);
    expect(enlaces[0].getAttribute('href')).toBe('/admin/mensajes/m1');
  });

  it('al cambiar el id se reinician texto y avisos y el foco va al título', async () => {
    await abrir(abierto(pendiente));
    escribir('borrador');
    await harness.navigateByUrl('/admin/mensajes/m1');
    expect(q<HTMLTextAreaElement>('textarea')?.value ?? '').toBe('');
    http.expectOne(`${BASE}/m1`).flush({ ...abierto(respondido), mensaje: respondido });
    await asentar();
    expect(q('textarea')).toBeNull();
    expect(document.activeElement).toBe(q('h1'));
  });

  it('m7: la respuesta que llega tras cambiar de mensaje se descarta', async () => {
    await abrir(abierto(pendiente));
    vi.spyOn(pendientes, 'refrescar').mockResolvedValue();
    escribir('Respuesta lenta');
    enviar();
    const lenta = http.expectOne(`${BASE}/m2/respuesta`);
    await harness.navigateByUrl('/admin/mensajes/m3');
    const otro = { ...pendiente, id: 'm3', contenido: 'Otro pendiente' };
    http.expectOne(`${BASE}/m3`).flush({ ...abierto(otro), mensaje: otro });
    await asentar();
    lenta.flush({ ...pendiente, estado: 'RESPONDIDO', respuesta: respondido.respuesta });
    await asentar();
    expect(q('textarea')).not.toBeNull();
    expect(el().textContent).not.toContain('Respuesta enviada');
  });

  it('m7: la marca que llega tras cambiar de mensaje se descarta', async () => {
    await abrir(abierto(pendiente));
    vi.spyOn(pendientes, 'refrescar').mockResolvedValue();
    vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
      afterClosed: () => of(true),
    } as never);
    (q('.respuesta__marcar') as HTMLButtonElement).click();
    await asentar();
    const lenta = http.expectOne(`${BASE}/m2/marca`);
    await harness.navigateByUrl('/admin/mensajes/m3');
    const otro = { ...pendiente, id: 'm3', contenido: 'Otro pendiente' };
    http.expectOne(`${BASE}/m3`).flush({ ...abierto(otro), mensaje: otro });
    await asentar();
    lenta.flush({
      ...pendiente,
      estado: 'RESPONDIDO',
      marcado: { por: 'X', fechaHora: '2026-11-28T10:00:00Z' },
    });
    await asentar();
    expect(q('textarea')).not.toBeNull();
    expect(el().textContent).not.toContain('Mensaje marcado como respondido');
  });
});
