import { HttpErrorResponse } from '@angular/common/http';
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
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatRadioButton, MatRadioChange, MatRadioGroup } from '@angular/material/radio';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { InsigniaVuelo } from '../../../compartido/insignia-vuelo/insignia-vuelo';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import { datoTarjeta, pesosDeCadena } from '../../../core/modelos/billetera';
import { PaginaSolucion, SolucionEnvio, ViajeroSolucion } from '../../../core/modelos/fuerza-mayor';
import {
  AvisoDetalleReserva,
  textoFechaHora,
  TEXTO_CLASE,
  TipoSolucion,
} from '../../../core/modelos/reserva';
import { ReservasApiService } from '../../../core/reservas/reservas-api.service';
import { RUTA_MIS_VIAJES, rutaDetalleReserva } from '../../../core/rutas';
import {
  DatosDialogoConfirmarSolucion,
  DialogoConfirmarSolucion,
  RechazoSolucion,
  ResultadoDialogoSolucion,
} from './dialogo-confirmar-solucion';
import { OpcionVuelo, opcionesDeVuelo, textoFaltan } from './opciones-vuelo';
import {
  DatosSolucion,
  ResumenSolucion,
  resumirSolucion,
  sumarDigitos,
  validarSolucion,
} from './reglas-solucion';

const MENSAJE_NO_ENCONTRADA = 'No encontramos esa compra.';

/** Lo elegido para un viajero; `codigoVueloNuevo` nulo mientras no elige el vuelo. */
export interface Eleccion {
  tipo: TipoSolucion;
  codigoVueloNuevo: number | null;
}

/**
 * Lo que se resuelve de una vez: un viajero, o todos los de una reserva con un menor, que llevan la
 * misma solución y el mismo vuelo (E6, RF-27).
 */
export interface Bloque {
  clave: string;
  viajeros: ViajeroSolucion[];
  compartido: boolean;
}

const TIPOS: { tipo: TipoSolucion; texto: string; ayuda: string; icono: string }[] = [
  {
    tipo: 'REPROGRAMAR',
    texto: 'Reprogramar',
    ayuda: 'Otro vuelo con el mismo origen y destino.',
    icono: 'event_repeat',
  },
  {
    tipo: 'REUBICAR',
    texto: 'Reubicar',
    ayuda: 'Otro vuelo con el mismo origen o el mismo destino.',
    icono: 'alt_route',
  },
  { tipo: 'REINTEGRAR', texto: 'Reembolsar', ayuda: '', icono: 'currency_exchange' },
];

/** Campo del error de una solución: `soluciones[3]`. */
const CAMPO_SOLUCION = /^soluciones\[(\d+)\]$/;
const CAMPO_VUELO = /^vuelo:(\d+):(?:ECONOMICA|PRIMERA)$/;

/**
 * Página del comprador para elegir la solución de su compra cuando el vuelo se canceló por fuerza
 * mayor (`/mis-viajes/:id/solucion`, HU-12, E6; plan §8.2). Un bloque por viajero con «Reprogramar»,
 * «Reubicar» o «Reembolsar» y, para las dos primeras, la lista de vuelos nuevos (el que no tiene cupo,
 * deshabilitado). Con un menor hay un solo bloque para toda la reserva. «Confirmar la solución» queda
 * inactivo mientras falte un viajero; el diálogo final hace el envío. El backend valida siempre: las
 * reglas del navegador (`reglas-solucion.ts`) solo dan buena experiencia.
 */
@Component({
  selector: 'app-solucion-fuerza-mayor',
  imports: [
    MatAnchor,
    MatButton,
    MatIcon,
    MatProgressBar,
    MatRadioButton,
    MatRadioGroup,
    RouterLink,
    Aviso,
    InsigniaVuelo,
  ],
  templateUrl: './solucion-fuerza-mayor.html',
  styleUrl: './solucion-fuerza-mayor.scss',
})
export class SolucionFuerzaMayor {
  private readonly api = inject(ReservasApiService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialogo = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly encabezado = viewChild<ElementRef<HTMLElement>>('encabezado');

  protected readonly rutaMisViajes = RUTA_MIS_VIAJES;
  protected readonly tipos = TIPOS;

  protected readonly datos = signal<PaginaSolucion | null>(null);
  protected readonly cargando = signal(true);
  protected readonly noEncontrada = signal(false);
  protected readonly mensajeNoEncontrada = signal(MENSAJE_NO_ENCONTRADA);
  protected readonly rutaDetalle = signal('');
  /** Plazo vencido o ya resuelta al abrir la página: el mensaje del backend (409) */
  protected readonly bloqueo = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  /** `idTiquete` → lo elegido; un viajero ausente no ha elegido */
  protected readonly elecciones = signal<Readonly<Record<string, Eleccion>>>({});
  /** Errores del último rechazo del backend por viajero (se quitan al cambiar su elección) */
  private readonly erroresViajero = signal<Readonly<Record<string, string[]>>>({});
  /** Rechazo que no se puede ubicar en un viajero (solución incompleta, etc.) */
  protected readonly avisoRechazo = signal<string | null>(null);
  /** Anuncio para lectores de pantalla de lo que cambia al elegir */
  protected readonly anuncio = signal('');

  protected readonly tarjeta = computed(() => {
    const t = this.datos()?.tarjeta;
    return t === undefined ? '' : datoTarjeta(t);
  });
  protected readonly plazo = computed(() => {
    const d = this.datos();
    return d === null ? '' : textoFechaHora(d.plazo);
  });
  protected readonly salida = computed(() => {
    const s = this.datos()?.vuelo.salida;
    return s === undefined ? '' : `${s.fecha} · ${s.hora} · ${s.ciudad}, ${s.zona}`;
  });

  protected readonly bloques = computed<Bloque[]>(() => {
    const d = this.datos();
    if (d === null) {
      return [];
    }
    return d.incluyeMenor
      ? [{ clave: 'reserva', viajeros: d.viajeros, compartido: true }]
      : d.viajeros.map((v) => ({ clave: v.idTiquete, viajeros: [v], compartido: false }));
  });

  /** La forma que esperan las reglas; sin documentos (el backend oculta lo que choca por J4). */
  private readonly datosReglas = computed<DatosSolucion | null>(() => {
    const d = this.datos();
    if (d === null) {
      return null;
    }
    return {
      reserva: {
        idReserva: d.idReserva,
        codigoReserva: d.codigoReserva,
        idCliente: '',
        tiquetes: d.viajeros.map((v) => ({
          idTiquete: v.idTiquete,
          clase: v.clase,
          precioPagado: v.precioPagado,
          viajero: { idViajero: v.idTiquete, menor: v.menor, claveDocumento: v.idTiquete },
        })),
      },
      candidatos: d.candidatos.map((c) => ({ codigo: c.codigo, accion: c.accion, cupos: c.cupos })),
      ocupacion: d.ocupacion,
      documentosActivos: [],
    };
  });

  /** Las soluciones completas, en el orden de los viajeros (así se envían). */
  protected readonly soluciones = computed<SolucionEnvio[]>(() => {
    const d = this.datos();
    const elecciones = this.elecciones();
    const lista: SolucionEnvio[] = [];
    for (const v of d?.viajeros ?? []) {
      const e = elecciones[v.idTiquete];
      if (e?.tipo === 'REINTEGRAR') {
        lista.push({ idTiquete: v.idTiquete, tipo: 'REINTEGRAR' });
      } else if (e?.codigoVueloNuevo != null) {
        lista.push({ idTiquete: v.idTiquete, tipo: e.tipo, codigoVueloNuevo: e.codigoVueloNuevo });
      }
    }
    return lista;
  });

  protected readonly resumen = computed<ResumenSolucion | null>(() => {
    const datos = this.datosReglas();
    return datos === null ? null : resumirSolucion(datos, this.soluciones());
  });
  private readonly errores = computed(() => {
    const datos = this.datosReglas();
    return datos === null
      ? { validacion: [], cupo: [] }
      : validarSolucion(datos, this.soluciones());
  });

  /** Viajeros que aún no tienen una solución completa. */
  protected readonly sinElegir = computed(() => {
    const d = this.datos();
    return d === null ? 0 : d.viajeros.length - this.soluciones().length;
  });
  protected readonly faltan = computed(() => textoFaltan(this.sinElegir()));
  protected readonly hayErrores = computed(() => {
    const { validacion, cupo } = this.errores();
    return validacion.length + cupo.length > 0;
  });
  protected readonly puedeConfirmar = computed(
    () => this.datos() !== null && this.sinElegir() === 0 && !this.hayErrores(),
  );
  protected readonly ayudaBoton = computed(
    () =>
      this.faltan() ?? (this.hayErrores() ? 'Corrige los puntos marcados para continuar.' : null),
  );
  protected readonly totalReembolso = computed(() =>
    pesosDeCadena(this.resumen()?.totalReintegrado ?? '0'),
  );
  /** Errores de cupo acumulado que ve el resumen: «El vuelo 1022 tiene 0 cupos libres …». */
  protected readonly erroresCupo = computed(() => this.errores().cupo.map((e) => e.mensaje));

  private id = '';
  private solicitud = 0;
  /** Ids de tiquete en el orden del último envío, para ubicar `soluciones[i]` del rechazo */
  private enviadas: string[] = [];

  constructor() {
    this.ruta.paramMap.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((params) => {
      this.id = params.get('id') ?? '';
      this.rutaDetalle.set(rutaDetalleReserva(this.id));
      this.elecciones.set({});
      void this.cargar();
    });
  }

  protected async cargar(): Promise<void> {
    const mia = ++this.solicitud;
    this.cargando.set(true);
    this.error.set(null);
    this.noEncontrada.set(false);
    this.bloqueo.set(null);
    try {
      const datos = await this.api.obtenerSolucion(this.id);
      if (mia === this.solicitud) {
        this.datos.set(datos);
        this.depurarElecciones(datos);
      }
    } catch (err) {
      if (mia === this.solicitud) {
        this.datos.set(null);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.mensajeNoEncontrada.set(mensajeDeError(err));
          this.noEncontrada.set(true);
        } else if (this.esBloqueo(err)) {
          this.bloqueo.set(mensajeDeError(err));
        } else {
          this.error.set(mensajeDeError(err));
        }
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

  /** `PLAZO_VENCIDO` o `SOLUCION_NO_DISPONIBLE`: no hay nada que elegir. */
  private esBloqueo(err: unknown): boolean {
    const codigo = codigoDeError(err);
    return codigo === 'PLAZO_VENCIDO' || codigo === 'SOLUCION_NO_DISPONIBLE';
  }

  /** Tras recargar, el vuelo elegido que ya no es candidato o ya no tiene cupo vuelve a «elige el vuelo». */
  private depurarElecciones(datos: PaginaSolucion): void {
    const vigentes = new Map(datos.candidatos.map((c) => [c.codigo, c]));
    const viajeros = new Map(datos.viajeros.map((v) => [v.idTiquete, v]));
    const nuevas: Record<string, Eleccion> = {};
    for (const [id, e] of Object.entries(this.elecciones())) {
      const v = viajeros.get(id);
      if (v === undefined) {
        continue;
      }
      const c = e.codigoVueloNuevo === null ? undefined : vigentes.get(e.codigoVueloNuevo);
      const sigue = e.codigoVueloNuevo === null || (c?.accion === e.tipo && c.cupos[v.clase] > 0);
      nuevas[id] = sigue ? e : { tipo: e.tipo, codigoVueloNuevo: null };
    }
    this.elecciones.set(nuevas);
  }

  /* ---------- Lo que ve cada bloque ---------- */

  protected nombre(v: ViajeroSolucion): string {
    return `${v.nombres} ${v.apellidos}`.trim();
  }

  protected titulo(b: Bloque): string {
    return b.compartido ? 'Solución de la reserva' : this.nombre(b.viajeros[0]);
  }

  /** «Económica · $180.000» o, con varios, «3 viajeros · $540.000». */
  protected detalle(b: Bloque): string {
    if (b.compartido) {
      return `${b.viajeros.length} viajeros · ${this.pesos(this.montoDe(b))}`;
    }
    const v = b.viajeros[0];
    const edad = v.menor ? ` · Menor de edad (${v.edad} años)` : '';
    return `${TEXTO_CLASE[v.clase]} · ${this.pesos(v.precioPagado)}${edad}`;
  }

  protected nombres(b: Bloque): string {
    return b.viajeros.map((v) => this.nombre(v)).join(', ');
  }

  protected montoDe(b: Bloque): string {
    return sumarDigitos(b.viajeros.map((v) => v.precioPagado));
  }

  protected pesos(valor: string): string {
    return pesosDeCadena(valor);
  }

  protected textoReembolso(b: Bloque): string {
    return `Reembolsar ${this.pesos(this.montoDe(b))} a ${this.tarjeta()}`;
  }

  protected eleccion(b: Bloque): Eleccion | null {
    return this.elecciones()[b.viajeros[0].idTiquete] ?? null;
  }

  protected opciones(b: Bloque, tipo: TipoSolucion): OpcionVuelo[] {
    return tipo === 'REINTEGRAR'
      ? []
      : opcionesDeVuelo(this.datos()?.candidatos ?? [], tipo, b.viajeros);
  }

  protected sinVuelos(accion: TipoSolucion): string {
    return accion === 'REPROGRAMAR'
      ? 'No hay vuelos para reprogramar.'
      : 'No hay vuelos para reubicar.';
  }

  /** Mensajes sin repetir: los de las reglas en vivo y los del último rechazo del backend. */
  protected erroresDe(b: Bloque): string[] {
    const ids = new Set(b.viajeros.map((v) => v.idTiquete));
    const soluciones = this.soluciones();
    const { validacion, cupo } = this.errores();
    const e = this.eleccion(b);
    const mensajes: string[] = [];
    for (const err of validacion) {
      const indice = CAMPO_SOLUCION.exec(err.campo);
      if (indice === null ? b.compartido : ids.has(soluciones[Number(indice[1])]?.idTiquete)) {
        mensajes.push(err.mensaje);
      }
    }
    if (e?.codigoVueloNuevo != null) {
      for (const err of cupo) {
        if (CAMPO_VUELO.exec(err.campo)?.[1] === String(e.codigoVueloNuevo)) {
          mensajes.push(err.mensaje);
        }
      }
    }
    for (const id of ids) {
      mensajes.push(...(this.erroresViajero()[id] ?? []));
    }
    return [...new Set(mensajes)];
  }

  /* ---------- Elegir ---------- */

  protected elegirTipo(b: Bloque, evento: MatRadioChange): void {
    const tipo = evento.value as TipoSolucion;
    const actual = this.eleccion(b);
    if (actual?.tipo === tipo) {
      return;
    }
    this.asignar(b, { tipo, codigoVueloNuevo: null });
    this.anuncio.set(
      tipo === 'REINTEGRAR'
        ? `${this.titulo(b)}: ${this.textoReembolso(b)}.`
        : `${this.titulo(b)}: ${tipo === 'REPROGRAMAR' ? 'reprogramar' : 'reubicar'}. Elige el vuelo nuevo.`,
    );
  }

  protected elegirVuelo(b: Bloque, evento: MatRadioChange): void {
    const actual = this.eleccion(b);
    if (actual === null || actual.tipo === 'REINTEGRAR') {
      return;
    }
    this.asignar(b, { tipo: actual.tipo, codigoVueloNuevo: Number(evento.value) });
  }

  private asignar(b: Bloque, eleccion: Eleccion): void {
    const nuevas = { ...this.elecciones() };
    const erroresViajero = { ...this.erroresViajero() };
    for (const v of b.viajeros) {
      nuevas[v.idTiquete] = { ...eleccion };
      delete erroresViajero[v.idTiquete];
    }
    this.elecciones.set(nuevas);
    this.erroresViajero.set(erroresViajero);
    this.avisoRechazo.set(null);
  }

  /* ---------- Confirmar ---------- */

  protected async confirmar(): Promise<void> {
    const datos = this.datos();
    const resumen = this.resumen();
    if (datos === null || resumen === null || !this.puedeConfirmar()) {
      return;
    }
    this.avisoRechazo.set(null);
    const soluciones = this.soluciones();
    this.enviadas = soluciones.map((s) => s.idTiquete);
    const resultado = await new Promise<ResultadoDialogoSolucion | undefined>((resolver) =>
      this.dialogo
        .open<DialogoConfirmarSolucion, DatosDialogoConfirmarSolucion, ResultadoDialogoSolucion>(
          DialogoConfirmarSolucion,
          {
            data: {
              idReserva: datos.idReserva,
              codigoReserva: datos.codigoReserva,
              soluciones,
              resumen,
              tarjeta: this.tarjeta(),
            },
          },
        )
        .afterClosed()
        .subscribe(resolver),
    );
    if (resultado?.tipo === 'confirmada') {
      const aviso: AvisoDetalleReserva = {
        tipo: 'exito',
        texto: `Guardamos la solución de ${resultado.resultado.codigoReserva} y te enviamos la confirmación por correo.`,
      };
      await this.router.navigateByUrl(rutaDetalleReserva(datos.idReserva), {
        state: { avisoDetalle: aviso },
      });
    } else if (resultado?.tipo === 'rechazada') {
      await this.alRechazar(resultado.rechazo, datos.idReserva);
    }
  }

  private async alRechazar(rechazo: RechazoSolucion, idReserva: string): Promise<void> {
    if (rechazo.codigo === 'PLAZO_VENCIDO' || rechazo.codigo === 'SOLUCION_NO_DISPONIBLE') {
      // Ya no hay nada que elegir: el detalle cuenta lo que pasó con la compra.
      const aviso: AvisoDetalleReserva = { tipo: 'aviso', texto: rechazo.mensaje };
      await this.router.navigateByUrl(rutaDetalleReserva(idReserva), {
        state: { avisoDetalle: aviso },
      });
      return;
    }
    if (rechazo.estado === 404) {
      this.datos.set(null);
      this.mensajeNoEncontrada.set(rechazo.mensaje);
      this.noEncontrada.set(true);
      return;
    }
    this.marcarErrores(rechazo);
    // Cupos y reglas pueden haber cambiado: se recargan los candidatos sin perder lo elegido.
    await this.recargarCandidatos();
  }

  /**
   * Ubica los errores del rechazo: `soluciones[i]` en el viajero que se envió en ese lugar y
   * `vuelo:código:CLASE` en los viajeros que elegían ese vuelo; lo demás va en el aviso de arriba.
   */
  private marcarErrores(rechazo: RechazoSolucion): void {
    const porViajero: Record<string, string[]> = {};
    const marcar = (id: string, mensaje: string) => {
      porViajero[id] = [...(porViajero[id] ?? []), mensaje];
    };
    let general: string | null = null;
    for (const e of rechazo.errores) {
      const indice = CAMPO_SOLUCION.exec(e.campo);
      const vuelo = CAMPO_VUELO.exec(e.campo);
      const id = indice === null ? undefined : this.enviadas[Number(indice[1])];
      if (id !== undefined) {
        marcar(id, e.mensaje);
      } else if (vuelo !== null) {
        for (const [idTiquete, eleccion] of Object.entries(this.elecciones())) {
          if (eleccion.codigoVueloNuevo === Number(vuelo[1])) {
            marcar(idTiquete, e.mensaje);
          }
        }
      } else if (general === null) {
        general = e.mensaje;
      }
    }
    if (rechazo.errores.length === 0) {
      general = rechazo.mensaje;
    }
    this.erroresViajero.set(porViajero);
    this.avisoRechazo.set(general);
  }

  /** Como `cargar()`, pero sin la pantalla de carga: la página y lo elegido se quedan donde están. */
  private async recargarCandidatos(): Promise<void> {
    const mia = ++this.solicitud;
    try {
      const datos = await this.api.obtenerSolucion(this.id);
      if (mia === this.solicitud) {
        this.datos.set(datos);
        this.depurarElecciones(datos);
      }
    } catch (err) {
      if (mia === this.solicitud) {
        if (this.esBloqueo(err)) {
          await this.router.navigateByUrl(rutaDetalleReserva(this.id), {
            state: { avisoDetalle: { tipo: 'aviso', texto: mensajeDeError(err) } },
          });
        } else {
          this.avisoRechazo.set(mensajeDeError(err));
        }
      }
    }
  }
}
