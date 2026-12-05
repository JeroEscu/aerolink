import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { mensajeDeError } from '../../../core/errores/error-api';
import { RUTA_MIS_VIAJES } from '../../../core/rutas';
import { FlujoCheckin } from '../flujo-check-in/flujo-check-in';

/**
 * Check-in identificado, en `/mis-viajes/:id/check-in`: pide la compra del cliente y
 * usa el mismo flujo de dos pasos del rápido. Si el documento de la cuenta es el de un viajero, su
 * bloque viene marcado y escrito (chip «Tú»). Si el token vence, vuelve a cargar la compra con el
 * aviso. El estado vive solo en esta página, en memoria.
 */
@Component({
  selector: 'app-check-in-identificado',
  imports: [MatAnchor, MatButton, MatIcon, MatProgressBar, RouterLink, Aviso, FlujoCheckin],
  providers: [EstadoCheckin],
  templateUrl: './check-in-identificado.html',
  styleUrl: './check-in-identificado.scss',
})
export class CheckInIdentificado {
  private readonly api = inject(CheckInApiService);
  private readonly ruta = inject(ActivatedRoute);
  protected readonly estado = inject(EstadoCheckin);

  protected readonly enPaso2 = computed(
    () => this.estado.resumen() !== null && this.estado.paso() === 2,
  );
  protected readonly rutaMisViajes = RUTA_MIS_VIAJES;
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly noEncontrada = signal(false);
  protected readonly mensajeNoEncontrada = signal('No encontramos esa compra.');
  /** El token venció: se vuelve a cargar la compra y se avisa (clarificación 6) */
  protected readonly avisoVencido = signal<string | null>(null);

  private id = '';
  private solicitud = 0;

  constructor() {
    this.ruta.paramMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      this.id = params.get('id') ?? '';
      this.avisoVencido.set(null);
      void this.cargar();
    });
    effect(() => {
      const mensaje = this.estado.avisoVencido();
      if (mensaje !== null) {
        untracked(() => {
          this.avisoVencido.set(mensaje);
          void this.cargar();
        });
      }
    });
  }

  protected async cargar(): Promise<void> {
    const mia = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    this.noEncontrada.set(false);
    const aviso = this.avisoVencido();
    this.estado.reiniciar();
    try {
      const resumen = await this.api.abrirCompra(this.id);
      if (mia === this.solicitud) {
        this.estado.abrir(resumen);
        this.avisoVencido.set(aviso);
      }
    } catch (err) {
      if (mia === this.solicitud) {
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.mensajeNoEncontrada.set(mensajeDeError(err));
          this.noEncontrada.set(true);
        } else {
          this.error.set(mensajeDeError(err));
        }
        this.avisoVencido.set(aviso);
      }
    } finally {
      if (mia === this.solicitud) {
        this.cargando.set(false);
      }
    }
  }
}
