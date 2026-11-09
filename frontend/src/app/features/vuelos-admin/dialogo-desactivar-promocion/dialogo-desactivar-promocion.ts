import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Aviso } from '../../../compartido/aviso/aviso';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import {
  PromocionDesactivada,
  PromocionDeVuelo,
  PromocionesVuelo,
} from '../../../core/modelos/promocion';
import { formatoPesos } from '../../../core/modelos/vuelo';
import { precioConPromocion } from '../../../core/vuelos/precio';
import { PromocionesApiService } from '../../../core/vuelos/promociones-api.service';

export interface DatosDialogoDesactivarPromocion {
  vuelo: PromocionesVuelo;
  promocion: PromocionDeVuelo;
}

/** Resultado: la promoción desactivada, o `recargar` si la página quedó desactualizada. */
export type ResultadoDesactivarPromocion = PromocionDesactivada | 'recargar';

/**
 * Diálogo «¿Desactivar la promoción del X % del vuelo N?» (HU13-V6): avisa que no se reactiva y,
 * si es la que aplica, cuál pasa a aplicar y con qué precios (o que el vuelo queda sin promoción).
 * Los 409 y los errores de red se muestran dentro del diálogo.
 */
@Component({
  selector: 'app-dialogo-desactivar-promocion',
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogContent,
    MatDialogTitle,
    MatIcon,
    MatProgressSpinner,
    Aviso,
  ],
  templateUrl: './dialogo-desactivar-promocion.html',
  styleUrl: './dialogo-desactivar-promocion.scss',
})
export class DialogoDesactivarPromocion {
  private readonly datos = inject<DatosDialogoDesactivarPromocion>(MAT_DIALOG_DATA);
  private readonly ref =
    inject<MatDialogRef<DialogoDesactivarPromocion, ResultadoDesactivarPromocion>>(MatDialogRef);
  private readonly api = inject(PromocionesApiService);

  protected readonly vuelo = this.datos.vuelo;
  protected readonly promocion = this.datos.promocion;

  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Tras un 409 la página está desactualizada: la única salida es recargarla. */
  protected readonly debeRecargar = signal(false);

  /**
   * Efecto de desactivar sobre el precio: la que aplica deja paso a la siguiente activa de mayor
   * porcentaje (o a ninguna); una que ya no tenía efecto no cambia nada.
   */
  protected readonly consecuencia = computed(() => {
    if (this.promocion.efecto !== 'APLICA') {
      return { tipo: 'sin-cambio' as const };
    }
    const restantes = this.vuelo.promociones
      .filter(
        (p) => p.id !== this.promocion.id && (p.efecto === 'APLICA' || p.efecto === 'SIN_EFECTO'),
      )
      .map((p) => p.porcentaje);
    if (restantes.length === 0) {
      return { tipo: 'sin-promocion' as const };
    }
    const siguiente = Math.max(...restantes);
    return {
      tipo: 'siguiente' as const,
      porcentaje: siguiente,
      economica: formatoPesos(precioConPromocion(this.vuelo.costoEconomica, siguiente)),
      primera: formatoPesos(precioConPromocion(this.vuelo.costoPrimera, siguiente)),
    };
  });

  protected async desactivar(): Promise<void> {
    this.error.set(null);
    this.enviando.set(true);
    try {
      this.ref.close(await this.api.desactivar(this.vuelo.codigo, this.promocion.id));
    } catch (err) {
      const codigo = codigoDeError(err);
      if (codigo === 'VUELO_NO_EDITABLE' || codigo === 'PROMOCION_DESACTIVADA') {
        this.debeRecargar.set(true);
      }
      this.error.set(mensajeDeError(err));
    } finally {
      this.enviando.set(false);
    }
  }

  protected volver(): void {
    this.ref.close(this.debeRecargar() ? 'recargar' : undefined);
  }

  protected recargar(): void {
    this.ref.close('recargar');
  }
}
