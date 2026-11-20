import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, ElementRef, inject, Injector, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatError, MatFormField, MatPrefix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatOption, MatSelect } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink, UrlTree } from '@angular/router';
import { Aviso } from '../../../compartido/aviso/aviso';
import { BilleteraApiService } from '../../../core/billetera/billetera-api.service';
import {
  anioMaximoVencimiento,
  MAX_TARJETAS_VIGENTES,
} from '../../../core/billetera/reglas-billetera';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../../core/errores/error-api';
import { ErroresServidor } from '../../../core/formularios/errores-servidor';
import { fechaAIso, hoyEnColombia, mensajeDeErrores } from '../../../core/formularios/validadores';
import {
  AvisoBilletera,
  datoTarjeta,
  DatosRegistrarTarjeta,
  pesosDeCadena,
  Tarjeta,
  TipoTarjeta,
} from '../../../core/modelos/billetera';
import { destinoVueltaPago } from '../../../core/billetera/volver-pago';
import { RUTA_BILLETERA } from '../../../core/rutas';
import { conMiles } from '../../vuelos-admin/programar-vuelo/validadores-vuelo';
import { AvisoMenor } from '../aviso-menor/aviso-menor';
import {
  agruparNumero,
  digitos,
  numeroValido,
  saldoInicialCampoValido,
  tipoElegido,
  titularValido,
  VencimientoRechazado,
  vencimientoValidoEnFormulario,
} from './validadores-tarjeta';

type Campo = 'tipo' | 'numero' | 'mes' | 'anio' | 'titular' | 'saldo';

/** Campo del formulario que corresponde a cada campo de un error 400 del backend. */
const CAMPO_DEL_SERVIDOR: Record<string, Campo | 'vencimiento'> = {
  tipo: 'tipo',
  numero: 'numero',
  titular: 'titular',
  saldoInicial: 'saldo',
  vencimiento: 'vencimiento',
  mesVencimiento: 'vencimiento',
  anioVencimiento: 'vencimiento',
};

/**
 * Registrar tarjeta simulada (HU-20, CU-23, `HU20-V1` a `V4`). Formulario con las validaciones
 * de `HU20-V3` solo para dar respuesta inmediata; el backend valida siempre. El 409 va en un aviso
 * y el 400 en su campo. Al guardar, vuelve a `/billetera?tarjeta=<id>` con el aviso de éxito. Un
 * cliente menor de edad ve `aviso-menor` en lugar del formulario (O4).
 */
@Component({
  selector: 'app-registrar-tarjeta',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatOption,
    MatPrefix,
    MatProgressBar,
    MatProgressSpinner,
    MatSelect,
    Aviso,
    AvisoMenor,
  ],
  templateUrl: './registrar-tarjeta.html',
  styleUrl: './registrar-tarjeta.scss',
})
export class RegistrarTarjeta {
  private readonly api = inject(BilleteraApiService);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly rutaBilletera = RUTA_BILLETERA;
  /** Ruta de pago a la que se vuelve (`?volver=`), o `null` si se llegó desde la billetera (C5) */
  private readonly volver = destinoVueltaPago(this.ruta.snapshot.queryParamMap.get('volver'));
  /** A dónde llevan la miga y «Cancelar»: el pago o la billetera */
  protected readonly destinoCancelar: string | UrlTree =
    this.volver === null ? RUTA_BILLETERA : this.router.parseUrl(this.volver);
  protected readonly textoMiga = this.volver === null ? 'Billetera' : 'Pago';
  protected readonly maximoTarjetas = MAX_TARJETAS_VIGENTES;

  /** Fecha de hoy en Colombia (`AAAA-MM-DD`): de ahí salen los años elegibles. */
  private readonly hoy = fechaAIso(hoyEnColombia());
  protected readonly meses = Array.from({ length: 12 }, (_, i) => i + 1);
  protected readonly anios = Array.from(
    { length: anioMaximoVencimiento(this.hoy) - Number(this.hoy.slice(0, 4)) + 1 },
    (_, i) => Number(this.hoy.slice(0, 4)) + i,
  );

  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly menor = signal(false);

  protected readonly enviando = signal(false);
  /** Error de la operación (409 y los que no tienen campo): aviso sobre el formulario */
  protected readonly errorGeneral = signal<string | null>(null);

  private readonly delEnvio = new ErroresServidor();
  private vencimientoRechazado: VencimientoRechazado | null = null;
  private readonly vencimiento = vencimientoValidoEnFormulario(
    this.hoy,
    () => this.vencimientoRechazado,
  );

  protected readonly formulario = new FormGroup({
    tipo: new FormControl<TipoTarjeta | null>(null, {
      validators: [tipoElegido, this.delEnvio.validador('tipo')],
    }),
    numero: new FormControl('', {
      nonNullable: true,
      validators: [numeroValido, this.delEnvio.validador('numero')],
    }),
    mes: new FormControl<number | null>(null, { validators: [this.vencimiento] }),
    anio: new FormControl<number | null>(null, { validators: [this.vencimiento] }),
    titular: new FormControl('', {
      nonNullable: true,
      validators: [titularValido, this.delEnvio.validador('titular')],
    }),
    saldo: new FormControl('', {
      nonNullable: true,
      validators: [saldoInicialCampoValido, this.delEnvio.validador('saldo')],
    }),
  });

  constructor() {
    const { mes, anio } = this.formulario.controls;
    // Mes y año se validan juntos: al cambiar uno, el otro revisa el vencimiento de nuevo.
    mes.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => anio.updateValueAndValidity({ emitEvent: false }));
    anio.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => mes.updateValueAndValidity({ emitEvent: false }));
    void this.cargar();
  }

  /** Pregunta a la API si el cliente es menor de edad, para no ofrecerle el formulario. */
  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      this.menor.set((await this.api.consultar()).menorDeEdad);
    } catch (err) {
      this.errorCarga.set(mensajeDeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  /** Mensaje de error de un campo (null si no tiene). */
  protected mensaje(campo: Campo): string | null {
    return mensajeDeErrores(this.formulario.controls[campo].errors);
  }

  /** Un solo mensaje de vencimiento para los dos selects. */
  protected mensajeVencimiento(): string | null {
    const { mes, anio } = this.formulario.controls;
    if (!mes.touched && !anio.touched) {
      return null;
    }
    return mensajeDeErrores(mes.errors ?? anio.errors);
  }

  protected tipoConError(): boolean {
    const { tipo } = this.formulario.controls;
    return tipo.invalid && tipo.touched;
  }

  protected dosDigitos(n: number): string {
    return String(n).padStart(2, '0');
  }

  protected formatearNumero(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    this.formulario.controls.numero.setValue(agruparNumero(entrada.value));
  }

  protected formatearSaldo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    this.formulario.controls.saldo.setValue(conMiles(digitos(entrada.value).slice(0, 9)));
  }

  protected async registrar(): Promise<void> {
    this.errorGeneral.set(null);
    this.delEnvio.limpiar('tipo', this.formulario.controls.tipo);
    this.delEnvio.limpiar('numero', this.formulario.controls.numero);
    this.delEnvio.limpiar('titular', this.formulario.controls.titular);
    this.delEnvio.limpiar('saldo', this.formulario.controls.saldo);
    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      this.enfocarError();
      return;
    }

    const v = this.formulario.getRawValue();
    if (v.tipo === null || v.mes === null || v.anio === null) {
      return;
    }
    const datos: DatosRegistrarTarjeta = {
      tipo: v.tipo,
      numero: digitos(v.numero),
      mesVencimiento: v.mes,
      anioVencimiento: v.anio,
      titular: v.titular.trim(),
    };
    const saldo = digitos(v.saldo);
    if (saldo !== '') {
      datos.saldoInicial = Number(saldo);
    }

    this.enviando.set(true);
    try {
      const tarjeta = await this.api.registrar(datos);
      await this.irALaBilletera(tarjeta);
    } catch (err) {
      this.alFallar(err);
    } finally {
      this.enviando.set(false);
    }
  }

  private async irALaBilletera(tarjeta: Tarjeta): Promise<void> {
    if (this.volver !== null) {
      // Desde el pago: vuelve al mismo pago con la tarjeta nueva elegida.
      await this.router.navigateByUrl(this.volver, { state: { tarjeta: tarjeta.id } });
      return;
    }
    const aviso: AvisoBilletera = {
      titulo: 'Tarjeta registrada.',
      texto: `${datoTarjeta(tarjeta)} ya está en tu billetera con un saldo de ${pesosDeCadena(tarjeta.saldo)}.`,
    };
    await this.router.navigate([RUTA_BILLETERA], {
      queryParams: { tarjeta: tarjeta.id },
      state: { aviso },
    });
  }

  private alFallar(err: unknown): void {
    const estado = err instanceof HttpErrorResponse ? err.status : 0;
    if (estado === 403 && codigoDeError(err) === 'MENOR_DE_EDAD') {
      this.menor.set(true);
      return;
    }
    if (estado === 400 && codigoDeError(err) !== null) {
      const { tipo, numero, mes, anio, titular, saldo } = this.formulario.controls;
      let sinCampo = erroresDeCampo(err).length === 0;
      for (const { campo, mensaje } of erroresDeCampo(err)) {
        switch (CAMPO_DEL_SERVIDOR[campo]) {
          case 'tipo':
            this.delEnvio.poner('tipo', tipo, mensaje);
            break;
          case 'numero':
            this.delEnvio.poner('numero', numero, mensaje);
            break;
          case 'titular':
            this.delEnvio.poner('titular', titular, mensaje);
            break;
          case 'saldo':
            this.delEnvio.poner('saldo', saldo, mensaje);
            break;
          case 'vencimiento':
            this.vencimientoRechazado = { mes: mes.value, anio: anio.value, mensaje };
            mes.updateValueAndValidity();
            anio.updateValueAndValidity();
            mes.markAsTouched();
            anio.markAsTouched();
            break;
          default:
            sinCampo = true;
        }
      }
      if (sinCampo) {
        this.errorGeneral.set(mensajeDeError(err));
      }
      this.enfocarError();
      return;
    }
    this.errorGeneral.set(mensajeDeError(err));
  }

  /** Foco al primer control inválido (el selector de tipo lleva el foco a su primera opción). */
  private enfocarError(): void {
    afterNextRender(
      () => {
        const raiz = this.anfitrion.nativeElement;
        const campo = raiz.querySelector<HTMLElement>(
          'mat-button-toggle-group.ng-invalid, input.ng-invalid, mat-select.ng-invalid',
        );
        if (campo?.tagName === 'MAT-BUTTON-TOGGLE-GROUP') {
          campo.querySelector<HTMLElement>('button')?.focus();
        } else {
          campo?.focus();
        }
      },
      { injector: this.injector },
    );
  }
}
