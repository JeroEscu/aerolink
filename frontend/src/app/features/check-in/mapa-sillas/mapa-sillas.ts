import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MAT_BOTTOM_SHEET_DATA, MatBottomSheetRef } from '@angular/material/bottom-sheet';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { Aviso, TipoAviso } from '../../../compartido/aviso/aviso';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import {
  EstadoSillaMapa,
  MapaSillas as MapaSillasDto,
  ViajeroCheckin,
} from '../../../core/check-in/check-in.modelos';
import { codigoDeError, mensajeDeError } from '../../../core/errores/error-api';
import { TEXTO_CLASE } from '../../../core/modelos/reserva';
import { columnasMapa, tipoDeFila } from './columnas-mapa';
import { PosicionSilla, siguienteSilla, TECLAS_MAPA, TeclaMapa } from './navegacion-mapa';

/** Lo que recibe el mapa al abrirse (diálogo o hoja inferior). */
export interface DatosMapaSillas {
  token: string;
  viajero: ViajeroCheckin;
  /** «Vuelo 1032 · Pereira → Bogotá» */
  vuelo: string;
}

/** Cómo termina el mapa: el resultado lo aplica quien lo abrió (el estado del check-in es de su página). */
export type ResultadoMapaSillas =
  | { tipo: 'CAMBIADO'; token: string; viajero: ViajeroCheckin }
  /** El servidor dijo que el cambio ya estaba usado: la fila se marca igual */
  | { tipo: 'USADO' }
  | { tipo: 'VENCIDO'; mensaje: string };

type Fase = 'cargando' | 'listo' | 'no-puede' | 'falla';

interface AvisoMapa {
  tipo: TipoAviso;
  icono: string;
  titulo: string;
  texto: string;
}

interface SillaVista {
  tipo: 'SILLA';
  etiqueta: string;
  letra: string;
  estado: EstadoSillaMapa;
  nombre: string;
  seleccionable: boolean;
  columna: string;
}
type ElementoVista = SillaVista | { tipo: 'HUECO' | 'PASILLO'; columna: string };
interface FilaVista {
  fila: number;
  elementos: ElementoVista[];
}

export const TEXTO_ESTADO: Record<EstadoSillaMapa, string> = {
  DISPONIBLE: 'disponible',
  OCUPADA: 'ocupada por otro pasajero',
  TUYA: 'tu silla',
  NO_DISPONIBLE: 'no disponible, es de otra clase',
};

/**
 * Mapa de sillas: diálogo en escritorio, hoja inferior en móvil. Pide el
 * mapa armado por el servidor, deja elegir una silla disponible de la clase del viajero y la cambia
 * con «Confirmar silla». La tabla de la cabina nunca vive aquí: solo se dibuja lo que llega. El
 * foco se mueve por el mapa con las flechas (un solo tope de tabulación); cada silla es un botón
 * con nombre accesible «Silla 18D, disponible».
 */
@Component({
  selector: 'app-mapa-sillas',
  imports: [Aviso, MatButton, MatIcon, MatProgressSpinner],
  templateUrl: './mapa-sillas.html',
  styleUrl: './mapa-sillas.scss',
  host: { '[class.mapa--hoja]': 'esHoja', '[class.mapa--internacional]': 'internacional()' },
})
export class MapaSillas implements OnInit {
  private readonly api = inject(CheckInApiService);
  private readonly injector = inject(Injector);
  private readonly refDialogo = inject(MatDialogRef, { optional: true });
  private readonly refHoja = inject(MatBottomSheetRef, { optional: true });
  protected readonly datos = (inject(MAT_DIALOG_DATA, { optional: true }) ??
    inject(MAT_BOTTOM_SHEET_DATA, { optional: true })) as DatosMapaSillas;
  protected readonly esHoja = this.refHoja !== null;
  private readonly caja = viewChild<ElementRef<HTMLElement>>('caja');
  /** El servidor dijo que el cambio ya estaba usado: «Volver» se lo avisa a quien abrió el mapa */
  private cambioUsado = false;

  protected readonly fase = signal<Fase>('cargando');
  protected readonly mapa = signal<MapaSillasDto | null>(null);
  /** La silla elegida, distinta de la actual; nula si no se eligió otra */
  protected readonly seleccion = signal<string | null>(null);
  protected readonly guardando = signal(false);
  /** Error del último intento (silla tomada, validación…) o motivo de «no se puede» */
  protected readonly avisoError = signal<AvisoMapa | null>(null);
  /** La silla con el único tope de tabulación del mapa */
  protected readonly foco = signal<string | null>(null);

  protected readonly clase = computed(() => {
    const m = this.mapa();
    return m ? TEXTO_CLASE[m.clase] : '';
  });
  protected readonly internacional = computed(() => this.mapa()?.tipoVuelo === 'INTERNACIONAL');
  protected readonly actual = computed(() => this.mapa()?.sillaActual ?? '');
  protected readonly elegida = computed(() => this.seleccion() ?? this.actual());
  protected readonly hayCambio = computed(() => this.seleccion() !== null);

  /** El mapa del servidor con la elección ya dibujada: la elegida es «Tu silla» y la anterior vuelve a estar disponible. */
  protected readonly filas = computed<FilaVista[]>(() => {
    const m = this.mapa();
    if (!m) {
      return [];
    }
    const actual = m.sillaActual;
    const elegida = this.elegida();
    const internacional = m.tipoVuelo === 'INTERNACIONAL';
    return m.filas.map((f) => {
      const tipo = tipoDeFila(internacional, f.elementos.length);
      return {
        fila: f.fila,
        elementos: f.elementos.map((e, indice): ElementoVista => {
          const columna = columnasMapa(tipo, indice);
          if (e.tipo !== 'SILLA') {
            return { tipo: e.tipo, columna };
          }
          let estado = e.estado;
          if (estado === 'DISPONIBLE' || estado === 'TUYA') {
            estado = e.etiqueta === elegida ? 'TUYA' : 'DISPONIBLE';
          }
          let nombre = `Silla ${e.etiqueta}, ${TEXTO_ESTADO[estado]}`;
          if (estado === 'TUYA') {
            nombre = `Silla ${e.etiqueta}, tu silla ${e.etiqueta === actual ? 'actual' : 'elegida'}`;
          }
          return {
            tipo: 'SILLA',
            etiqueta: e.etiqueta,
            letra: e.etiqueta.slice(String(f.fila).length),
            estado,
            nombre,
            seleccionable: estado === 'DISPONIBLE' || estado === 'TUYA',
            columna,
          };
        }),
      };
    });
  });

  protected readonly avisoSeleccion = computed<AvisoMapa | null>(() =>
    this.hayCambio()
      ? {
          tipo: 'aviso',
          icono: 'info',
          titulo: `Elegiste la ${this.elegida()} (antes ${this.actual()}).`,
          texto:
            'Solo puedes cambiar la silla una vez antes de confirmar el check-in. Si eliges otra, no podrás volver a cambiarla.',
        }
      : null,
  );
  protected readonly aviso = computed(() => this.avisoError() ?? this.avisoSeleccion());

  ngOnInit(): void {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.fase.set('cargando');
    this.avisoError.set(null);
    try {
      this.poner(await this.api.mapa(this.datos.token, this.datos.viajero.idTiquete));
      if (this.mapa()?.cambioSillaUsado) {
        this.cambioUsado = true;
        this.noPuede('Ya usaste tu único cambio de silla.');
        return;
      }
      this.fase.set('listo');
      this.centrarEnLaSilla();
    } catch (err) {
      this.alFallarLaCarga(err);
    }
  }

  /** El mapa se abre mostrando la silla actual (en el internacional las primeras filas son de otra clase). */
  private centrarEnLaSilla(): void {
    afterNextRender(
      () => {
        const caja = this.caja()?.nativeElement;
        const silla = caja?.querySelector<HTMLElement>(`[data-silla="${this.actual()}"]`);
        if (!caja || !silla) {
          return;
        }
        // Con offsetTop, porque el diálogo se anima con una escala y los rectángulos saldrían distorsionados.
        caja.scrollTop = silla.offsetTop - caja.clientHeight / 2 + silla.offsetHeight / 2;
      },
      { injector: this.injector },
    );
  }

  private poner(mapa: MapaSillasDto): void {
    this.mapa.set(mapa);
    this.seleccion.set(null);
    this.foco.set(mapa.sillaActual);
  }

  private alFallarLaCarga(err: unknown): void {
    const mensaje = mensajeDeError(err);
    switch (codigoDeError(err)) {
      case 'CHECKIN_VENCIDO':
        this.cerrar({ tipo: 'VENCIDO', mensaje });
        return;
      case 'CHECKIN_NO_DISPONIBLE':
        this.noPuede(mensaje);
        return;
      default:
        this.avisoError.set({
          tipo: 'error',
          icono: 'error',
          titulo: 'No pudimos cargar el mapa de sillas.',
          texto: mensaje,
        });
        this.fase.set('falla');
    }
  }

  /** Sin mapa, el motivo y «Volver». */
  private noPuede(motivo: string): void {
    this.avisoError.set({
      tipo: 'error',
      icono: 'event_busy',
      titulo: 'No se puede cambiar la silla.',
      texto: motivo,
    });
    this.fase.set('no-puede');
  }

  protected elegir(silla: SillaVista): void {
    if (!silla.seleccionable || this.guardando()) {
      return;
    }
    this.avisoError.set(null);
    this.foco.set(silla.etiqueta);
    this.seleccion.set(silla.etiqueta === this.actual() ? null : silla.etiqueta);
    // El aviso de la elección aparece arriba y encoge el mapa: la silla elegida no debe quedar fuera de vista.
    afterNextRender(
      () =>
        this.caja()
          ?.nativeElement.querySelector<HTMLElement>(`[data-silla="${silla.etiqueta}"]`)
          ?.scrollIntoView?.({ block: 'nearest' }),
      { injector: this.injector },
    );
  }

  protected async confirmar(): Promise<void> {
    const nueva = this.seleccion();
    if (nueva === null || this.guardando()) {
      return;
    }
    this.guardando.set(true);
    this.bloquearCierre(true);
    this.avisoError.set(null);
    try {
      const r = await this.api.cambiarSilla(this.datos.token, this.datos.viajero.idTiquete, nueva);
      this.bloquearCierre(false);
      this.cerrar({ tipo: 'CAMBIADO', token: r.token, viajero: r.viajero });
    } catch (err) {
      this.bloquearCierre(false);
      await this.alFallarElCambio(err, nueva);
    } finally {
      this.guardando.set(false);
    }
  }

  private async alFallarElCambio(err: unknown, nueva: string): Promise<void> {
    const mensaje = mensajeDeError(err);
    const codigo = codigoDeError(err);
    switch (codigo) {
      case 'CHECKIN_VENCIDO':
        this.cerrar({ tipo: 'VENCIDO', mensaje });
        return;
      case 'CAMBIO_SILLA_USADO':
      case 'CHECKIN_NO_DISPONIBLE':
        this.cambioUsado = codigo === 'CAMBIO_SILLA_USADO';
        this.noPuede(mensaje);
        return;
      case 'SILLA_NO_DISPONIBLE':
        // el mapa se recarga con esa silla ocupada y el cambio no se gasta.
        await this.recargarTrasError({
          tipo: 'error',
          icono: 'event_seat',
          titulo: 'Esa silla ya no está disponible.',
          texto: `Otro pasajero acaba de tomar la silla ${nueva}. Elige otra; el mapa ya está actualizado.`,
        });
        return;
      case 'VALIDACION':
        await this.recargarTrasError({
          tipo: 'error',
          icono: 'error',
          titulo: 'No pudimos cambiar la silla.',
          texto: mensaje,
        });
        return;
      default:
        this.avisoError.set({
          tipo: 'error',
          icono: 'error',
          titulo: 'No pudimos cambiar la silla.',
          texto: mensaje,
        });
    }
  }

  private async recargarTrasError(aviso: AvisoMapa): Promise<void> {
    try {
      this.poner(await this.api.mapa(this.datos.token, this.datos.viajero.idTiquete));
      this.avisoError.set(aviso);
      this.centrarEnLaSilla();
    } catch (err) {
      this.alFallarLaCarga(err);
    }
  }

  protected volver(): void {
    this.cerrar(this.cambioUsado ? { tipo: 'USADO' } : undefined);
  }

  protected cancelar(): void {
    this.cerrar(undefined);
  }

  private cerrar(resultado: ResultadoMapaSillas | undefined): void {
    this.refDialogo?.close(resultado);
    this.refHoja?.dismiss(resultado);
  }

  /** Mientras se guarda, ni Esc ni el velo cierran: el resultado lo necesita quien abrió el mapa. */
  private bloquearCierre(valor: boolean): void {
    if (this.refDialogo) {
      this.refDialogo.disableClose = valor;
    }
    if (this.refHoja) {
      this.refHoja.disableClose = valor;
    }
  }

  protected alTeclear(evento: KeyboardEvent): void {
    if (!TECLAS_MAPA.includes(evento.key) || evento.ctrlKey || evento.altKey || evento.metaKey) {
      return;
    }
    const filas = this.mapa()?.filas;
    const origen = this.posicion(this.foco());
    if (!filas || !origen) {
      return;
    }
    evento.preventDefault();
    const destino = siguienteSilla(filas, origen, evento.key as TeclaMapa);
    const elemento = filas[destino.fila].elementos[destino.columna];
    if (elemento.tipo === 'SILLA') {
      this.foco.set(elemento.etiqueta);
      afterNextRender(
        () =>
          this.caja()
            ?.nativeElement.querySelector<HTMLElement>(`[data-silla="${elemento.etiqueta}"]`)
            ?.focus(),
        { injector: this.injector },
      );
    }
  }

  private posicion(etiqueta: string | null): PosicionSilla | null {
    const filas = this.mapa()?.filas ?? [];
    for (let fila = 0; fila < filas.length; fila++) {
      const columna = filas[fila].elementos.findIndex(
        (e) => e.tipo === 'SILLA' && e.etiqueta === etiqueta,
      );
      if (columna >= 0) {
        return { fila, columna };
      }
    }
    return null;
  }
}
