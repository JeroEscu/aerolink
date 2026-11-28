import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { Aviso, TipoAviso } from '../../../compartido/aviso/aviso';
import { EstadoResumenCheckin, ResumenCheckin } from '../../../core/check-in/check-in.modelos';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { HoraVuelo } from '../../../core/modelos/vuelo';
import { CheckInConfirmado } from '../check-in-confirmado/check-in-confirmado';
import { PasoSillas } from '../paso-sillas/paso-sillas';
import { PasoViajeros } from '../paso-viajeros/paso-viajeros';
import { ResumenVueloCheckin } from '../resumen-vuelo/resumen-vuelo';

interface AvisoEstado {
  tipo: TipoAviso;
  icono: string;
  titulo: string;
  texto: string;
}

/** «el 28/11/2026 a las 10:30 (hora de Pereira, UTC-5)» */
function textoHora(h: HoraVuelo): string {
  return `${h.fecha} a las ${h.hora} (hora de ${h.ciudad}, ${h.zona})`;
}

/**
 * El aviso de los estados en que no se puede hacer el check-in (`HU23-V8`, `HU23-V9`) y el de
 * «todo hecho». Es nulo con `DISPONIBLE`.
 */
export function avisoDeEstado(resumen: ResumenCheckin): AvisoEstado | null {
  const estado: EstadoResumenCheckin = resumen.estado;
  switch (estado) {
    case 'NO_HABILITADO':
      return {
        tipo: 'informacion',
        icono: 'schedule',
        titulo: 'El check-in aún no está habilitado.',
        texto: `Podrás hacer el check-in desde el ${textoHora(resumen.apertura)}.`,
      };
    case 'CERRADO':
      return {
        tipo: 'aviso',
        icono: 'event_busy',
        titulo: 'El check-in ya cerró.',
        texto: `El check-in de este vuelo cerró el ${textoHora(resumen.cierre)}.`,
      };
    case 'COMPRA_CANCELADA':
      return {
        tipo: 'error',
        icono: 'block',
        titulo: 'La compra fue cancelada.',
        texto: 'Esta compra fue cancelada, así que no se puede hacer el check-in.',
      };
    case 'VUELO_CANCELADO':
      return {
        tipo: 'error',
        icono: 'block',
        titulo: 'El vuelo fue cancelado.',
        texto: `El vuelo ${resumen.vuelo.codigo} fue cancelado, así que no hay check-in.`,
      };
    case 'COMPLETO':
      return {
        tipo: 'informacion',
        icono: 'check_circle',
        titulo: 'Todos los viajeros ya hicieron el check-in.',
        texto: 'Descarga el pasabordo de cada uno.',
      };
    default:
      return null;
  }
}

/**
 * Los dos pasos del check-in y la confirmación en una sola pantalla, para las dos modalidades
 * (`HU23-V3` a `V10`, `V17`): título, indicador de paso, aviso del estado, resumen del vuelo y el
 * paso que toque. El estado viene de `EstadoCheckin`, que provee la página. «Buscar otra reserva»
 * solo existe en el rápido: avisa a la página para que vuelva al formulario.
 */
@Component({
  selector: 'app-flujo-check-in',
  imports: [
    MatButton,
    MatIcon,
    Aviso,
    CheckInConfirmado,
    PasoSillas,
    PasoViajeros,
    ResumenVueloCheckin,
  ],
  templateUrl: './flujo-check-in.html',
  styleUrl: './flujo-check-in.scss',
})
export class FlujoCheckin {
  protected readonly estado = inject(EstadoCheckin);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  readonly buscarOtra = output<void>();

  protected readonly resumen = computed(() => this.estado.resumen());
  protected readonly aviso = computed(() => {
    const r = this.resumen();
    return r === null ? null : avisoDeEstado(r);
  });
  /** Solo `DISPONIBLE` tiene los dos pasos; `COMPLETO` es la lista con las descargas. */
  protected readonly conPasos = computed(() => this.resumen()?.estado === 'DISPONIBLE');
  protected readonly esRapido = computed(() => this.resumen()?.modalidad === 'RAPIDO');
  protected readonly tituloPagina = computed(() =>
    this.conPasos() && this.estado.paso() === 3 ? 'Check-in confirmado' : 'Check-in online',
  );
  protected readonly ayuda = computed(() => {
    if (!this.conPasos()) {
      return '';
    }
    switch (this.estado.paso()) {
      case 1:
        return 'Marca a los viajeros que harán el check-in.';
      case 2:
        return 'Revisa las sillas asignadas y confirma.';
      default:
        return 'Descarga tu pasabordo para cada viajero.';
    }
  });
  protected readonly textoPaso = computed(() =>
    this.estado.paso() === 1
      ? 'Paso 1 de 2 · Iniciar check-in'
      : 'Paso 2 de 2 · Confirmar check-in',
  );
  protected readonly segmentos = computed(() => [true, this.estado.paso() >= 2]);

  constructor() {
    // Cada paso (y cada reserva) empieza con el foco en el título, para lectores de pantalla y teclado.
    effect(() => {
      this.estado.paso();
      this.estado.resumen();
      untracked(() =>
        afterNextRender(() => this.encabezado()?.nativeElement.focus({ preventScroll: false }), {
          injector: this.injector,
        }),
      );
    });
  }
}
