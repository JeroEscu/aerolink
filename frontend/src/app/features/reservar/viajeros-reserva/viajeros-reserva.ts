import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { PanelTuViaje } from '../../../compartido/panel-tu-viaje/panel-tu-viaje';
import { erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { ErroresServidor } from '../../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import { Cotizacion } from '../../../core/modelos/reserva';
import { RUTA_BUSCAR_VUELOS, RUTA_RESERVAR_CONFIRMAR } from '../../../core/rutas';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { PerfilApiService } from '../../perfil/perfil-api.service';
import { BloqueViajero } from '../bloque-viajero/bloque-viajero';
import {
  mismoViaje,
  parametrosRecorrido,
  pedidoDeUrl,
  PedidoRecorrido,
} from '../parametros-recorrido';
import { lineasDeCotizacion } from '../lineas-reserva';
import { RecorridoReservaService } from '../recorrido-reserva.service';
import {
  crearViajeros,
  GrupoViajero,
  ponerDatosDelPerfil,
  ponerViajero,
  revalidarDocumentos,
  viajeroDeGrupo,
} from '../validadores-viajero';

const CAMPO_VIAJERO = /^viajeros\.(\d+)\.([A-Za-z]+)$/;

/**
 * Formulario de viajeros (HU-15, R2): un bloque por pasajero con los 10 campos, «Usar mis datos» en
 * el primero y «Continuar», que valida en el servidor (`validacion-viajeros`) antes del paso final.
 * El viaje va en la URL; los viajeros viven solo en memoria (`RecorridoReservaService`, N6): si la
 * página se recarga, se vuelve a cotizar y el formulario reaparece vacío.
 */
@Component({
  selector: 'app-viajeros-reserva',
  imports: [
    MatButton,
    MatIcon,
    MatProgressBar,
    MatProgressSpinner,
    Aviso,
    BloqueViajero,
    PanelTuViaje,
  ],
  templateUrl: './viajeros-reserva.html',
  styleUrl: './viajeros-reserva.scss',
})
export class ViajerosReserva {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ReservasApiService);
  private readonly perfilApi = inject(PerfilApiService);
  private readonly recorrido = inject(RecorridoReservaService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  private readonly servidor = new ErroresServidor();
  protected readonly pedido = signal<PedidoRecorrido | null>(null);
  protected readonly cotizacion = signal<Cotizacion | null>(null);
  protected readonly viajeros = signal<FormArray<GrupoViajero> | null>(null);

  protected readonly cargando = signal(true);
  protected readonly errorCotizacion = signal<string | null>(null);
  protected readonly enviando = signal(false);
  protected readonly cargandoPerfil = signal(false);
  /** Aviso sobre los botones: falta un adulto u otro error que no es de un campo (`HU15-V10`) */
  protected readonly avisoReglas = signal<string | null>(null);
  protected readonly errorPerfil = signal<string | null>(null);

  protected readonly volver = computed(() => this.pedido()?.volver ?? RUTA_BUSCAR_VUELOS);

  protected readonly titulo = computed(() => {
    const vuelos = this.cotizacion()?.vuelos ?? [];
    if (vuelos.length === 0) {
      return 'Viajeros';
    }
    const ruta = (v: (typeof vuelos)[number]) => `${v.codigo} · ${v.origen} → ${v.destino}`;
    return vuelos.length === 1
      ? `Viajeros vuelo ${ruta(vuelos[0])}`
      : `Viajeros vuelos ${ruta(vuelos[0])} y ${ruta(vuelos[1])}`;
  });

  protected readonly lineas = computed(() => {
    const c = this.cotizacion();
    const p = this.pedido();
    return c === null || p === null ? [] : lineasDeCotizacion(c, p.pasajeros);
  });

  private solicitud = 0;

  constructor() {
    this.ruta.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      void this.iniciar(params);
    });
  }

  private async iniciar(params: ParamMap): Promise<void> {
    const pedido = pedidoDeUrl(params);
    if (pedido === null) {
      // Sin viaje en la URL no hay nada que reservar: al resumen o a la búsqueda.
      await this.router.navigateByUrl(RUTA_BUSCAR_VUELOS, { replaceUrl: true });
      return;
    }
    const actual = this.pedido();
    if (actual !== null && mismoViaje(actual, pedido) && this.viajeros() !== null) {
      return;
    }
    const mia = ++this.solicitud;
    this.pedido.set(pedido);
    this.crearFormulario(pedido.pasajeros);
    this.errorCotizacion.set(null);

    if (this.recorrido.tieneCotizacionDe(pedido)) {
      this.cotizacion.set(this.recorrido.cotizacion());
      this.rellenarGuardados();
      this.cargando.set(false);
      this.enfocarTitulo();
      return;
    }
    // Recarga o enlace directo: se vuelve a cotizar con lo que trae la URL (R2.8).
    this.cotizacion.set(null);
    this.cargando.set(true);
    try {
      const cotizacion = await this.api.cotizar({
        pasajeros: pedido.pasajeros,
        vuelos: pedido.vuelos,
      });
      if (mia !== this.solicitud) {
        return;
      }
      this.recorrido.iniciar(pedido, cotizacion);
      this.cotizacion.set(cotizacion);
    } catch (err) {
      if (mia === this.solicitud) {
        this.errorCotizacion.set(mensajeDeError(err));
      }
    } finally {
      if (mia === this.solicitud) {
        this.cargando.set(false);
        this.enfocarTitulo();
      }
    }
  }

  private crearFormulario(pasajeros: number): void {
    const lista = crearViajeros(this.servidor, pasajeros);
    lista.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      revalidarDocumentos(lista);
    });
    this.viajeros.set(lista);
    this.avisoReglas.set(null);
  }

  /** Al volver con «Editar viajeros», los datos escritos reaparecen. */
  private rellenarGuardados(): void {
    const guardados = this.recorrido.viajeros();
    const lista = this.viajeros();
    if (guardados === null || lista === null || guardados.length !== lista.length) {
      return;
    }
    guardados.forEach((v, i) => ponerViajero(lista.at(i), v));
    // Si el paso final volvió con errores de reglas del servidor, se muestran en su campo.
    const errores = this.recorrido.tomarErrores();
    if (errores.length > 0) {
      this.aplicarErrores(errores, null);
    }
  }

  private enfocarTitulo(): void {
    afterNextRender(() => this.encabezado()?.nativeElement.focus(), { injector: this.injector });
  }

  /** «Usar mis datos» (solo viajero 1): llena del perfil lo que haya; teléfono y contacto quedan vacíos. */
  protected async usarMisDatos(): Promise<void> {
    const lista = this.viajeros();
    if (lista === null || this.cargandoPerfil()) {
      return;
    }
    this.cargandoPerfil.set(true);
    this.errorPerfil.set(null);
    try {
      ponerDatosDelPerfil(lista.at(0), await this.perfilApi.obtener());
    } catch (err) {
      this.errorPerfil.set(mensajeDeError(err));
    } finally {
      this.cargandoPerfil.set(false);
    }
  }

  protected volverAlResumen(): void {
    void this.router.navigateByUrl(this.volver());
  }

  protected alEnviar(evento: Event): void {
    evento.preventDefault();
    void this.continuar();
  }

  protected async continuar(): Promise<void> {
    const lista = this.viajeros();
    const pedido = this.pedido();
    if (lista === null || pedido === null || this.enviando()) {
      return;
    }
    this.avisoReglas.set(null);
    lista.markAllAsTouched();
    if (lista.invalid) {
      this.enfocarPrimerError();
      return;
    }
    this.enviando.set(true);
    try {
      const entradas = lista.controls.map(viajeroDeGrupo);
      await this.api.validarViajeros(
        pedido.vuelos.map((v) => v.codigo),
        entradas,
      );
      this.recorrido.guardarViajeros(entradas);
      await this.router.navigate([RUTA_RESERVAR_CONFIRMAR], {
        queryParams: parametrosRecorrido(pedido),
      });
    } catch (err) {
      this.mostrarError(err);
    } finally {
      this.enviando.set(false);
    }
  }

  /** Cada error del servidor va a su campo; la falta de adulto y lo demás, a un aviso sobre los botones. */
  private mostrarError(err: unknown): void {
    const delServidor = erroresDeCampo(err);
    this.aplicarErrores(delServidor, delServidor.length === 0 ? mensajeDeError(err) : null);
  }

  private aplicarErrores(
    delServidor: { campo: string; mensaje: string }[],
    mensajeGeneral: string | null,
  ): void {
    const lista = this.viajeros();
    let general = mensajeGeneral;
    let enCampo = false;
    for (const { campo, mensaje } of delServidor) {
      const m = CAMPO_VIAJERO.exec(campo);
      const grupo = m === null ? undefined : lista?.at(Number(m[1]));
      const control = grupo?.get(m?.[2] ?? '');
      if (control !== undefined && control !== null) {
        this.servidor.poner(campo, control, mensaje);
        enCampo = true;
      } else {
        general = general === null ? mensaje : `${general} ${mensaje}`;
      }
    }
    this.avisoReglas.set(general);
    if (enCampo) {
      this.enfocarPrimerError();
    }
  }

  private enfocarPrimerError(): void {
    afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
      injector: this.injector,
    });
  }
}
