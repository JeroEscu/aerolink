import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { Aviso } from '../../compartido/aviso/aviso';
import {
  DatosDialogoConfirmacion,
  DialogoConfirmacion,
} from '../../compartido/dialogo-confirmacion/dialogo-confirmacion';
import { LineaPanel, PanelTuViaje } from '../../compartido/panel-tu-viaje/panel-tu-viaje';
import { BilleteraApiService } from '../../core/billetera/billetera-api.service';
import { CarritoApiService } from '../../core/carrito/carrito-api.service';
import { ContadorCarritoService } from '../../core/carrito/contador-carrito.service';
import { mensajeDeError } from '../../core/errores/error-api';
import {
  CambioItem,
  Carrito as CarritoDatos,
  ItemCarrito,
  ItemRetirado,
} from '../../core/modelos/carrito';
import { TEXTO_CLASE, textoPasajeros } from '../../core/modelos/reserva';
import { RUTA_BUSCAR_VUELOS, RUTA_CARRITO_VIAJEROS } from '../../core/rutas';
import { ItemDelCarrito } from './item-carrito/item-carrito';
import { RecorridoCarritoService } from './recorrido-carrito.service';

/** Subtotal de un ítem con su clase y sus pasajeros actuales (dígitos enteros, sin flotantes). */
export function subtotalDeItem(item: ItemCarrito): string {
  return (BigInt(item.precios[item.clase].precio) * BigInt(item.pasajeros)).toString();
}

/**
 * Carrito del cliente (HU-17, C2): al abrirse revisa cada ítem en el servidor (los que ya no se pueden
 * comprar se quitan con un aviso y los que no tienen cupo quedan marcados, sin casilla). Todos los demás
 * vienen seleccionados; «Tu selección» suma solo los seleccionados y «Continuar» comprueba esos vuelos
 * en el servidor antes de pedir los viajeros. Cambiar la clase o los pasajeros se ve al instante y se
 * guarda; la respuesta del servidor reemplaza el ítem. Quitar y vaciar piden confirmación.
 */
@Component({
  selector: 'app-carrito',
  imports: [
    MatButton,
    MatIcon,
    MatProgressBar,
    MatProgressSpinner,
    RouterLink,
    Aviso,
    ItemDelCarrito,
    PanelTuViaje,
  ],
  templateUrl: './carrito.html',
  styleUrl: './carrito.scss',
})
export class Carrito {
  private readonly api = inject(CarritoApiService);
  private readonly billetera = inject(BilleteraApiService);
  private readonly contador = inject(ContadorCarritoService);
  private readonly recorrido = inject(RecorridoCarritoService);
  private readonly router = inject(Router);
  private readonly dialogo = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;

  protected readonly items = signal<ItemCarrito[]>([]);
  protected readonly retirados = signal<ItemRetirado[]>([]);
  /** Ids seleccionados; la selección no se guarda (K2): al recargar vuelven todos marcados */
  protected readonly seleccion = signal<ReadonlySet<string>>(new Set());
  protected readonly menorDeEdad = signal(false);

  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  /** Error de un cambio, de quitar o de vaciar */
  protected readonly errorAccion = signal<string | null>(null);
  /** Error de «Continuar», sobre «Tu selección» */
  protected readonly errorContinuar = signal<string | null>(null);
  protected readonly continuando = signal(false);
  /** Ítems con un cambio en camino */
  protected readonly guardando = signal<ReadonlySet<string>>(new Set());

  private readonly cambiosEnCurso = new Map<string, number>();
  private solicitud = 0;

  protected readonly seleccionados = computed(() =>
    this.items().filter((i) => this.seleccion().has(i.id)),
  );

  protected readonly total = computed(() =>
    this.seleccionados()
      .reduce((suma, i) => suma + BigInt(i.subtotal), 0n)
      .toString(),
  );

  protected readonly lineas = computed<LineaPanel[]>(() =>
    this.seleccionados().map((i) => ({
      titulo: `Vuelo ${i.vuelo.codigo}`,
      detalle: `${i.vuelo.origen} → ${i.vuelo.destino} · ${TEXTO_CLASE[i.clase]}`,
      pasajeros: i.pasajeros,
      precio: i.precios[i.clase].precio,
      subtotal: i.subtotal,
    })),
  );

  protected readonly resumenSeleccion = computed(() => {
    const vuelos = this.seleccionados().length;
    const tiquetes = this.seleccionados().reduce((suma, i) => suma + i.pasajeros, 0);
    return `${vuelos === 1 ? '1 vuelo' : `${vuelos} vuelos`} · ${tiquetes === 1 ? '1 tiquete' : `${tiquetes} tiquetes`}`;
  });

  protected readonly puedeContinuar = computed(
    () => this.seleccion().size > 0 && !this.menorDeEdad() && !this.continuando(),
  );

  protected readonly tituloRetirados = computed(() => {
    const n = this.retirados().length;
    return n === 1 ? 'Quitamos 1 vuelo de tu carrito.' : `Quitamos ${n} vuelos de tu carrito.`;
  });

  constructor() {
    void this.cargar(false);
    void this.consultarEdad();
  }

  private async consultarEdad(): Promise<void> {
    try {
      this.menorDeEdad.set((await this.billetera.consultar()).menorDeEdad);
    } catch {
      // Sin respuesta se deja «Continuar»: el backend rechaza al menor de todos modos (ARQ-5).
    }
  }

  /**
   * Revisa y pinta el carrito. Con `conservarSeleccion`, un ítem que el cliente había desmarcado sigue
   * desmarcado (después de quitar o vaciar); si no, todos vienen marcados salvo los marcados por el servidor.
   */
  protected async cargar(conservarSeleccion: boolean): Promise<void> {
    const mia = ++this.solicitud;
    const antes = this.seleccion();
    const conocidos = new Set(this.items().map((i) => i.id));
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      const carrito: CarritoDatos = await this.api.revisar();
      if (mia !== this.solicitud) {
        return;
      }
      this.items.set(carrito.items);
      this.retirados.set(carrito.retirados);
      this.seleccion.set(
        new Set(
          carrito.items
            .filter(
              (i) =>
                i.marca === null &&
                (!conservarSeleccion || !conocidos.has(i.id) || antes.has(i.id)),
            )
            .map((i) => i.id),
        ),
      );
      this.contador.fijar(carrito.items.length);
    } catch (err) {
      if (mia === this.solicitud) {
        this.errorCarga.set(mensajeDeError(err));
      }
    } finally {
      if (mia === this.solicitud) {
        this.cargando.set(false);
        afterNextRender(() => this.encabezado()?.nativeElement.focus(), {
          injector: this.injector,
        });
      }
    }
  }

  protected alSeleccionar(id: string, marcado: boolean): void {
    const nueva = new Set(this.seleccion());
    if (marcado) {
      nueva.add(id);
    } else {
      nueva.delete(id);
    }
    this.seleccion.set(nueva);
    this.errorContinuar.set(null);
  }

  /** Cambia la clase o los pasajeros: la vista cambia al instante y la respuesta del servidor la confirma. */
  protected async alCambiar(id: string, cambio: CambioItem): Promise<void> {
    const actual = this.items().find((i) => i.id === id);
    if (actual === undefined) {
      return;
    }
    this.errorAccion.set(null);
    this.errorContinuar.set(null);
    const optimista: ItemCarrito = {
      ...actual,
      clase: cambio.clase ?? actual.clase,
      pasajeros: cambio.pasajeros ?? actual.pasajeros,
    };
    optimista.subtotal = subtotalDeItem(optimista);
    this.reemplazar(optimista);

    const numero = (this.cambiosEnCurso.get(id) ?? 0) + 1;
    this.cambiosEnCurso.set(id, numero);
    this.marcarGuardando(id, true);
    try {
      const guardado = await this.api.cambiar(id, cambio);
      if (this.cambiosEnCurso.get(id) === numero) {
        this.reemplazar(guardado);
        this.ajustarSeleccionDe(guardado);
      }
    } catch (err) {
      if (this.cambiosEnCurso.get(id) === numero) {
        this.errorAccion.set(mensajeDeError(err));
        // Se recarga: el vuelo pudo dejar de estar a la venta y se muestra su retiro.
        await this.cargar(true);
      }
    } finally {
      if (this.cambiosEnCurso.get(id) === numero) {
        this.cambiosEnCurso.delete(id);
        this.marcarGuardando(id, false);
      }
    }
  }

  private reemplazar(item: ItemCarrito): void {
    this.items.update((lista) => lista.map((i) => (i.id === item.id ? item : i)));
  }

  /** Un ítem que pasa a marcado sale de la selección; uno que deja de estarlo entra (§8.3). */
  private ajustarSeleccionDe(item: ItemCarrito): void {
    const nueva = new Set(this.seleccion());
    if (item.marca !== null) {
      nueva.delete(item.id);
    } else {
      nueva.add(item.id);
    }
    this.seleccion.set(nueva);
  }

  private marcarGuardando(id: string, activo: boolean): void {
    const nuevo = new Set(this.guardando());
    if (activo) {
      nuevo.add(id);
    } else {
      nuevo.delete(id);
    }
    this.guardando.set(nuevo);
  }

  protected async quitar(item: ItemCarrito): Promise<void> {
    const confirmado = await this.confirmar({
      titulo: '¿Quitar este vuelo del carrito?',
      mensaje:
        `Vuelo ${item.vuelo.codigo} · ${item.vuelo.origen} → ${item.vuelo.destino}, ` +
        `${item.vuelo.salida.fecha} · ${item.vuelo.salida.hora}, ${TEXTO_CLASE[item.clase]}, ` +
        `${textoPasajeros(item.pasajeros)}. Podrás volver a agregarlo desde la búsqueda.`,
      accion: 'Quitar',
      destructiva: true,
    });
    if (!confirmado) {
      return;
    }
    this.errorAccion.set(null);
    try {
      await this.api.quitar(item.id);
    } catch (err) {
      this.errorAccion.set(mensajeDeError(err));
    }
    await this.cargar(true);
  }

  protected async vaciar(): Promise<void> {
    const n = this.items().length;
    const confirmado = await this.confirmar({
      titulo: '¿Vaciar el carrito?',
      mensaje: `Se ${n === 1 ? 'quitará el vuelo' : `quitarán los ${n} vuelos`} del carrito. No se cobra nada: ningún vuelo del carrito tiene cupos guardados.`,
      accion: 'Vaciar carrito',
      destructiva: true,
    });
    if (!confirmado) {
      return;
    }
    this.errorAccion.set(null);
    try {
      await this.api.vaciar();
    } catch (err) {
      this.errorAccion.set(mensajeDeError(err));
    }
    await this.cargar(true);
  }

  private async confirmar(datos: DatosDialogoConfirmacion): Promise<boolean> {
    const resultado = await new Promise<boolean | undefined>((resolver) => {
      this.dialogo
        .open<DialogoConfirmacion, DatosDialogoConfirmacion, boolean>(DialogoConfirmacion, {
          data: datos,
          width: '480px',
          maxWidth: '95vw',
          restoreFocus: true,
        })
        .afterClosed()
        .subscribe(resolver);
    });
    return resultado === true;
  }

  /** «Continuar»: el servidor comprueba los vuelos elegidos antes de pedir los viajeros. */
  protected async continuar(): Promise<void> {
    if (!this.puedeContinuar()) {
      return;
    }
    const ids = this.seleccionados().map((i) => i.id);
    this.errorContinuar.set(null);
    this.continuando.set(true);
    try {
      const cotizacion = await this.api.continuar(ids);
      this.recorrido.iniciar(cotizacion);
      await this.router.navigate([RUTA_CARRITO_VIAJEROS], { queryParams: { paso: 1 } });
    } catch (err) {
      this.errorContinuar.set(mensajeDeError(err));
      await this.cargar(true);
    } finally {
      this.continuando.set(false);
    }
  }
}
