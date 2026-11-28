import { AccionFija } from '../../compartido/accion-fija/accion-fija';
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
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Aviso } from '../../compartido/aviso/aviso';
import { Avatar } from '../../compartido/avatar/avatar';
import { CampoTexto } from '../../compartido/campo-texto/campo-texto';
import { TarjetaContrasena } from '../../compartido/tarjeta-contrasena/tarjeta-contrasena';
import { codigoDeError, erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../core/formularios/foco';
import {
  direccionValida,
  errorDeImagen,
  Genero,
  generoOtroValido,
  GENEROS,
  mensajeDeErrores,
  nombrePersonaValido,
  obligatorioSinEspacios,
  TIPOS_DOCUMENTO,
} from '../../core/formularios/validadores';
import { Perfil as PerfilDatos } from '../../core/modelos/perfil';
import { SesionService } from '../../core/sesion/sesion.service';
import { PerfilApiService } from './perfil-api.service';

export const MENSAJE_PERFIL_GUARDADO = 'Tus cambios se guardaron.';

type CampoEditable = 'nombres' | 'apellidos' | 'direccionFacturacion' | 'genero' | 'generoOtro';

/** `AAAA-MM-DD` a `dd/mm/aaaa` sin pasar por `Date` (evita el corrimiento por zona horaria). */
export function fechaParaMostrar(iso: string): string {
  const [anio, mes, dia] = iso.split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : iso;
}

/** «C.C. 1.088.452.310»: abreviatura del tipo y número con puntos si son solo dígitos. */
export function documentoParaMostrar(tipo: string, dni: string): string {
  const abreviatura = TIPOS_DOCUMENTO.find((t) => t.valor === tipo)?.abreviatura ?? '';
  const numero = /^\d+$/.test(dni) ? dni.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : dni;
  return `${abreviatura} ${numero}`.trim();
}

/**
 * «Editar perfil» (HU-4.1 a 4.6). Documento, fecha de nacimiento, correo y usuario se ven pero no
 * se editan (`readonly`, no `disabled`, para conservar el contraste); el lugar de nacimiento ni se
 * muestra (CC1, CC2). La dirección de facturación es solo del cliente (CC3). Nada se envía hasta pulsar
 * «Guardar cambios», ni siquiera la foto.
 */
@Component({
  selector: 'app-perfil',
  imports: [
    AccionFija,
    ReactiveFormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatOption,
    MatProgressBar,
    MatProgressSpinner,
    MatSelect,
    MatSlideToggle,
    MatSuffix,
    Aviso,
    Avatar,
    CampoTexto,
    TarjetaContrasena,
  ],
  templateUrl: './perfil.html',
  styleUrl: './perfil.scss',
})
export class Perfil {
  private readonly api = inject(PerfilApiService);
  private readonly sesion = inject(SesionService);
  private readonly snack = inject(MatSnackBar);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly botonCambiar = viewChild('cambiar', { read: ElementRef<HTMLElement> });

  private readonly servidor = new ErroresServidor();
  protected readonly formulario = new FormGroup({
    nombres: this.texto('nombres', [nombrePersonaValido]),
    apellidos: this.texto('apellidos', [nombrePersonaValido]),
    genero: new FormControl<Genero | ''>('', {
      nonNullable: true,
      validators: [Validators.required, this.servidor.validador('genero')],
    }),
    direccionFacturacion: this.texto('direccionFacturacion', [direccionValida]),
    // Solo es obligatorio cuando el género es «Otro».
    generoOtro: new FormControl('', {
      nonNullable: true,
      validators: [
        (control) =>
          control.parent?.get('genero')?.value !== 'OTRO'
            ? null
            : (obligatorioSinEspacios(control) ?? generoOtroValido(control)),
        this.servidor.validador('generoOtro'),
      ],
    }),
  });

  /** Suscripción a noticias (HU-5). Fuera del grupo: no es un campo con error del servidor. */
  protected readonly suscrito = new FormControl(false, { nonNullable: true });
  /** Solo los clientes se suscriben: en un administrador el perfil trae `null`. */
  protected readonly puedeSuscribirse = computed(() => this.perfil()?.suscritoNoticias != null);

  /** La dirección de facturación es solo del cliente (CC3). */
  protected readonly esCliente = computed(() => this.sesion.rol() === 'CLIENTE');

  protected readonly generos = GENEROS;

  protected readonly cargando = signal(true);
  protected readonly errorCarga = signal<string | null>(null);
  protected readonly perfil = signal<PerfilDatos | null>(null);
  protected readonly enviando = signal(false);
  /** Error que no es de un campo (503 del almacenamiento, sin conexión…). */
  protected readonly errorGeneral = signal<string | null>(null);

  // Foto: lo elegido queda pendiente hasta guardar.
  protected readonly archivoNuevo = signal<File | null>(null);
  protected readonly vistaPrevia = signal<string | null>(null);
  protected readonly quitarImagen = signal(false);
  protected readonly errorImagen = signal<string | null>(null);

  protected readonly imagenMostrada = computed(
    () =>
      this.vistaPrevia() ?? (this.quitarImagen() ? null : (this.perfil()?.imagenPerfil ?? null)),
  );
  protected readonly iniciales = computed(() => {
    const p = this.perfil();
    return p ? `${p.nombres.trim()[0] ?? ''}${p.apellidos.trim()[0] ?? ''}`.toUpperCase() : '';
  });
  protected readonly documento = computed(() => {
    const p = this.perfil();
    return p ? documentoParaMostrar(p.tipoDocumento, p.dni) : '';
  });
  protected readonly fechaNacimiento = computed(() => {
    const p = this.perfil();
    return p ? fechaParaMostrar(p.fechaNacimiento) : '';
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.liberarVista());
    void this.cargar();
  }

  private texto(campo: CampoEditable, validadores: ValidatorFn[]) {
    return new FormControl('', {
      nonNullable: true,
      validators: [obligatorioSinEspacios, ...validadores, this.servidor.validador(campo)],
    });
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    this.errorCarga.set(null);
    try {
      this.aplicar(await this.api.obtener());
    } catch (err) {
      this.errorCarga.set(mensajeDeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  /** Toma un perfil (cargado o recién guardado) como el estado del formulario. */
  private aplicar(perfil: PerfilDatos): void {
    this.perfil.set(perfil);
    this.formulario.reset({
      nombres: perfil.nombres,
      apellidos: perfil.apellidos,
      genero: perfil.genero,
      direccionFacturacion: perfil.direccionFacturacion ?? '',
      generoOtro: perfil.generoOtro ?? '',
    });
    // En el administrador el control no se valida ni se envía.
    const direccion = this.formulario.controls.direccionFacturacion;
    if (this.esCliente()) {
      direccion.enable();
    } else {
      direccion.disable();
    }
    this.suscrito.reset(perfil.suscritoNoticias ?? false);
    this.liberarVista();
    this.archivoNuevo.set(null);
    this.quitarImagen.set(false);
    this.errorImagen.set(null);
  }

  protected mensaje(campo: 'genero'): string | null {
    return mensajeDeErrores(this.formulario.controls[campo].errors);
  }

  protected esOtro(): boolean {
    return this.formulario.controls.genero.value === 'OTRO';
  }

  protected cambioGenero(): void {
    this.formulario.controls.generoOtro.updateValueAndValidity();
  }

  protected elegirArchivo(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0] ?? null;
    // Se vacía para poder elegir de nuevo el mismo archivo.
    entrada.value = '';
    if (archivo === null) {
      return;
    }
    const error = errorDeImagen(archivo);
    if (error !== null) {
      // La foto elegida antes (o la actual) no se toca: solo se avisa.
      this.errorImagen.set(error);
      return;
    }
    this.liberarVista();
    this.errorImagen.set(null);
    this.quitarImagen.set(false);
    this.archivoNuevo.set(archivo);
    this.vistaPrevia.set(URL.createObjectURL(archivo));
  }

  /** Deja la foto pendiente de quitar; se aplica al guardar. */
  protected quitarFoto(): void {
    this.liberarVista();
    this.errorImagen.set(null);
    this.archivoNuevo.set(null);
    this.quitarImagen.set(true);
    // «Quitar imagen» desaparece: el foco pasa a «Cambiar imagen» para no caer en <body>.
    this.botonCambiar()?.nativeElement.focus();
  }

  protected async guardar(): Promise<void> {
    const controles = this.formulario.controls;
    (Object.keys(controles) as CampoEditable[]).forEach((c) =>
      this.servidor.limpiar(c, controles[c]),
    );
    this.errorGeneral.set(null);

    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      this.enfocarInvalido();
      return;
    }

    this.enviando.set(true);
    try {
      const guardado = await this.api.guardar(this.construirCuerpo());
      this.aplicar(guardado);
      this.sesion.actualizarUsuario({
        nombres: guardado.nombres,
        apellidos: guardado.apellidos,
        correo: guardado.correo,
        imagenPerfil: guardado.imagenPerfil,
      });
      this.snack.open(MENSAJE_PERFIL_GUARDADO, 'Entendido', { duration: 6000 });
    } catch (err) {
      this.mostrarError(err);
    } finally {
      this.enviando.set(false);
    }
  }

  private construirCuerpo(): FormData {
    const v = this.formulario.getRawValue();
    const cuerpo = new FormData();
    cuerpo.append('nombres', v.nombres.trim());
    cuerpo.append('apellidos', v.apellidos.trim());
    if (this.esCliente()) {
      cuerpo.append('direccionFacturacion', v.direccionFacturacion.trim());
    }
    cuerpo.append('genero', v.genero);
    if (v.genero === 'OTRO') {
      cuerpo.append('generoOtro', v.generoOtro.trim());
    }
    if (this.puedeSuscribirse()) {
      cuerpo.append('suscritoNoticias', String(this.suscrito.value));
    }
    const archivo = this.archivoNuevo();
    if (archivo !== null) {
      cuerpo.append('imagen', archivo);
    } else if (this.quitarImagen()) {
      cuerpo.append('quitarImagen', 'true');
    }
    return cuerpo;
  }

  private mostrarError(err: unknown): void {
    const controles = this.formulario.controls;
    let enCampo = false;
    for (const e of erroresDeCampo(err)) {
      if (e.campo in controles) {
        const campo = e.campo as CampoEditable;
        this.servidor.poner(campo, controles[campo], e.mensaje);
        enCampo = true;
      } else if (e.campo === 'imagen') {
        this.errorImagen.set(e.mensaje);
        enCampo = true;
      }
    }
    if (enCampo) {
      this.enfocarInvalido();
      return;
    }
    const codigo = codigoDeError(err);
    if (codigo === 'ARCHIVO_INVALIDO' || codigo === 'CARGA_DEMASIADO_GRANDE') {
      this.errorImagen.set(mensajeDeError(err));
      return;
    }
    // 503 y demás: aviso encima del botón; el formulario y la foto elegida se conservan.
    this.errorGeneral.set(mensajeDeError(err));
  }

  private enfocarInvalido(): void {
    afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
      injector: this.injector,
    });
  }

  private liberarVista(): void {
    const url = this.vistaPrevia();
    if (url !== null) {
      URL.revokeObjectURL(url);
      this.vistaPrevia.set(null);
    }
  }
}
