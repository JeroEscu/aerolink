import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, ElementRef, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, ValidatorFn } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatError, MatFormField, MatPrefix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router, RouterLink, UrlTree } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { BilleteraApiService } from '../../../core/billetera/billetera-api.service';
import {
  disponibleParaRecargar,
  montoRecargaValido,
  RECARGA_MAXIMA,
  RECARGA_MINIMA,
  SALDO_MAXIMO,
} from '../../../core/billetera/reglas-billetera';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { ErroresServidor } from '../../../core/formularios/errores-servidor';
import { mensajeDeErrores } from '../../../core/formularios/validadores';
import {
  AvisoBilletera,
  Billetera,
  datoTarjeta,
  pesosDeCadena,
  Tarjeta,
  textoVencimiento,
} from '../../../core/modelos/billetera';
import { formatoPesos } from '../../../core/modelos/vuelo';
import { destinoVueltaPago } from '../../../core/billetera/volver-pago';
import { RUTA_BILLETERA } from '../../../core/rutas';
import { conMiles } from '../../vuelos-admin/programar-vuelo/validadores-vuelo';
import { AvisoMenor } from '../aviso-menor/aviso-menor';
import {
  DatosDialogoConfirmarRecarga,
  DialogoConfirmarRecarga,
} from '../dialogo-confirmar-recarga/dialogo-confirmar-recarga';

export const MENSAJE_MONTO = `El monto debe estar entre ${formatoPesos(RECARGA_MINIMA)} y ${formatoPesos(RECARGA_MAXIMA)}.`;

const soloDigitos = (valor: string): string => valor.replace(/\D/g, '');

/** Monto de la recarga: obligatorio y entre 10.000 y 50.000.000 (el tope de saldo se avisa aparte). */
export const montoValido: ValidatorFn = (control) => {
  const digitos = soloDigitos(typeof control.value === 'string' ? control.value : '');
  if (digitos === '') {
    return { required: true };
  }
  return montoRecargaValido(Number(digitos)) ? null : { monto: { mensaje: MENSAJE_MONTO } };
};

/**
 * Recargar tarjeta (HU-21, CU-24, `HU21-V1` a `V3`). Busca la tarjeta en `GET /api/billetera`.
 * El resumen se calcula en vivo. Un monto fuera de rango da un error en el campo y uno que pasa
 * del tope de saldo, un aviso con lo que todavía se puede sumar; en los dos casos «Recargar»
 * queda deshabilitado. «Recargar» abre el diálogo de confirmación; si se cancela no se envía nada.
 * El backend valida siempre.
 */
@Component({
  selector: 'app-recargar-tarjeta',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatPrefix,
    MatProgressBar,
    MatProgressSpinner,
    Aviso,
    AvisoMenor,
  ],
  templateUrl: './recargar-tarjeta.html',
  styleUrl: './recargar-tarjeta.scss',
})
export class RecargarTarjeta {
  private readonly api = inject(BilleteraApiService);
  private readonly router = inject(Router);
  private readonly dialogo = inject(MatDialog);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly rutaActiva = inject(ActivatedRoute);
  private readonly idTarjeta = this.rutaActiva.snapshot.paramMap.get('id') ?? '';
  /** Ruta de pago a la que se vuelve (`?volver=`), o `null` si se llegó desde la billetera (C5) */
  protected readonly volver = destinoVueltaPago(
    this.rutaActiva.snapshot.queryParamMap.get('volver'),
  );
  protected readonly destinoCancelar: string | UrlTree =
    this.volver === null ? RUTA_BILLETERA : this.router.parseUrl(this.volver);
  protected readonly textoMiga = this.volver === null ? 'Billetera' : 'Pago';

  protected readonly rutaBilletera = RUTA_BILLETERA;
  protected readonly ayudaRango = `Entre ${formatoPesos(RECARGA_MINIMA)} y ${formatoPesos(RECARGA_MAXIMA)} por recarga.`;
  protected readonly saldoMaximo = formatoPesos(SALDO_MAXIMO);

  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly datos = signal<Billetera | null>(null);
  /** El backend dijo 404 (la tarjeta no existe o es de otro cliente) o 403 de menor */
  private readonly noEncontradaPorApi = signal(false);
  private readonly menorPorApi = signal(false);

  protected readonly enviando = signal(false);
  /** 409 y errores sin campo: aviso con el mensaje del servidor (dice que no se cobró nada) */
  protected readonly errorGeneral = signal<string | null>(null);

  private readonly delEnvio = new ErroresServidor();
  protected readonly formulario = new FormGroup({
    monto: new FormControl('', {
      nonNullable: true,
      validators: [montoValido, this.delEnvio.validador('monto')],
    }),
  });
  private readonly texto = signal('');

  protected readonly menor = computed(
    () => this.menorPorApi() || this.datos()?.menorDeEdad === true,
  );
  protected readonly tarjeta = computed<Tarjeta | null>(
    () => this.datos()?.tarjetas.find((t) => t.id === this.idTarjeta) ?? null,
  );

  /** Qué muestra la pantalla según lo que encontró. */
  protected readonly vista = computed<
    'cargando' | 'error' | 'menor' | 'inexistente' | 'vencida' | 'formulario'
  >(() => {
    if (this.errorCarga() !== null) {
      return 'error';
    }
    if (this.datos() === null) {
      return 'cargando';
    }
    if (this.menor()) {
      return 'menor';
    }
    const tarjeta = this.tarjeta();
    if (tarjeta === null || this.noEncontradaPorApi()) {
      return 'inexistente';
    }
    return tarjeta.vencida ? 'vencida' : 'formulario';
  });

  protected readonly datoTarjeta = computed(() => {
    const t = this.tarjeta();
    return t === null ? '' : datoTarjeta(t);
  });
  protected readonly detalleTarjeta = computed(() => {
    const t = this.tarjeta();
    return t === null ? '' : `${t.titular} · Vence ${textoVencimiento(t.vencimiento)}`;
  });
  protected readonly saldoActual = computed(() => {
    const t = this.tarjeta();
    return t === null ? '' : pesosDeCadena(t.saldo);
  });

  /** Monto escrito, si está dentro del rango (si no, null). */
  private readonly montoEnRango = computed<number | null>(() => {
    const digitos = soloDigitos(this.texto());
    const n = Number(digitos);
    return digitos !== '' && montoRecargaValido(n) ? n : null;
  });
  protected readonly disponible = computed(() => {
    const t = this.tarjeta();
    return t === null ? 0 : Number(disponibleParaRecargar(t.saldo));
  });
  protected readonly textoDisponible = computed(() => formatoPesos(this.disponible()));
  /** El monto es válido pero deja la tarjeta por encima del saldo máximo. */
  protected readonly superaTope = computed(() => {
    const monto = this.montoEnRango();
    return monto !== null && monto > this.disponible();
  });
  /** Monto que se puede recargar ahora (en rango y sin pasar del tope), o null. */
  protected readonly montoAplicable = computed(() =>
    this.superaTope() ? null : this.montoEnRango(),
  );
  protected readonly resumen = computed(() => {
    const t = this.tarjeta();
    const monto = this.montoAplicable();
    return {
      recarga: monto === null ? '—' : `+ ${formatoPesos(monto)}`,
      saldoNuevo: t === null || monto === null ? '—' : formatoPesos(Number(t.saldo) + monto),
    };
  });
  protected readonly escrito = computed(() => soloDigitos(this.texto()) !== '');

  constructor() {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      this.datos.set(await this.api.consultar());
    } catch (err) {
      this.errorCarga.set(mensajeDeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  protected mensajeMonto(): string | null {
    return mensajeDeErrores(this.formulario.controls.monto.errors);
  }

  protected formatearMonto(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const valor = conMiles(soloDigitos(entrada.value).slice(0, 9));
    this.formulario.controls.monto.setValue(valor);
    this.texto.set(valor);
    this.errorGeneral.set(null);
  }

  /** «Recargar»: valida y abre el diálogo de confirmación; sin confirmar no se envía nada. */
  protected recargar(): void {
    const tarjeta = this.tarjeta();
    this.formulario.markAllAsTouched();
    const monto = this.montoAplicable();
    if (tarjeta === null || this.formulario.invalid || monto === null) {
      this.anfitrion.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus();
      return;
    }
    this.dialogo
      .open<DialogoConfirmarRecarga, DatosDialogoConfirmarRecarga, boolean>(
        DialogoConfirmarRecarga,
        { data: { tarjeta, monto }, width: '560px', maxWidth: '95vw' },
      )
      .afterClosed()
      .subscribe((confirmado) => {
        if (confirmado === true) {
          void this.enviar(tarjeta, monto);
        } else {
          // Sin confirmar no se envía nada y el foco vuelve al campo.
          this.anfitrion.nativeElement.querySelector<HTMLElement>('#monto')?.focus();
        }
      });
  }

  private async enviar(tarjeta: Tarjeta, monto: number): Promise<void> {
    this.errorGeneral.set(null);
    this.enviando.set(true);
    try {
      const { tarjeta: actualizada } = await this.api.recargar(tarjeta.id, monto);
      const aviso: AvisoBilletera = {
        titulo: 'Recarga hecha.',
        texto: `Sumaste ${formatoPesos(monto)} a ${datoTarjeta(actualizada)}. Saldo nuevo: ${pesosDeCadena(actualizada.saldo)}.`,
      };
      if (this.volver !== null) {
        // Desde el pago: vuelve al mismo pago con la tarjeta recargada elegida.
        await this.router.navigateByUrl(this.volver, { state: { tarjeta: tarjeta.id } });
        return;
      }
      await this.router.navigate([RUTA_BILLETERA], {
        queryParams: { tarjeta: tarjeta.id },
        state: { aviso },
      });
    } catch (err) {
      this.alFallar(err);
    } finally {
      this.enviando.set(false);
    }
  }

  private alFallar(err: unknown): void {
    const estado = err instanceof HttpErrorResponse ? err.status : 0;
    if (estado === 403 && codigoDeError(err) === 'MENOR_DE_EDAD') {
      this.menorPorApi.set(true);
      return;
    }
    if (estado === 404) {
      this.noEncontradaPorApi.set(true);
      return;
    }
    if (estado === 400 && codigoDeError(err) !== null) {
      const errores = erroresDeCampo(err).filter((e) => e.campo === 'monto');
      if (errores.length > 0) {
        this.delEnvio.poner('monto', this.formulario.controls.monto, errores[0].mensaje);
        return;
      }
    }
    this.errorGeneral.set(mensajeDeError(err));
  }
}
