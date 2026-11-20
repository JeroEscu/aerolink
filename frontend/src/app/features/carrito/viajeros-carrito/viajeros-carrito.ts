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
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { LineaPanel, PanelTuViaje } from '../../../compartido/panel-tu-viaje/panel-tu-viaje';
import { erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { ErroresServidor } from '../../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import { VueloContinuacion } from '../../../core/modelos/carrito';
import { TEXTO_CLASE } from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { RUTA_CARRITO, RUTA_CARRITO_CONFIRMAR, RUTA_CARRITO_VIAJEROS } from '../../../core/rutas';
import { PerfilApiService } from '../../perfil/perfil-api.service';
import { BloqueViajero } from '../../reservar/bloque-viajero/bloque-viajero';
import {
  crearViajeros,
  GrupoViajero,
  ponerDatosDelPerfil,
  ponerViajero,
  revalidarDocumentos,
  viajeroDeGrupo,
} from '../../reservar/validadores-viajero';
import { RecorridoCarritoService } from '../recorrido-carrito.service';

const CAMPO_VIAJERO = /^viajeros\.(\d+)\.([A-Za-z]+)$/;

/** El paso de `?paso=k` (desde 1), o `null` si no es un entero positivo. */
export function pasoDeUrl(params: ParamMap): number | null {
  const valor = params.get('paso');
  return valor !== null && /^\d{1,2}$/.test(valor) && Number(valor) >= 1 ? Number(valor) : null;
}

/** «Ruta» de un vuelo del carrito para el título: «1056 · Bogotá → Medellín». */
function rutaDe(v: VueloContinuacion): string {
  return `${v.codigo} · ${v.origen} → ${v.destino}`;
}

/**
 * Viajeros de un vuelo del carrito (`HU17-V6`, `V7`, N1, N2): una página por cada ítem seleccionado, en
 * el orden del carrito, con «Vuelo k de n», un bloque por pasajero, «Usar mis datos» en el primero y
 * «Usar los mismos viajeros del vuelo NNNN» por cada vuelo anterior con la misma cantidad de pasajeros.
 * «Continuar» valida en el servidor con la ruta de la 017 y pasa al vuelo siguiente o al paso final.
 * Los viajeros viven solo en memoria (`RecorridoCarritoService`): sin ellos (recarga) vuelve al carrito.
 */
@Component({
  selector: 'app-viajeros-carrito',
  imports: [MatButton, MatIcon, MatProgressSpinner, Aviso, BloqueViajero, PanelTuViaje],
  templateUrl: './viajeros-carrito.html',
  styleUrl: './viajeros-carrito.scss',
})
export class ViajerosCarrito {
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ReservasApiService);
  private readonly perfilApi = inject(PerfilApiService);
  private readonly recorrido = inject(RecorridoCarritoService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  private servidor = new ErroresServidor();
  private copiando = false;

  /** Paso actual, desde 1 */
  protected readonly paso = signal(1);
  protected readonly viajeros = signal<FormArray<GrupoViajero> | null>(null);
  protected readonly enviando = signal(false);
  protected readonly cargandoPerfil = signal(false);
  /** Falta un adulto u otro error que no es de un campo (`HU15-V10`) */
  protected readonly avisoReglas = signal<string | null>(null);
  protected readonly errorPerfil = signal<string | null>(null);
  /** Vuelo del que se copiaron los datos («Datos copiados del vuelo 1056») */
  protected readonly copiadosDe = signal<number | null>(null);

  protected readonly cotizacion = this.recorrido.cotizacion;
  protected readonly total = computed(() => this.cotizacion()?.vuelos.length ?? 0);
  protected readonly vuelo = computed(() => this.cotizacion()?.vuelos[this.paso() - 1] ?? null);
  protected readonly esUltimo = computed(() => this.paso() >= this.total());
  protected readonly anterior = computed(() => this.cotizacion()?.vuelos[this.paso() - 2] ?? null);
  protected readonly siguiente = computed(() => this.cotizacion()?.vuelos[this.paso()] ?? null);

  protected readonly titulo = computed(() => {
    const v = this.vuelo();
    return v === null ? 'Viajeros' : `Viajeros vuelo ${rutaDe(v)}`;
  });

  protected readonly ayuda = computed(() => {
    const siguiente = this.siguiente();
    return siguiente === null
      ? this.total() > 1
        ? 'Ingresa los viajeros de este vuelo. Es el último; después revisarás todo.'
        : 'Ingresa los viajeros de este vuelo. Después revisarás todo.'
      : `Ingresa los viajeros de este vuelo. Después seguirás con el vuelo ${siguiente.codigo}.`;
  });

  /** Vuelos anteriores con la misma cantidad de pasajeros y viajeros ya guardados (N2). */
  protected readonly reutilizables = computed(() => {
    this.recorrido.viajeros();
    return this.recorrido.vuelosReutilizables(this.paso() - 1);
  });

  protected readonly segmentos = computed(() =>
    Array.from({ length: this.total() }, (_, i) => i < this.paso()),
  );

  protected readonly resumen = computed(() => {
    const vuelos = this.cotizacion()?.vuelos ?? [];
    const tiquetes = vuelos.reduce((suma, v) => suma + v.pasajeros, 0);
    return `${vuelos.length === 1 ? '1 vuelo' : `${vuelos.length} vuelos`} · ${tiquetes === 1 ? '1 tiquete' : `${tiquetes} tiquetes`}`;
  });

  protected readonly lineas = computed<LineaPanel[]>(() =>
    (this.cotizacion()?.vuelos ?? []).map((v, i) => ({
      titulo: `Vuelo ${v.codigo}`,
      detalle: `${v.origen} → ${v.destino} · ${TEXTO_CLASE[v.clase]}`,
      pasajeros: v.pasajeros,
      precio: v.precioTiquete,
      subtotal: v.subtotal,
      insignia: i === this.paso() - 1 ? 'Ahora' : undefined,
    })),
  );

  protected readonly textoVolver = computed(() => {
    const anterior = this.anterior();
    return anterior === null ? 'Volver al carrito' : `Volver al vuelo ${anterior.codigo}`;
  });

  constructor() {
    this.ruta.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      void this.iniciar(params);
    });
  }

  private async iniciar(params: ParamMap): Promise<void> {
    const cotizacion = this.recorrido.cotizacion();
    const paso = pasoDeUrl(params);
    if (cotizacion === null || paso === null || paso > cotizacion.vuelos.length) {
      // Recarga o enlace directo: no se guardó nada (N6); se vuelve al carrito.
      await this.router.navigateByUrl(RUTA_CARRITO, { replaceUrl: true });
      return;
    }
    // No se puede saltar un vuelo sin viajeros: se va al primero que falte.
    const faltante = cotizacion.vuelos.findIndex(
      (v, i) => i < paso - 1 && this.recorrido.viajerosDe(v.idItem) === null,
    );
    if (faltante !== -1) {
      await this.router.navigate([RUTA_CARRITO_VIAJEROS], {
        queryParams: { paso: faltante + 1 },
        replaceUrl: true,
      });
      return;
    }
    this.paso.set(paso);
    this.crearFormulario(cotizacion.vuelos[paso - 1]);
    this.enfocarTitulo();
  }

  private crearFormulario(vuelo: VueloContinuacion): void {
    this.servidor = new ErroresServidor();
    const lista = crearViajeros(this.servidor, vuelo.pasajeros);
    lista.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      revalidarDocumentos(lista);
      if (!this.copiando) {
        this.copiadosDe.set(null);
      }
    });
    this.viajeros.set(lista);
    this.avisoReglas.set(null);
    this.errorPerfil.set(null);
    this.copiadosDe.set(null);
    this.rellenarGuardados(lista, vuelo);
  }

  /** Al volver con «Editar viajeros» o «Volver al vuelo», los datos escritos reaparecen. */
  private rellenarGuardados(lista: FormArray<GrupoViajero>, vuelo: VueloContinuacion): void {
    const guardados = this.recorrido.viajerosDe(vuelo.idItem);
    if (guardados !== null && guardados.length === lista.length) {
      this.copiando = true;
      guardados.forEach((v, i) => ponerViajero(lista.at(i), v));
      this.copiando = false;
    }
    // Si el paso final volvió con errores de reglas del servidor, se muestran en su campo.
    const errores = this.recorrido.tomarErrores(vuelo.idItem);
    if (errores.length > 0) {
      this.aplicarErrores(errores, null);
    }
  }

  private enfocarTitulo(): void {
    afterNextRender(() => this.encabezado()?.nativeElement.focus(), { injector: this.injector });
  }

  /** «Usar mis datos» (solo viajero 1). */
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

  /** «Usar los mismos viajeros del vuelo NNNN»: copia los datos y deja la insignia (N2). */
  protected usarLosMismos(origen: VueloContinuacion): void {
    const lista = this.viajeros();
    const guardados = this.recorrido.viajerosDe(origen.idItem);
    if (lista === null || guardados === null || guardados.length !== lista.length) {
      return;
    }
    this.copiando = true;
    guardados.forEach((v, i) => ponerViajero(lista.at(i), v));
    this.copiando = false;
    revalidarDocumentos(lista);
    this.avisoReglas.set(null);
    this.copiadosDe.set(origen.codigo);
  }

  protected volver(): void {
    const paso = this.paso();
    if (paso <= 1) {
      void this.router.navigateByUrl(RUTA_CARRITO);
    } else {
      void this.router.navigate([RUTA_CARRITO_VIAJEROS], { queryParams: { paso: paso - 1 } });
    }
  }

  protected alEnviar(evento: Event): void {
    evento.preventDefault();
    void this.continuar();
  }

  protected async continuar(): Promise<void> {
    const lista = this.viajeros();
    const vuelo = this.vuelo();
    if (lista === null || vuelo === null || this.enviando()) {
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
      await this.api.validarViajeros([vuelo.codigo], entradas);
      this.recorrido.guardarViajeros(vuelo.idItem, entradas);
      if (this.esUltimo()) {
        await this.router.navigateByUrl(RUTA_CARRITO_CONFIRMAR);
      } else {
        await this.router.navigate([RUTA_CARRITO_VIAJEROS], {
          queryParams: { paso: this.paso() + 1 },
        });
      }
    } catch (err) {
      const delServidor = erroresDeCampo(err);
      this.aplicarErrores(
        delServidor.map((e) => ({ idItem: vuelo.idItem, ...e })),
        delServidor.length === 0 ? mensajeDeError(err) : null,
      );
    } finally {
      this.enviando.set(false);
    }
  }

  /** Cada error del servidor va a su campo; la falta de adulto y lo demás, a un aviso sobre los botones. */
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
