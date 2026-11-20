import { Component, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { AccesoLayout } from '../../compartido/acceso-layout/acceso-layout';
import { SelectorAcceso } from '../../compartido/selector-acceso/selector-acceso';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { SesionService } from '../../core/sesion/sesion.service';
import {
  CAMPO_A_PASO,
  construirFormData,
  controlDeCampo,
  crearFormulariosRegistro,
} from './formularios-registro';
import { PasoConfirmar } from './paso-confirmar/paso-confirmar';
import { PasoCuenta } from './paso-cuenta/paso-cuenta';
import { PasoDatos } from './paso-datos/paso-datos';
import { PasoIdentificacion } from './paso-identificacion/paso-identificacion';

const TOTAL_PASOS = 4;

/**
 * Asistente de registro de cliente en 4 pasos (HU-1). Un `FormGroup` por paso: «Continuar» valida
 * el paso y «Atrás» conserva lo escrito. Datos e imagen se envían en una sola petición.
 */
@Component({
  selector: 'app-registro',
  imports: [AccesoLayout, SelectorAcceso, PasoIdentificacion, PasoDatos, PasoCuenta, PasoConfirmar],
  templateUrl: './registro.html',
  styleUrl: './registro.scss',
})
export class Registro {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly confirmar = viewChild(PasoConfirmar);

  protected readonly formularios = crearFormulariosRegistro();
  protected readonly totalPasos = TOTAL_PASOS;
  protected readonly tramos = Array.from({ length: TOTAL_PASOS }, (_, i) => i);

  /** Paso actual, de 0 a 3. */
  protected readonly paso = signal(0);
  /** Hasta que se cambia de paso, el foco no se mueve (no se roba al cargar la página). */
  protected readonly enfocarTitulo = signal(false);
  protected readonly enviando = signal(false);
  protected readonly errorGeneral = signal<string | null>(null);

  protected irAPaso(paso: number): void {
    this.paso.set(Math.min(Math.max(paso, 0), TOTAL_PASOS - 1));
    this.enfocarTitulo.set(true);
  }

  protected async crearCuenta(tokenCaptcha: string): Promise<void> {
    this.enviando.set(true);
    this.errorGeneral.set(null);
    try {
      await this.sesion.registrar(construirFormData(this.formularios), tokenCaptcha);
    } catch (err) {
      this.mostrarError(err);
      return;
    } finally {
      this.enviando.set(false);
      // Un token de CAPTCHA sirve una sola vez, sea cual sea la respuesta.
      this.confirmar()?.reiniciarCaptcha();
    }
    await this.router.navigateByUrl(this.sesion.rutaTrasEntrar());
  }

  /** Reparte el error del servidor: por campo (y se va a su paso), o un aviso general. */
  private mostrarError(err: unknown): void {
    let primerPaso: number | null = null;
    for (const { campo, mensaje } of erroresDeCampo(err)) {
      const control = controlDeCampo(this.formularios, campo);
      if (control === undefined) {
        continue;
      }
      this.formularios.servidor.poner(campo, control, mensaje);
      primerPaso ??= CAMPO_A_PASO[campo];
    }
    if (primerPaso !== null) {
      if (primerPaso !== this.paso()) {
        this.irAPaso(primerPaso);
      }
      return;
    }

    const codigo = codigoDeError(err);
    if (codigo === 'ARCHIVO_INVALIDO' || codigo === 'CARGA_DEMASIADO_GRANDE') {
      const imagen = this.formularios.confirmar.controls.imagen;
      this.formularios.servidor.poner('imagen', imagen, mensajeDeError(err));
      return;
    }
    this.errorGeneral.set(mensajeDeError(err));
  }
}
