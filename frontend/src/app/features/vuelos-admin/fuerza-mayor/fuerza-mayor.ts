import { BreakpointObserver } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatOption, MatSelect, MatSelectTrigger } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map, startWith } from 'rxjs';
import { Aviso } from '../../../compartido/aviso/aviso';
import { InsigniaVuelo } from '../../../compartido/insignia-vuelo/insignia-vuelo';
import { PaginadorNumerado } from '../../../compartido/paginador-numerado/paginador-numerado';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import {
  CandidatoFuerzaMayor,
  PantallaFuerzaMayor,
  ReservaFuerzaMayor,
  ResultadoFuerzaMayor,
  TiqueteFuerzaMayor,
  TipoSolucion,
} from '../../../core/modelos/fuerza-mayor';
import { ClaseVuelo } from '../../../core/modelos/vuelo';
import { RUTA_VUELOS_ADMIN } from '../../../core/rutas';
import { FuerzaMayorApiService } from '../../../core/vuelos/fuerza-mayor-api.service';
import {
  DatosDialogoConfirmarFuerzaMayor,
  DialogoConfirmarFuerzaMayor,
} from '../dialogo-confirmar-fuerza-mayor/dialogo-confirmar-fuerza-mayor';
import {
  aplicarPorClase,
  asignar,
  calcularFaltas,
  ErrorLote,
  erroresEnVivo,
  MOTIVO_MAXIMO,
  MOTIVO_MINIMO,
  motivoRecortado,
  OpcionVuelo,
  opcionesDeVuelo,
  pesosDeDigitos,
  Razones,
  resolucionesDe,
  resumirLote,
  solucionCompleta,
  solucionDeReserva,
  Soluciones,
  textoFaltan,
  textoRevisa,
  ubicarErroresDelServidor,
  puntosDe,
} from './lote';
import { ResultadoFuerzaMayorVista } from './resultado-fuerza-mayor';

/** Reservas por página (`HU12-V1`). */
export const RESERVAS_POR_PAGINA = 5;

export const NOMBRE_TIPO: Record<TipoSolucion, string> = {
  REPROGRAMAR: 'Reprogramar',
  REUBICAR: 'Reubicar',
  REINTEGRAR: 'Reintegrar',
};

export const NOMBRE_CLASE: Record<ClaseVuelo, string> = {
  ECONOMICA: 'Económica',
  PRIMERA: 'Primera clase',
};

const CLASES: ClaseVuelo[] = ['ECONOMICA', 'PRIMERA'];
const TIPOS: TipoSolucion[] = ['REPROGRAMAR', 'REUBICAR', 'REINTEGRAR'];

/** Qué falló al confirmar y no se puede ubicar en un campo. */
type AvisoEnvio =
  | { tipo: 'red'; mensaje: string }
  | { tipo: 'modificado'; mensaje: string }
  | { tipo: 'cerrado'; mensaje: string }
  | { tipo: 'conflicto'; mensaje: string }
  | { tipo: 'reglas'; mensaje: string; detalles: string[] };

/**
 * Cancelación por fuerza mayor (HU-12): pantalla única de resoluciones (`HU12-V1` a `V5` y `V7`),
 * confirmación (`HU12-V6`) y resultado (`HU12-V8`). La lógica del lote vive en `lote.ts`; aquí solo
 * se conecta con signals. El navegador solo ayuda a corregir a tiempo: el backend valida todo
 * otra vez y manda.
 */
@Component({
  selector: 'app-fuerza-mayor',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatOption,
    MatProgressBar,
    MatProgressSpinner,
    MatSelect,
    MatSelectTrigger,
    Aviso,
    InsigniaVuelo,
    PaginadorNumerado,
    ResultadoFuerzaMayorVista,
  ],
  templateUrl: './fuerza-mayor.html',
  styleUrl: './fuerza-mayor.scss',
})
export class FuerzaMayor {
  private readonly api = inject(FuerzaMayorApiService);
  private readonly dialogo = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly rutaLista = RUTA_VUELOS_ADMIN;
  protected readonly clases = CLASES;
  protected readonly tipos = TIPOS;
  protected readonly nombreTipo = NOMBRE_TIPO;
  protected readonly nombreClase = NOMBRE_CLASE;
  protected readonly motivoMaximo = MOTIVO_MAXIMO;
  protected readonly porPagina = RESERVAS_POR_PAGINA;

  /** Menos de 600 px: cada reserva es una tarjeta que se despliega. */
  protected readonly movil = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 599.98px)')
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  /* ---------- Carga ---------- */
  protected readonly datos = signal<PantallaFuerzaMayor | null>(null);
  protected readonly cargando = signal(true);
  protected readonly noEncontrado = signal(false);
  /** 409 al abrir (sin ventas o no editable): el formulario no se muestra. */
  protected readonly cerrado = signal<string | null>(null);
  protected readonly errorCarga = signal<string | null>(null);

  /* ---------- Lo que elige la persona ---------- */
  protected readonly motivoControl = new FormControl('', { nonNullable: true });
  protected readonly motivo = toSignal(
    this.motivoControl.valueChanges.pipe(startWith(this.motivoControl.value)),
    { initialValue: '' },
  );
  protected readonly soluciones = signal<Soluciones>({});
  protected readonly razones = signal<Razones>({});
  protected readonly claseTipo = signal<Record<ClaseVuelo, TipoSolucion | null>>({
    ECONOMICA: null,
    PRIMERA: null,
  });
  protected readonly claseVuelo = signal<Record<ClaseVuelo, number | null>>({
    ECONOMICA: null,
    PRIMERA: null,
  });
  protected readonly aplicado = signal<Record<ClaseVuelo, boolean>>({
    ECONOMICA: false,
    PRIMERA: false,
  });
  protected readonly pagina = signal(1);
  protected readonly desplegadas = signal<ReadonlySet<string>>(new Set());
  /** Texto para lectores de pantalla tras «Aplicar a la clase». */
  protected readonly anuncio = signal('');

  /* ---------- Confirmación ---------- */
  protected readonly enviando = signal(false);
  protected readonly avisoEnvio = signal<AvisoEnvio | null>(null);
  private readonly erroresServidor = signal<ErrorLote[]>([]);
  protected readonly resultado = signal<ResultadoFuerzaMayor | null>(null);

  /** El campo del motivo se pinta en error cuando hay un error del motivo. */
  protected readonly coincidenciaMotivo: ErrorStateMatcher = {
    isErrorState: () => this.errorDe('motivo').length > 0,
  };

  /* ---------- Derivados ---------- */
  protected readonly reservas = computed(() => this.datos()?.reservas ?? []);
  protected readonly paginaReservas = computed(() => {
    const inicio = (this.pagina() - 1) * RESERVAS_POR_PAGINA;
    return this.reservas().slice(inicio, inicio + RESERVAS_POR_PAGINA);
  });
  protected readonly rangoReservas = computed(() => {
    const total = this.reservas().length;
    const inicio = (this.pagina() - 1) * RESERVAS_POR_PAGINA + 1;
    const fin = Math.min(this.pagina() * RESERVAS_POR_PAGINA, total);
    return `Mostrando ${inicio}–${fin} de ${total} ${total === 1 ? 'reserva' : 'reservas'}`;
  });
  protected readonly clasesConTiquetes = computed(() => {
    const c = this.datos()?.conteos;
    return CLASES.filter((k) => (k === 'ECONOMICA' ? (c?.economica ?? 0) : (c?.primera ?? 0)) > 0);
  });
  protected readonly totalTiquetes = computed(() =>
    this.reservas().reduce((n, r) => n + r.tiquetes.length, 0),
  );
  protected readonly resoluciones = computed(() =>
    resolucionesDe(this.reservas(), this.soluciones()),
  );
  protected readonly resumen = computed(() => resumirLote({ reservas: this.reservas(), candidatos: this.datos()?.candidatos ?? [], ocupacion: this.datos()?.ocupacion ?? [], documentosActivos: this.datos()?.documentosActivos ?? [] }, this.resoluciones()));
  protected readonly resueltos = computed(() => this.resumen().resueltos);
  /** Reservas con un menor sin unificar: código para mostrar e id para saltar. */
  protected readonly porCorregir = computed(() => {
    const codigos = new Set(this.resumen().reservasPorCorregir);
    return this.reservas().filter((r) => codigos.has(r.codigoReserva));
  });
  protected readonly completo = computed(() => this.resumen().pendientes === 0);
  protected readonly porcentaje = computed(() => {
    const total = this.totalTiquetes();
    return total === 0 ? 0 : Math.round((this.resueltos() / total) * 100);
  });
  protected readonly faltas = computed(() =>
    calcularFaltas(this.reservas(), this.soluciones(), this.motivo()),
  );
  protected readonly faltan = computed(() => textoFaltan(this.faltas()));
  private readonly erroresVivo = computed(() => {
    const d = this.datos();
    return d === null
      ? []
      : erroresEnVivo(
          d,
          this.soluciones(),
          this.razones(),
          this.motivo(),
          CLASES.filter((k) => this.aplicado()[k]),
        );
  });
  protected readonly errores = computed(() => [...this.erroresVivo(), ...this.erroresServidor()]);
  protected readonly puntos = computed(() => puntosDe(this.errores()));
  protected readonly revisa = computed(() => textoRevisa(this.puntos()));
  protected readonly puedeConfirmar = computed(
    () =>
      this.datos() !== null &&
      !this.enviando() &&
      this.faltan() === null &&
      this.completo() &&
      this.porCorregir().length === 0 &&
      this.errores().length === 0,
  );
  /** Cupos de los vuelos nuevos elegidos: usados contra libres por clase. */
  protected readonly cuposVuelos = computed(() => {
    const candidatos = new Map((this.datos()?.candidatos ?? []).map((c) => [c.codigo, c]));
    return this.resumen().cuposUsados.map((u) => ({
      codigo: u.codigo,
      lineas: CLASES.filter((k) => u[k] > 0).map((k) => {
        const libres = candidatos.get(u.codigo)?.cupos[k] ?? 0;
        return { clase: k, usados: u[k], libres, faltan: Math.max(0, u[k] - libres) };
      }),
    }));
  });

  private codigo = '';
  private solicitud = 0;

  constructor() {
    // Cambiar el motivo también deja atrás los errores que mandó el servidor.
    this.motivoControl.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.editado());
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        this.codigo = params.get('codigo') ?? '';
        void this.cargar();
      });
  }

  /* ---------- Carga ---------- */

  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.errorCarga.set(null);
    this.noEncontrado.set(false);
    this.cerrado.set(null);
    try {
      const datos = await this.api.obtener(this.codigo);
      if (solicitud === this.solicitud) {
        this.reiniciar();
        this.datos.set(datos);
      }
    } catch (err) {
      if (solicitud === this.solicitud) {
        this.datos.set(null);
        if (err instanceof HttpErrorResponse && err.status === 404) {
          this.noEncontrado.set(true);
        } else if (err instanceof HttpErrorResponse && err.status === 409) {
          this.cerrado.set(mensajeDeError(err));
        } else {
          this.errorCarga.set(mensajeDeError(err));
        }
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.cargando.set(false);
      }
    }
  }

  /** Vuelve a lo de fábrica: se usa al cargar de nuevo y pierde lo elegido. */
  private reiniciar(): void {
    this.motivoControl.reset('');
    this.soluciones.set({});
    this.razones.set({});
    this.claseTipo.set({ ECONOMICA: null, PRIMERA: null });
    this.claseVuelo.set({ ECONOMICA: null, PRIMERA: null });
    this.aplicado.set({ ECONOMICA: false, PRIMERA: false });
    this.pagina.set(1);
    this.desplegadas.set(new Set());
    this.anuncio.set('');
    this.avisoEnvio.set(null);
    this.erroresServidor.set([]);
    this.resultado.set(null);
  }

  /* ---------- Lectura de lo elegido (para la plantilla) ---------- */

  protected solucionDe(t: TiqueteFuerzaMayor) {
    return this.soluciones()[t.idTiquete];
  }

  /** Errores marcados para un campo (`motivo`, `tiquete:<id>`, `reserva:<id>`). */
  protected errorDe(campo: string): string[] {
    return this.errores()
      .filter((e) => e.campo === campo)
      .map((e) => e.mensaje);
  }

  protected errorDeVuelo(codigo: number): string[] {
    return this.errores()
      .filter((e) => e.punto === `vuelo:${codigo}`)
      .map((e) => e.mensaje);
  }

  /** Errores de cupo del vuelo elegido en la fila de una clase. */
  protected errorDeClase(clase: ClaseVuelo): string[] {
    const codigo = this.claseVuelo()[clase];
    if (codigo === null || !this.aplicado()[clase]) {
      return [];
    }
    return this.errores()
      .filter((e) => e.campo === `vuelo:${codigo}:${clase}`)
      .map((e) => e.mensaje);
  }

  protected razonesDeClase(clase: ClaseVuelo): number {
    const razones = this.razones();
    return this.reservas().reduce(
      (n, r) =>
        n + r.tiquetes.filter((t) => t.clase === clase && razones[t.idTiquete] !== undefined).length,
      0,
    );
  }

  protected opcionesClase(clase: ClaseVuelo): OpcionVuelo[] {
    const d = this.datos();
    const tipo = this.claseTipo()[clase];
    if (d === null || tipo === null || tipo === 'REINTEGRAR') {
      return [];
    }
    const modelo = { viajero: { idViajero: '', menor: false, claveDocumento: '' }, idTiquete: '', precioPagado: '0' };
    return opcionesDeVuelo(d, tipo, [{ ...modelo, clase }], null);
  }

  protected opcionesTiquete(r: ReservaFuerzaMayor, t: TiqueteFuerzaMayor): OpcionVuelo[] {
    const d = this.datos();
    const s = this.solucionDe(t);
    if (d === null || s === undefined || s.tipo === 'REINTEGRAR') {
      return [];
    }
    return opcionesDeVuelo(d, s.tipo, [t], r, s.codigoVueloNuevo);
  }

  protected opcionesReserva(r: ReservaFuerzaMayor): OpcionVuelo[] {
    const d = this.datos();
    const estado = solucionDeReserva(r, this.soluciones());
    if (d === null || estado.estado !== 'UNIFICADA' || estado.solucion.tipo === 'REINTEGRAR') {
      return [];
    }
    return opcionesDeVuelo(d, estado.solucion.tipo, r.tiquetes, r, estado.solucion.codigoVueloNuevo);
  }

  protected candidato(codigo: number | null): CandidatoFuerzaMayor | null {
    return this.datos()?.candidatos.find((c) => c.codigo === codigo) ?? null;
  }

  /** «1020 · 17/11 · 18:45» */
  protected etiquetaCorta(codigo: number | null): string {
    const c = this.candidato(codigo);
    return c === null ? '' : `${c.codigo} · ${c.salida.fecha.slice(0, 5)} · ${c.salida.hora}`;
  }

  protected reservaUnificada(r: ReservaFuerzaMayor) {
    return solucionDeReserva(r, this.soluciones());
  }

  protected faltaEnReserva(r: ReservaFuerzaMayor): boolean {
    return r.tiquetes.some((t) => !solucionCompleta(this.solucionDe(t)));
  }

  protected tieneErrorReserva(r: ReservaFuerzaMayor): boolean {
    return this.errores().some(
      (e) =>
        e.campo === `reserva:${r.idReserva}` ||
        r.tiquetes.some((t) => e.campo === `tiquete:${t.idTiquete}`),
    );
  }

  protected tarjeta(t: TiqueteFuerzaMayor): string {
    return t.tarjetaUltimos4 === null
      ? 'A la tarjeta con que se pagó'
      : `A la tarjeta •••• ${t.tarjetaUltimos4}`;
  }

  protected pesos(digitos: string): string {
    return pesosDeDigitos(digitos);
  }

  protected edadTexto(t: TiqueteFuerzaMayor): string {
    return t.viajero.menor
      ? `Menor · ${t.viajero.edad} ${t.viajero.edad === 1 ? 'año' : 'años'}`
      : 'Adulto';
  }

  protected claseCorta(t: TiqueteFuerzaMayor): string {
    return t.clase === 'PRIMERA' ? 'Primera' : 'Económica';
  }

  protected nombre(t: TiqueteFuerzaMayor): string {
    return `${t.viajero.nombres} ${t.viajero.apellidos}`;
  }

  protected separador(i: number, n: number): string {
    return i === 0 ? '' : i === n - 1 ? ' y ' : ', ';
  }

  protected plural(n: number, uno: string, varios: string): string {
    return `${n} ${n === 1 ? uno : varios}`;
  }

  protected cuposTexto(n: number): string {
    return n === 1 ? 'cupo' : 'cupos';
  }

  protected contadorMotivo(): number {
    return this.motivo().length;
  }

  protected ayudaMotivo(): string {
    return `Obligatorio, de ${MOTIVO_MINIMO} a ${MOTIVO_MAXIMO} caracteres. Lo reciben todos los afectados y se publica en noticias.`;
  }

  /* ---------- Cambios ---------- */

  private editado(): void {
    this.erroresServidor.set([]);
    this.avisoEnvio.update((a) => (a?.tipo === 'modificado' || a?.tipo === 'cerrado' ? a : null));
  }

  private poner(r: { soluciones: Soluciones; razones: Razones }): void {
    this.soluciones.set(r.soluciones);
    this.razones.set(r.razones);
    this.editado();
  }

  protected tipoDeClase(clase: ClaseVuelo, tipo: TipoSolucion): void {
    this.claseTipo.update((v) => ({ ...v, [clase]: tipo }));
    this.claseVuelo.update((v) => ({ ...v, [clase]: null }));
    this.aplicado.update((v) => ({ ...v, [clase]: false }));
  }

  protected vueloDeClase(clase: ClaseVuelo, codigo: number): void {
    this.claseVuelo.update((v) => ({ ...v, [clase]: codigo }));
    this.aplicado.update((v) => ({ ...v, [clase]: false }));
  }

  protected puedeAplicar(clase: ClaseVuelo): boolean {
    const tipo = this.claseTipo()[clase];
    return tipo !== null && (tipo === 'REINTEGRAR' || this.claseVuelo()[clase] !== null);
  }

  protected aplicarClase(clase: ClaseVuelo): void {
    const d = this.datos();
    const tipo = this.claseTipo()[clase];
    if (d === null || tipo === null || !this.puedeAplicar(clase)) {
      return;
    }
    this.poner(
      aplicarPorClase(d, this.soluciones(), this.razones(), clase, {
        tipo,
        codigoVueloNuevo: tipo === 'REINTEGRAR' ? null : this.claseVuelo()[clase],
      }),
    );
    this.aplicado.update((v) => ({ ...v, [clase]: true }));
    const sin = this.razonesDeClase(clase);
    const total = d.reservas.reduce(
      (n, r) => n + r.tiquetes.filter((t) => t.clase === clase).length,
      0,
    );
    this.anuncio.set(
      sin === 0
        ? `Solución aplicada a ${this.plural(total, 'tiquete', 'tiquetes')} de ${NOMBRE_CLASE[clase]}.`
        : `Solución aplicada a ${this.plural(total - sin, 'tiquete', 'tiquetes')} de ${NOMBRE_CLASE[clase]}; ${this.plural(sin, 'tiquete quedó', 'tiquetes quedaron')} sin solución.`,
    );
  }

  protected tipoDeTiquete(t: TiqueteFuerzaMayor, tipo: TipoSolucion): void {
    this.poner(asignar(this.soluciones(), this.razones(), [t.idTiquete], { tipo, codigoVueloNuevo: null }));
  }

  protected vueloDeTiquete(t: TiqueteFuerzaMayor, codigo: number): void {
    const actual = this.solucionDe(t);
    if (actual === undefined) {
      return;
    }
    this.poner(
      asignar(this.soluciones(), this.razones(), [t.idTiquete], {
        tipo: actual.tipo,
        codigoVueloNuevo: codigo,
      }),
    );
  }

  protected tipoDeReserva(r: ReservaFuerzaMayor, tipo: TipoSolucion): void {
    this.poner(
      asignar(
        this.soluciones(),
        this.razones(),
        r.tiquetes.map((t) => t.idTiquete),
        { tipo, codigoVueloNuevo: null },
      ),
    );
  }

  protected vueloDeReserva(r: ReservaFuerzaMayor, codigo: number): void {
    const estado = solucionDeReserva(r, this.soluciones());
    if (estado.estado !== 'UNIFICADA') {
      return;
    }
    this.poner(
      asignar(
        this.soluciones(),
        this.razones(),
        r.tiquetes.map((t) => t.idTiquete),
        { tipo: estado.solucion.tipo, codigoVueloNuevo: codigo },
      ),
    );
  }

  protected cambiarPagina(pagina: number): void {
    this.pagina.set(pagina);
    afterNextRender(() => this.anfitrion.nativeElement.querySelector<HTMLElement>('#reservas')?.focus(), {
      injector: this.injector,
    });
  }

  protected alternarReserva(id: string): void {
    this.desplegadas.update((s) => {
      const nueva = new Set(s);
      if (nueva.has(id)) {
        nueva.delete(id);
      } else {
        nueva.add(id);
      }
      return nueva;
    });
  }

  protected estaDesplegada(id: string): boolean {
    return !this.movil() || this.desplegadas().has(id);
  }

  /** Lleva al punto marcado: cambia de página, despliega la reserva y mueve el foco. */
  protected irAPunto(punto: string): void {
    const [tipo, id] = punto.split(':');
    let reserva: ReservaFuerzaMayor | undefined;
    if (tipo === 'reserva' || tipo === 'encabezado') {
      reserva = this.reservas().find((r) => r.idReserva === id);
    } else if (tipo === 'tiquete') {
      reserva = this.reservas().find((r) => r.tiquetes.some((t) => t.idTiquete === id));
    }
    if (reserva !== undefined) {
      const indice = this.reservas().indexOf(reserva);
      this.pagina.set(Math.floor(indice / RESERVAS_POR_PAGINA) + 1);
      const idReserva = reserva.idReserva;
      this.desplegadas.update((s) => new Set(s).add(idReserva));
    }
    afterNextRender(
      () => {
        const destino = tipo === 'motivo' ? 'punto-motivo-campo' : `punto-${tipo}-${id}`;
        const el = this.anfitrion.nativeElement.querySelector<HTMLElement>(`#${destino}`);
        el?.focus();
        el?.scrollIntoView?.({ block: tipo === 'encabezado' ? 'start' : 'center' });
      },
      { injector: this.injector },
    );
  }

  /* ---------- Confirmar ---------- */

  protected confirmar(): void {
    const d = this.datos();
    if (d === null || !this.puedeConfirmar()) {
      return;
    }
    const datos: DatosDialogoConfirmarFuerzaMayor = {
      vuelo: d.vuelo,
      resumen: this.resumen(),
      tiquetes: this.totalTiquetes(),
      reservasSinPagar: d.conteos.reservasSinPagar,
      motivo: motivoRecortado(this.motivo()),
    };
    this.dialogo
      .open<DialogoConfirmarFuerzaMayor, DatosDialogoConfirmarFuerzaMayor, boolean>(
        DialogoConfirmarFuerzaMayor,
        { data: datos, width: '640px', maxWidth: '95vw', disableClose: true },
      )
      .afterClosed()
      .subscribe((acepto) => {
        if (acepto === true) {
          void this.enviar();
        }
      });
  }

  protected async enviar(): Promise<void> {
    const d = this.datos();
    if (d === null || this.enviando()) {
      return;
    }
    const resoluciones = this.resoluciones();
    this.enviando.set(true);
    this.avisoEnvio.set(null);
    this.erroresServidor.set([]);
    try {
      const resultado = await this.api.confirmar(this.codigo, {
        version: d.vuelo.version,
        motivo: motivoRecortado(this.motivo()),
        resoluciones,
      });
      this.resultado.set(resultado);
    } catch (err) {
      this.rechazado(err, d, resoluciones.map((r) => r.idTiquete));
    } finally {
      this.enviando.set(false);
    }
  }

  private rechazado(err: unknown, d: PantallaFuerzaMayor, ids: string[]): void {
    const codigo = codigoDeError(err);
    const mensaje = mensajeDeError(err);
    if (codigo === 'VUELO_MODIFICADO') {
      this.avisoEnvio.set({ tipo: 'modificado', mensaje: 'El vuelo cambió, recarga.' });
      return;
    }
    if (codigo === 'VUELO_NO_EDITABLE' || codigo === 'VUELO_SIN_VENTAS') {
      this.avisoEnvio.set({ tipo: 'cerrado', mensaje });
      return;
    }
    const estado = err instanceof HttpErrorResponse ? err.status : 0;
    if (estado === 400 || (estado === 409 && codigo === 'CUPO_INSUFICIENTE')) {
      const { errores, sinUbicar } = ubicarErroresDelServidor(d, ids, erroresDeCampo(err));
      this.erroresServidor.set(errores);
      this.avisoEnvio.set({
        tipo: 'reglas',
        mensaje:
          errores.length > 0
            ? 'No se canceló el vuelo. Corrige los puntos marcados y confirma de nuevo.'
            : mensaje,
        detalles: sinUbicar,
      });
      return;
    }
    if (estado === 409) {
      this.avisoEnvio.set({ tipo: 'conflicto', mensaje });
      return;
    }
    this.avisoEnvio.set({ tipo: 'red', mensaje });
  }

  /** Datos de la salida para el resultado y los títulos. */
  protected get vuelo() {
    return this.datos()?.vuelo ?? null;
  }
}
