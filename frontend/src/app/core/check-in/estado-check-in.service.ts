import { computed, Injectable, signal } from '@angular/core';
import type { TipoAviso } from '../../compartido/aviso/aviso';
import { AvanceCheckin, ResumenCheckin, ViajeroCheckin } from './check-in.modelos';

export type PasoCheckin = 1 | 2 | 3;

/** Aviso en línea de un paso (error al iniciar o confirmar, o éxito): lo muestra el flujo arriba. */
export interface AvisoPaso {
  tipo: TipoAviso;
  icono?: string;
  titulo?: string;
  texto: string;
}

/**
 * Estado de un check-in en curso (clarificación 1): el token, el resumen, los viajeros y el paso.
 * Solo vive en memoria, en la página que lo provee (nunca en `localStorage`): al recargar se
 * vuelve al formulario y quien reinicia ve las mismas sillas.
 */
@Injectable()
export class EstadoCheckin {
  readonly resumen = signal<ResumenCheckin | null>(null);
  /** Token de check-in vigente: cada respuesta trae uno nuevo */
  readonly token = signal<string | null>(null);
  readonly viajeros = signal<ViajeroCheckin[]>([]);
  readonly paso = signal<PasoCheckin>(1);
  /** Los viajeros que verificó «Iniciar» (los del paso 2) */
  readonly iniciados = signal<string[]>([]);
  /** Aviso en línea del paso en curso; se borra al avanzar */
  readonly avisoPaso = signal<AvisoPaso | null>(null);
  /** Aviso cuando el token venció y hay que empezar de nuevo (`CHECKIN_VENCIDO`) */
  readonly avisoVencido = signal<string | null>(null);
  /** Los viajeros marcados en el paso 1 con su documento y correo, para recuperarlos al volver */
  readonly borrador = signal<Record<string, { documento: string; correo: string }>>({});

  /** Los viajeros del paso 2: los que se iniciaron, con la silla que tienen. */
  readonly viajerosIniciados = computed(() => {
    const ids = this.iniciados();
    return this.viajeros().filter((v) => ids.includes(v.idTiquete));
  });

  /** Empieza (o recomienza) el flujo con un resumen nuevo. */
  abrir(resumen: ResumenCheckin): void {
    this.resumen.set(resumen);
    this.token.set(resumen.token);
    this.viajeros.set(resumen.viajeros);
    this.paso.set(1);
    this.iniciados.set([]);
    this.avisoPaso.set(null);
    this.avisoVencido.set(null);
    this.borrador.set({});
  }

  /** Vuelve del paso 2 al 1 conservando el resumen, el token y los viajeros con su silla. */
  volverAlPaso1(): void {
    this.iniciados.set([]);
    this.avisoPaso.set(null);
    this.paso.set(1);
  }

  /** «Iniciar» salió bien: sillas asignadas, paso 2. */
  alIniciar(avance: AvanceCheckin, idsIniciados: string[]): void {
    this.token.set(avance.token);
    this.viajeros.set(avance.viajeros);
    this.iniciados.set(idsIniciados);
    this.avisoPaso.set(null);
    this.paso.set(2);
  }

  /** «Confirmar» salió bien: check-in hecho, confirmación. */
  alConfirmar(avance: AvanceCheckin): void {
    this.token.set(avance.token);
    this.viajeros.set(avance.viajeros);
    this.avisoPaso.set(null);
    this.paso.set(3);
  }

  /** Cambio de silla de un viajero: token nuevo y su fila actualizada. */
  alCambiarSilla(token: string, viajero: ViajeroCheckin): void {
    this.token.set(token);
    this.viajeros.update((lista) =>
      lista.map((v) => (v.idTiquete === viajero.idTiquete ? viajero : v)),
    );
  }

  /** El token venció: se borra todo y se avisa; la página decide a dónde vuelve. */
  vencer(mensaje: string): void {
    this.reiniciar();
    this.avisoVencido.set(mensaje);
  }

  reiniciar(): void {
    this.resumen.set(null);
    this.token.set(null);
    this.viajeros.set([]);
    this.paso.set(1);
    this.iniciados.set([]);
    this.avisoPaso.set(null);
    this.avisoVencido.set(null);
    this.borrador.set({});
  }
}
