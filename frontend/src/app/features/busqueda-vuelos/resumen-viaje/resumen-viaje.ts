import { Component, computed, input, output } from '@angular/core';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { LineaPanel, PanelTuViaje } from '../../../compartido/panel-tu-viaje/panel-tu-viaje';
import { ResultadoBusqueda } from '../../../core/modelos/busqueda';
import { pesosDeCadena } from '../../../core/modelos/billetera';
import { TEXTO_CLASE } from '../../../core/modelos/reserva';
import { ClaseVuelo, formatoDuracion } from '../../../core/modelos/vuelo';
import { RUTA_BUSCAR_VUELOS, RUTA_CARRITO, rutaFichaVuelo } from '../../../core/rutas';
import { claseInicial } from '../../../core/vuelos/clase-inicial';
import { ErrorCarrito } from '../iniciar-reserva';
import { SelectorClase } from '../selector-clase/selector-clase';

/**
 * Cómo se ofrece el viaje con un solo vuelo: `SOLO_IDA` es el flujo 1 («Cambiar vuelo»); `IDA_ABIERTA`
 * es el flujo 2 («Cambiar ida» y «Agregar regreso»). Con dos vuelos no importa (plan de la 014, §4.3).
 */
export type ModoResumen = 'SOLO_IDA' | 'IDA_ABIERTA';

/** Vuelo del resumen al que se refiere un cambio de clase. */
export type Tramo = 'ida' | 'vuelta';

/** Las clases con que se reserva: una por vuelo (`vuelta` es `null` con un solo vuelo). */
export interface ClasesElegidas {
  ida: ClaseVuelo;
  vuelta: ClaseVuelo | null;
}

type AccionVuelo = 'cambiarVuelo' | 'cambiarIda' | 'cambiarRegreso';

interface TarjetaTramo {
  tramo: Tramo;
  etiqueta: string;
  vuelo: ResultadoBusqueda;
  clase: ClaseVuelo;
  accion: AccionVuelo;
  textoAccion: string;
  agregarRegreso: boolean;
  precio: string;
  subtotal: string;
  duracion: string;
}

const ETIQUETA: Record<Tramo, string> = { ida: 'Vuelo de ida', vuelta: 'Vuelo de regreso' };
const TEXTO_ACCION: Record<AccionVuelo, string> = {
  cambiarVuelo: 'Cambiar vuelo',
  cambiarIda: 'Cambiar ida',
  cambiarRegreso: 'Cambiar regreso',
};

/**
 * Clase con que abre un vuelo: la de la URL si todavía alcanza para todos los pasajeros; si no, la
 * del filtro de búsqueda o la económica, y la otra si esa no alcanza (X5, clarificación 6).
 */
export function claseDelResumen(
  vuelo: ResultadoBusqueda,
  deUrl: ClaseVuelo | null,
  filtro: ClaseVuelo | null,
  pasajeros: number,
): ClaseVuelo {
  const cupos = { ECONOMICA: vuelo.clases.ECONOMICA.cupos, PRIMERA: vuelo.clases.PRIMERA.cupos };
  if (deUrl !== null && cupos[deUrl] >= pasajeros) {
    return deUrl;
  }
  return claseInicial(filtro, cupos, pasajeros);
}

/**
 * «Resumen de tu viaje» (B6, HU-15): una tarjeta por vuelo con sus horas, la clase por vuelo
 * (`selector-clase`) y su subtotal, y a la derecha «Tu viaje» con el total y «Reservar» (debajo en
 * móvil). Lo comparten el flujo 1 y el flujo 2: el padre es dueño de la URL (también de las clases) y
 * esta pieza solo avisa qué acción se pulsó. Al cliente menor de edad no se le ofrece «Reservar»
 * (J5, O4), pero sí «Agregar al carrito», que va bajo «Reservar» con su aviso de éxito o de error.
 */
@Component({
  selector: 'app-resumen-viaje',
  imports: [
    MatAnchor,
    MatButton,
    MatIcon,
    MatProgressSpinner,
    RouterLink,
    Aviso,
    PanelTuViaje,
    SelectorClase,
  ],
  templateUrl: './resumen-viaje.html',
  styleUrl: './resumen-viaje.scss',
})
export class ResumenViaje {
  readonly ida = input.required<ResultadoBusqueda>();
  /** El vuelo de regreso, o `null` con un solo vuelo. */
  readonly vuelta = input<ResultadoBusqueda | null>(null);
  readonly pasajeros = input.required<number>();
  /** URL que muestra el padre: el volver de la ficha (U14). */
  readonly volverA = input<string>(RUTA_BUSCAR_VUELOS);
  /** Qué acciones lleva el vuelo único; con `vuelta` se ignora. */
  readonly modo = input<ModoResumen>('SOLO_IDA');

  /** Clases de la URL (`claseIda`, `claseVuelta`); `null` si no vienen. */
  readonly claseIda = input<ClaseVuelo | null>(null);
  readonly claseVuelta = input<ClaseVuelo | null>(null);
  /** Clase del filtro de búsqueda de cada vuelo, para la clase inicial */
  readonly filtroClaseIda = input<ClaseVuelo | null>(null);
  readonly filtroClaseVuelta = input<ClaseVuelo | null>(null);
  /** Cliente menor de edad: en lugar de «Reservar», un aviso (J5, O4) */
  readonly menorDeEdad = input(false);
  /** Error de la comprobación de «Reservar», sobre el panel */
  readonly error = input<string | null>(null);
  /** «Reservar» está comprobando */
  readonly procesando = input(false);
  /** «Agregar al carrito» está enviando */
  readonly agregando = input(false);
  /** Vuelos que se agregaron al carrito en el último intento (aviso de éxito), o `null` */
  readonly agregados = input<number | null>(null);
  /** Error de «Agregar al carrito» (`HU15-V6`) */
  readonly errorCarrito = input<ErrorCarrito | null>(null);

  /** «Cambiar vuelo» (solo ida del flujo 1). */
  readonly cambiarVuelo = output<void>();
  /** «Cambiar ida» (flujo 2, con uno o dos vuelos; flujo 1 con dos). */
  readonly cambiarIda = output<void>();
  readonly cambiarRegreso = output<void>();
  /** «Agregar regreso» (flujo 2, un vuelo). */
  readonly agregarRegreso = output<void>();
  readonly cambiarClase = output<{ tramo: Tramo; clase: ClaseVuelo }>();
  /** «Reservar», con las clases elegidas de cada vuelo. */
  readonly reservar = output<ClasesElegidas>();
  /** «Agregar al carrito», con las clases elegidas de cada vuelo. */
  readonly agregarAlCarrito = output<ClasesElegidas>();
  protected readonly rutaCarrito = RUTA_CARRITO;

  protected readonly clases = computed<ClasesElegidas>(() => ({
    ida: claseDelResumen(this.ida(), this.claseIda(), this.filtroClaseIda(), this.pasajeros()),
    vuelta:
      this.vuelta() === null
        ? null
        : claseDelResumen(
            this.vuelta()!,
            this.claseVuelta(),
            this.filtroClaseVuelta(),
            this.pasajeros(),
          ),
  }));

  protected readonly tarjetas = computed<TarjetaTramo[]>(() => {
    const regreso = this.vuelta();
    const clases = this.clases();
    const n = BigInt(this.pasajeros());
    const tarjeta = (
      tramo: Tramo,
      vuelo: ResultadoBusqueda,
      clase: ClaseVuelo,
      accion: AccionVuelo,
      agregarRegreso: boolean,
    ): TarjetaTramo => {
      const precio = String(vuelo.clases[clase].precio);
      return {
        tramo,
        etiqueta: ETIQUETA[tramo],
        vuelo,
        clase,
        accion,
        textoAccion: TEXTO_ACCION[accion],
        agregarRegreso,
        precio,
        subtotal: (BigInt(precio) * n).toString(),
        duracion: formatoDuracion(vuelo.duracionMinutos),
      };
    };
    if (regreso !== null) {
      return [
        tarjeta('ida', this.ida(), clases.ida, 'cambiarIda', false),
        tarjeta('vuelta', regreso, clases.vuelta ?? 'ECONOMICA', 'cambiarRegreso', false),
      ];
    }
    const soloIda = this.modo() === 'SOLO_IDA';
    return [
      tarjeta('ida', this.ida(), clases.ida, soloIda ? 'cambiarVuelo' : 'cambiarIda', !soloIda),
    ];
  });

  protected readonly lineas = computed<LineaPanel[]>(() =>
    this.tarjetas().map((t) => ({
      titulo: `${t.etiqueta} · ${t.vuelo.codigo}`,
      detalle: `${t.vuelo.origen} → ${t.vuelo.destino} · ${TEXTO_CLASE[t.clase]}`,
      pasajeros: this.pasajeros(),
      precio: t.precio,
      subtotal: t.subtotal,
    })),
  );

  protected readonly total = computed(() =>
    this.tarjetas()
      .reduce((suma, t) => suma + BigInt(t.subtotal), 0n)
      .toString(),
  );

  protected readonly dosVuelos = computed(() => this.vuelta() !== null);

  protected readonly estadoFicha = computed(() => ({ volverA: this.volverA() }));

  protected ficha(codigo: number): string {
    return rutaFichaVuelo(codigo);
  }

  protected pesos(valor: string): string {
    return pesosDeCadena(valor);
  }

  protected textoPasajeros(): string {
    const n = this.pasajeros();
    return n === 1 ? '1 pasajero' : `${n} pasajeros`;
  }

  protected cambiar(accion: AccionVuelo): void {
    switch (accion) {
      case 'cambiarVuelo':
        this.cambiarVuelo.emit();
        break;
      case 'cambiarIda':
        this.cambiarIda.emit();
        break;
      default:
        this.cambiarRegreso.emit();
    }
  }

  protected alReservar(): void {
    this.reservar.emit(this.clases());
  }

  protected alAgregarAlCarrito(): void {
    this.agregarAlCarrito.emit(this.clases());
  }
}
