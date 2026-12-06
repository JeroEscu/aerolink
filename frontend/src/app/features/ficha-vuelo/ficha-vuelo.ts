import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
  afterNextRender,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Aviso, TipoAviso } from '../../compartido/aviso/aviso';
import { PrecioPromocion } from '../../compartido/precio-promocion/precio-promocion';
import { ImagenVuelo } from '../../compartido/imagen-vuelo/imagen-vuelo';
import { InsigniaTipoVuelo } from '../../compartido/insignia-tipo-vuelo/insignia-tipo-vuelo';
import { InsigniaVuelo } from '../../compartido/insignia-vuelo/insignia-vuelo';
import { mensajeDeError } from '../../core/errores/error-api';
import { ResultadoFuerzaMayor } from '../../core/modelos/fuerza-mayor';
import { PromocionCreada } from '../../core/modelos/promocion';
import {
  FichaVuelo as Ficha,
  formatoDuracion,
  VueloCancelado,
  VueloEdicion,
} from '../../core/modelos/vuelo';
import {
  RUTA_BUSCAR_VUELOS,
  RUTA_INICIO,
  RUTA_RECOMENDACIONES,
  rutaEditarVuelo,
  rutaFichaVuelo,
} from '../../core/rutas';
import { SesionService } from '../../core/sesion/sesion.service';
import { destinoVolver } from '../../core/vuelos/volver-ficha';
import { VuelosApiService } from '../../core/vuelos/vuelos-api.service';
import {
  DatosDialogoCancelarVuelo,
  DialogoCancelarVuelo,
  ResultadoCancelarVuelo,
} from '../vuelos-admin/dialogo-cancelar-vuelo/dialogo-cancelar-vuelo';
import {
  DatosDialogoCrearPromocion,
  DialogoCrearPromocion,
} from '../vuelos-admin/dialogo-crear-promocion/dialogo-crear-promocion';
import {
  DatosDialogoFuerzaMayor,
  DialogoFuerzaMayor,
  ResultadoDialogoFuerzaMayor,
} from '../vuelos-admin/dialogo-fuerza-mayor/dialogo-fuerza-mayor';
import { textoResultadoFuerzaMayor } from '../vuelos-admin/lista-vuelos/lista-vuelos';

export const MENSAJE_NO_ENCONTRADO = 'No encontramos ese vuelo';

interface Clase {
  nombre: string;
  costo: number;
  precio: number;
  cupos: number;
}

/** Resultado de la última acción del administrador, para el aviso de Éxito de arriba. */
type ResultadoAccion =
  | { tipo: 'cancelado'; datos: VueloCancelado }
  | { tipo: 'fuerzaMayor'; datos: ResultadoFuerzaMayor }
  | { tipo: 'promocion'; datos: PromocionCreada };

const OPCIONES_DIALOGO = { width: '560px', maxWidth: '95vw' } as const;

/**
 * Ficha pública del vuelo: estado, salida y llegada con zona, duración y, solo si el vuelo está
 * PROGRAMADO, los precios y cupos por clase. CANCELADO y REALIZADO no muestran precios. El botón
 * «Elegir vuelo» lleva a la búsqueda con este vuelo como ida y solo se ofrece a visitantes y
 * clientes cuando el vuelo está a la venta. El administrador ve además las acciones que permite el
 * servidor para ese vuelo (`modo` de la edición): editar, crear una promoción y cancelar.
 */
@Component({
  selector: 'app-ficha-vuelo',
  imports: [
    RouterLink,
    MatButton,
    MatIcon,
    MatProgressBar,
    Aviso,
    ImagenVuelo,
    InsigniaTipoVuelo,
    InsigniaVuelo,
    PrecioPromocion,
  ],
  templateUrl: './ficha-vuelo.html',
  styleUrl: './ficha-vuelo.scss',
})
export class FichaVuelo {
  private readonly api = inject(VuelosApiService);
  private readonly titulo = inject(Title);
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);
  private readonly dialogo = inject(MatDialog);
  private readonly rol = inject(SesionService).rol;
  /** Pantalla desde la que se abrió la ficha (estado de la navegación; sobrevive a recargar). */
  private readonly estadoEntrada = inject(Location).getState() as {
    volverA?: unknown;
    origenRecomendaciones?: unknown;
  } | null;
  private readonly origen: unknown = this.estadoEntrada?.volverA;
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');
  private readonly avisoResultado = viewChild<ElementRef<HTMLElement>>('avisoAccion');

  protected readonly rutaInicio = RUTA_INICIO;
  protected readonly rutaBuscar = RUTA_BUSCAR_VUELOS;

  /** Enlace de volver: a la pantalla de origen, o al inicio / la lista de vuelos si se entró directo. */
  protected readonly volver = computed(() => {
    const d = destinoVolver(this.origen, this.rol());
    return { texto: d.texto, url: this.router.parseUrl(d.url) };
  });

  /**
   * Si se llegó desde las recomendaciones, el enlace de volver les pasa su propio origen (inicio o
   * búsqueda) para que su «Volver» siga llevando a donde estaba el cliente.
   */
  protected readonly estadoVolver = computed(() => {
    const d = destinoVolver(this.origen, this.rol());
    return d.url === RUTA_RECOMENDACIONES
      ? { volverA: this.estadoEntrada?.origenRecomendaciones }
      : undefined;
  });

  protected readonly ficha = signal<Ficha | null>(null);
  protected readonly cargando = signal(true);
  protected readonly noEncontrado = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Lo que permite el servidor al administrador (solo se pide a ese rol; root no ve acciones). */
  protected readonly acciones = signal<VueloEdicion | null>(null);
  protected readonly errorAcciones = signal(false);
  protected readonly resultado = signal<ResultadoAccion | null>(null);
  private codigo = '';

  constructor() {
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        this.codigo = params.get('codigo') ?? '';
        this.resultado.set(null);
        void this.cargar();
      });
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set(null);
    this.noEncontrado.set(false);
    this.ficha.set(null);
    this.acciones.set(null);
    this.errorAcciones.set(false);
    try {
      const [ficha] = await Promise.all([this.api.ficha(this.codigo), this.cargarAcciones()]);
      this.ficha.set(ficha);
      this.titulo.setTitle(`Vuelo ${ficha.codigo} · Aerolink`);
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) {
        this.noEncontrado.set(true);
        this.titulo.setTitle(`${MENSAJE_NO_ENCONTRADO} · Aerolink`);
      } else {
        this.error.set(mensajeDeError(err));
      }
    } finally {
      this.cargando.set(false);
      afterNextRender(() => (this.avisoResultado() ?? this.encabezado())?.nativeElement.focus(), {
        injector: this.injector,
      });
    }
  }

  /**
   * Pide al servidor qué puede hacer el administrador con este vuelo. Si falla, la ficha se ve
   * igual, sin botones y con un aviso para reintentar.
   */
  private async cargarAcciones(): Promise<void> {
    if (this.rol() !== 'ADMINISTRADOR') {
      return;
    }
    try {
      this.acciones.set(await this.api.obtenerParaEditar(this.codigo));
      this.errorAcciones.set(false);
    } catch {
      this.errorAcciones.set(true);
    }
  }

  protected async reintentarAcciones(): Promise<void> {
    await this.cargarAcciones();
  }

  /** Ficha ya recargada tras una acción: el resultado (si hay) se muestra arriba, con el foco. */
  private recargarTrasAccion(resultado: ResultadoAccion | null): void {
    this.resultado.set(resultado);
    void this.cargar();
  }

  protected cancelarVuelo(vuelo: VueloEdicion): void {
    this.dialogo
      .open<DialogoCancelarVuelo, DatosDialogoCancelarVuelo, ResultadoCancelarVuelo>(
        DialogoCancelarVuelo,
        { data: { fila: vuelo }, ...OPCIONES_DIALOGO },
      )
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === undefined) {
          return;
        }
        this.recargarTrasAccion(
          resultado === 'recargar' ? null : { tipo: 'cancelado', datos: resultado },
        );
      });
  }

  protected cancelarPorFuerzaMayor(vuelo: VueloEdicion): void {
    this.dialogo
      .open<DialogoFuerzaMayor, DatosDialogoFuerzaMayor, ResultadoDialogoFuerzaMayor>(
        DialogoFuerzaMayor,
        { data: { fila: vuelo }, ...OPCIONES_DIALOGO },
      )
      .afterClosed()
      .subscribe((resultado) => {
        if (resultado === undefined) {
          return;
        }
        this.recargarTrasAccion(
          resultado === 'recargar' ? null : { tipo: 'fuerzaMayor', datos: resultado },
        );
      });
  }

  protected crearPromocion(vuelo: VueloEdicion): void {
    this.dialogo
      .open<DialogoCrearPromocion, DatosDialogoCrearPromocion, PromocionCreada>(
        DialogoCrearPromocion,
        { data: { codigo: vuelo.codigo }, ...OPCIONES_DIALOGO },
      )
      .afterClosed()
      .subscribe((creada) => {
        if (creada !== undefined) {
          this.recargarTrasAccion({ tipo: 'promocion', datos: creada });
        }
      });
  }

  /** «Editar» lleva a la edición y le dice cómo volver: a esta ficha, que a su vez vuelve a su origen. */
  protected editar(vuelo: VueloEdicion): void {
    void this.router.navigate([rutaEditarVuelo(vuelo.codigo)], {
      state: { volverA: rutaFichaVuelo(vuelo.codigo), volverFicha: this.origen },
    });
  }

  protected textoFuerzaMayor(r: ResultadoFuerzaMayor): string {
    return textoResultadoFuerzaMayor(r);
  }

  /** Aviso del estado del vuelo: un solo mensaje, con su tipo (siempre con icono y texto). */
  protected readonly aviso = computed<{ tipo: TipoAviso; resaltado: string; resto: string } | null>(
    () => {
      const f = this.ficha();
      if (f === null) {
        return null;
      }
      if (f.estado === 'CANCELADO') {
        return {
          tipo: 'error',
          resaltado: 'Este vuelo fue cancelado.',
          resto: ' No está disponible: no se puede comprar ni reservar.',
        };
      }
      if (f.estado === 'REALIZADO') {
        return {
          tipo: 'informacion',
          resaltado: 'Este vuelo ya se realizó.',
          resto: ' Solo puedes consultar su información.',
        };
      }
      if (!f.visible) {
        return {
          tipo: 'informacion',
          resaltado: 'Este vuelo sale muy pronto.',
          resto:
            ' Ya no está disponible para reservar ni comprar; solo puedes consultar su información.',
        };
      }
      if (f.agotado) {
        return {
          tipo: 'error',
          resaltado: 'Este vuelo está agotado:',
          resto: ' no quedan cupos en ninguna clase.',
        };
      }
      // Un vuelo a la venta no lleva aviso.
      return null;
    },
  );

  /** Las clases con precio, o null si el vuelo no los muestra (CANCELADO y REALIZADO). */
  protected readonly clases = computed<Clase[] | null>(() => {
    const c = this.ficha()?.clases;
    if (!c) {
      return null;
    }
    return [
      { nombre: 'Económica', ...c.ECONOMICA },
      { nombre: 'Primera clase', ...c.PRIMERA },
    ];
  });

  /** «Elegir vuelo» solo para visitante o cliente, con el vuelo a la venta y con cupos. */
  protected readonly puedeElegir = computed(() => {
    const f = this.ficha();
    const rol = this.rol();
    return (
      f !== null &&
      rol !== 'ADMINISTRADOR' &&
      rol !== 'ROOT' &&
      f.estado === 'PROGRAMADO' &&
      f.visible &&
      !f.agotado
    );
  });

  protected readonly duracion = computed(() => {
    const f = this.ficha();
    return f === null ? '' : formatoDuracion(f.duracionMinutos);
  });
}
