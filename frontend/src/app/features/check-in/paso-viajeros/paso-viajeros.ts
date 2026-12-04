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
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { CampoTexto } from '../../../compartido/campo-texto/campo-texto';
import { CheckInApiService } from '../../../core/check-in/check-in-api.service';
import { BloqueCheckin, ViajeroCheckin } from '../../../core/check-in/check-in.modelos';
import { nombrePasabordo } from '../../../core/check-in/descargar-archivo';
import { EstadoCheckin } from '../../../core/check-in/estado-check-in.service';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { enfocarPrimerInvalido } from '../../../core/formularios/foco';
import { EstadoCheckinViajero } from '../estado-checkin-viajero/estado-checkin-viajero';
import {
  correoCheckinValido,
  documentoCheckinValido,
  normalizarDocumentoCheckin,
} from '../validadores-check-in';

/** Un viajero de la lista: el que se puede marcar lleva su grupo de campos; el hecho, su descarga. */
export interface FilaViajero {
  viajero: ViajeroCheckin;
  /** Solo si el viajero es elegible */
  grupo: FormGroup<{
    marcado: FormControl<boolean>;
    documento: FormControl<string>;
    correo: FormControl<string>;
  }> | null;
  /** El viajero es el cliente de la sesión (chip «Tú») */
  esTu: boolean;
  /** Solo si el viajero ya hizo el check-in */
  descarga: (() => Promise<Blob>) | null;
  nombreArchivo: string;
}

/**
 * Paso 1 del check-in: una tarjeta por viajero. El
 * elegible tiene su recuadro (sin marcar) y, al marcarlo, su bloque con número de documento y correo;
 * el que ya hizo el check-in muestra «Check-in hecho», su silla y «Descargar pasabordo» (también
 * en el rápido); el que no puede, su motivo. «Iniciar check-in» verifica todo a la vez y asigna las
 * sillas. El backend valida siempre: aquí solo se ayuda a corregir antes de enviar.
 */
@Component({
  selector: 'app-paso-viajeros',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatCheckbox,
    MatIcon,
    MatProgressSpinner,
    CampoTexto,
    EstadoCheckinViajero,
  ],
  templateUrl: './paso-viajeros.html',
  styleUrl: './paso-viajeros.scss',
})
export class PasoViajeros {
  private readonly api = inject(CheckInApiService);
  protected readonly estado = inject(EstadoCheckin);
  private readonly injector = inject(Injector);
  private readonly lista = viewChild<ElementRef<HTMLElement>>('lista');

  protected readonly filas: FilaViajero[];
  protected readonly hayElegibles: boolean;
  /** Ids de los viajeros marcados; es una señal para que la vista (sin zonas) se actualice */
  protected readonly marcados = signal<string[]>([]);
  protected readonly enviando = signal(false);
  /** Mensaje del servidor por viajero (`bloques.<i>` de `DATOS_NO_COINCIDEN` o `CHECKIN_NO_DISPONIBLE`) */
  protected readonly erroresBloque = signal<Record<string, string>>({});
  protected readonly hayMarcados = computed(() => this.marcados().length > 0);

  constructor() {
    const resumen = this.estado.resumen();
    const codigo = resumen?.reserva.codigo ?? '';
    const autocompletar = resumen?.autocompletar ?? null;
    const borrador = this.estado.borrador();
    this.filas = this.estado.viajeros().map((viajero) => {
      const esTu = autocompletar !== null && autocompletar.idTiquete === viajero.idTiquete;
      const elegible = viajero.estado === 'ELEGIBLE';
      const propio = borrador[viajero.idTiquete] ?? (esTu ? autocompletar : null);
      const grupo = elegible ? this.crearGrupo(propio) : null;
      return {
        viajero,
        grupo,
        esTu,
        descarga:
          viajero.estado === 'HECHO'
            ? () => this.api.descargarPasabordo(this.estado.token() ?? '', viajero.idTiquete)
            : null,
        nombreArchivo: nombrePasabordo(codigo, viajero.silla),
      };
    });
    this.hayElegibles = this.filas.some((f) => f.grupo !== null);
    this.actualizarMarcados();
  }

  private actualizarMarcados(): void {
    this.marcados.set(
      this.filas.filter((f) => f.grupo?.controls.marcado.value).map((f) => f.viajero.idTiquete),
    );
  }

  /** Marca o desmarca: los campos de un viajero sin marcar no se validan ni se envían. */
  private crearGrupo(
    propio: { documento: string; correo: string } | null,
  ): NonNullable<FilaViajero['grupo']> {
    const grupo = new FormGroup({
      marcado: new FormControl(propio !== null, { nonNullable: true }),
      documento: new FormControl(propio?.documento ?? '', {
        nonNullable: true,
        validators: [documentoCheckinValido],
      }),
      correo: new FormControl(propio?.correo ?? '', {
        nonNullable: true,
        validators: [correoCheckinValido],
      }),
    });
    const aplicar = (marcado: boolean) => {
      if (marcado) {
        grupo.controls.documento.enable({ emitEvent: false });
        grupo.controls.correo.enable({ emitEvent: false });
      } else {
        grupo.controls.documento.disable({ emitEvent: false });
        grupo.controls.correo.disable({ emitEvent: false });
      }
    };
    aplicar(grupo.controls.marcado.value);
    grupo.controls.marcado.valueChanges.subscribe((marcado) => {
      aplicar(marcado);
      this.actualizarMarcados();
    });
    return grupo;
  }

  protected async iniciar(evento: Event): Promise<void> {
    evento.preventDefault();
    const marcadas = this.filas.filter((f) => f.grupo?.controls.marcado.value);
    if (this.enviando() || marcadas.length === 0) {
      return;
    }
    this.erroresBloque.set({});
    this.estado.avisoPaso.set(null);
    marcadas.forEach((f) => f.grupo?.markAllAsTouched());
    if (marcadas.some((f) => f.grupo?.invalid)) {
      const el = this.lista()?.nativeElement;
      if (el) {
        enfocarPrimerInvalido(el);
      }
      return;
    }
    const bloques: BloqueCheckin[] = marcadas.map((f) => ({
      idTiquete: f.viajero.idTiquete,
      documento: normalizarDocumentoCheckin(f.grupo!.controls.documento.value),
      correo: f.grupo!.controls.correo.value.trim(),
    }));
    this.enviando.set(true);
    try {
      const avance = await this.api.iniciar(this.estado.token() ?? '', bloques);
      this.estado.borrador.set(
        Object.fromEntries(
          bloques.map((b) => [b.idTiquete, { documento: b.documento, correo: b.correo }]),
        ),
      );
      this.estado.alIniciar(
        avance,
        marcadas.map((f) => f.viajero.idTiquete),
      );
    } catch (err) {
      this.alFallar(err, marcadas);
    } finally {
      this.enviando.set(false);
    }
  }

  /** Cada error del servidor con su aviso arriba y, si trae `bloques.<i>`, su mensaje en el viajero. */
  private alFallar(err: unknown, marcadas: FilaViajero[]): void {
    const codigo = codigoDeError(err);
    const mensaje = mensajeDeError(err);
    if (codigo === 'CHECKIN_VENCIDO') {
      this.estado.vencer(mensaje);
      return;
    }
    const porBloque: Record<string, string> = {};
    let primero: string | null = null;
    for (const e of erroresDeCampo(err)) {
      const indice = /^bloques\.(\d+)$/.exec(e.campo)?.[1];
      const fila = indice === undefined ? undefined : marcadas[Number(indice)];
      if (fila) {
        porBloque[fila.viajero.idTiquete] = e.mensaje;
        primero ??= fila.viajero.idTiquete;
      }
    }
    this.erroresBloque.set(porBloque);
    this.estado.avisoPaso.set({ tipo: 'error', icono: 'error', texto: mensaje });
    if (primero !== null) {
      const id = primero;
      afterNextRender(() => document.getElementById(`documento-${id}`)?.focus(), {
        injector: this.injector,
      });
    }
  }

  protected estaMarcado(f: FilaViajero): boolean {
    return this.marcados().includes(f.viajero.idTiquete);
  }

  protected idDocumento(f: FilaViajero): string {
    return `documento-${f.viajero.idTiquete}`;
  }

  protected idCorreo(f: FilaViajero): string {
    return `correo-${f.viajero.idTiquete}`;
  }

  protected idErrorBloque(f: FilaViajero): string {
    return `error-bloque-${f.viajero.idTiquete}`;
  }
}
