import { BreakpointObserver } from '@angular/cdk/layout';
import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormGroupDirective, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField } from '@angular/material/form-field';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatPaginator, MatPaginatorIntl, PageEvent } from '@angular/material/paginator';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable,
} from '@angular/material/table';
import { map } from 'rxjs';
import { Aviso } from '../../compartido/aviso/aviso';
import { CampoTexto } from '../../compartido/campo-texto/campo-texto';
import {
  DatosDialogoConfirmacion,
  DialogoConfirmacion,
} from '../../compartido/dialogo-confirmacion/dialogo-confirmacion';
import { InsigniaEstado } from '../../compartido/insignia-estado/insignia-estado';
import { erroresDeCampo, mensajeDeError } from '../../core/errores/error-api';
import { ErroresServidor } from '../../core/formularios/errores-servidor';
import { enfocarPrimerInvalido } from '../../core/formularios/foco';
import { correoValido, obligatorioSinEspacios } from '../../core/formularios/validadores';
import {
  Administrador,
  EstadoAdministrador,
  PaginaAdministradores,
} from '../../core/modelos/administrador';
import { AdministradoresApiService } from './administradores-api.service';
import { PaginadorEs } from './paginador-es';

export type Filtro = 'TODOS' | EstadoAdministrador;
export type Accion = 'desactivar' | 'reactivar' | 'reenviar' | 'eliminar';

export const FILTROS: { valor: Filtro; nombre: string }[] = [
  { valor: 'TODOS', nombre: 'Todos' },
  { valor: 'ACTIVO', nombre: 'Activo' },
  { valor: 'BLOQUEADO', nombre: 'Bloqueado' },
  { valor: 'DESACTIVADO', nombre: 'Desactivado' },
  { valor: 'PENDIENTE_REGISTRO', nombre: 'Pendiente' },
];

/** Botones de cada fila según el estado de la cuenta. */
export function accionesDe(estado: EstadoAdministrador): Accion[] {
  switch (estado) {
    case 'ACTIVO':
    case 'BLOQUEADO':
      return ['desactivar', 'eliminar'];
    case 'DESACTIVADO':
      return ['reactivar', 'eliminar'];
    case 'PENDIENTE_REGISTRO':
      return ['reenviar', 'eliminar'];
  }
}

const ETIQUETAS: Record<Accion, string> = {
  desactivar: 'Desactivar',
  reactivar: 'Reactivar',
  reenviar: 'Reenviar clave',
  eliminar: 'Eliminar',
};

export const MENSAJE_VACIO = 'Aún no hay administradores.';
export const MENSAJE_VACIO_FILTRO = 'No hay administradores con este estado.';

/** Página de root para administrar administradores: alta (HU-6) y lista con acciones (HU-8). */
@Component({
  selector: 'app-administradores',
  imports: [
    ReactiveFormsModule,
    DatePipe,
    MatButton,
    MatCell,
    MatCellDef,
    MatChipListbox,
    MatChipOption,
    MatColumnDef,
    MatFormField,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatOption,
    MatPaginator,
    MatProgressBar,
    MatProgressSpinner,
    MatRow,
    MatRowDef,
    MatSelect,
    MatTable,
    Aviso,
    CampoTexto,
    InsigniaEstado,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PaginadorEs }],
  templateUrl: './administradores.html',
  styleUrl: './administradores.scss',
})
export class Administradores {
  private readonly api = inject(AdministradoresApiService);
  private readonly snack = inject(MatSnackBar);
  private readonly dialogo = inject(MatDialog);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly listado = viewChild<ElementRef<HTMLElement>>('listado');
  private readonly chips = viewChild(MatChipListbox);

  private readonly servidor = new ErroresServidor();
  protected readonly formulario = new FormGroup({
    correo: new FormControl('', {
      nonNullable: true,
      validators: [obligatorioSinEspacios, correoValido, this.servidor.validador('correo')],
    }),
  });

  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly filtros = FILTROS;
  protected readonly columnas = ['correo', 'usuario', 'nombre', 'estado', 'creado', 'acciones'];
  protected readonly filtro = signal<Filtro>('TODOS');
  protected readonly pagina = signal(1);
  protected readonly datos = signal<PaginaAdministradores | null>(null);
  protected readonly cargando = signal(false);
  protected readonly errorCarga = signal<string | null>(null);
  /** Mientras una acción está en curso, los botones de acción se deshabilitan. */
  protected readonly accionEnCurso = signal(false);

  /** Menos de 600 px: tarjetas en vez de tabla, y lista desplegable en vez de chips. */
  protected readonly movil = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 599.98px)')
      .pipe(map((estado) => estado.matches)),
    { initialValue: false },
  );

  private solicitud = 0;

  constructor() {
    void this.cargar();
  }

  protected async crear(directiva: FormGroupDirective): Promise<void> {
    const { correo } = this.formulario.controls;
    this.servidor.limpiar('correo', correo);
    this.error.set(null);

    this.formulario.markAllAsTouched();
    if (this.formulario.invalid) {
      this.enfocarError();
      return;
    }

    this.enviando.set(true);
    try {
      const creado = await this.api.crear(correo.value.trim());
      this.snack.open(`Enviamos las credenciales a ${creado.correo}.`, 'Entendido', {
        duration: 8000,
      });
      // resetForm también borra el estado «enviado», que mantiene visible el error del campo.
      directiva.resetForm({ correo: '' });
      this.pagina.set(1);
      void this.cargar();
    } catch (err) {
      const delCorreo = erroresDeCampo(err).find((e) => e.campo === 'correo');
      if (delCorreo === undefined) {
        this.error.set(mensajeDeError(err));
      } else {
        this.servidor.poner('correo', correo, delCorreo.mensaje);
        this.enfocarError();
      }
    } finally {
      this.enviando.set(false);
    }
  }

  protected cambiarFiltro(valor: Filtro | undefined): void {
    if (valor === undefined) {
      // Pulsar el chip ya elegido lo deselecciona: se vuelve a marcar.
      const chips = this.chips();
      if (chips) {
        chips.value = this.filtro();
      }
      return;
    }
    if (valor === this.filtro()) {
      return;
    }
    this.filtro.set(valor);
    this.pagina.set(1);
    void this.cargar();
  }

  protected cambiarPagina(evento: PageEvent): void {
    this.pagina.set(evento.pageIndex + 1);
    void this.cargar();
  }

  /** La acción que cambia según el estado; «Eliminar» va siempre aparte, a la derecha. */
  protected accionVariable(estado: EstadoAdministrador): Accion {
    return accionesDe(estado)[0];
  }

  protected etiqueta(accion: Accion): string {
    return ETIQUETAS[accion];
  }

  protected mensajeVacio(): string {
    return this.filtro() === 'TODOS' ? MENSAJE_VACIO : MENSAJE_VACIO_FILTRO;
  }

  /** Carga la página actual. Si quedó fuera de rango tras una acción, vuelve a la última. */
  protected async cargar(): Promise<void> {
    const solicitud = ++this.solicitud;
    this.cargando.set(true);
    this.errorCarga.set(null);
    let volverAPaginaAnterior = false;
    try {
      const filtro = this.filtro();
      const pagina = await this.api.listar(filtro === 'TODOS' ? null : filtro, this.pagina());
      if (solicitud !== this.solicitud) {
        return;
      }
      if (pagina.elementos.length === 0 && pagina.total > 0 && this.pagina() > 1) {
        this.pagina.set(Math.max(1, Math.ceil(pagina.total / pagina.tamano)));
        volverAPaginaAnterior = true;
      } else {
        this.datos.set(pagina);
      }
    } catch (err) {
      if (solicitud === this.solicitud) {
        this.errorCarga.set(mensajeDeError(err));
      }
    } finally {
      if (solicitud === this.solicitud) {
        this.cargando.set(false);
      }
    }
    if (volverAPaginaAnterior) {
      await this.cargar();
    }
  }

  protected async ejecutar(accion: Accion, administrador: Administrador): Promise<void> {
    if (this.accionEnCurso()) {
      return;
    }
    // El error del servidor bajo el campo del alta (409) deja de valer al hacer otra cosa.
    this.servidor.limpiar('correo', this.formulario.controls.correo);
    if (accion !== 'reenviar') {
      const confirmada = await this.confirmar(accion, administrador);
      if (!confirmada) {
        return;
      }
    }

    this.accionEnCurso.set(true);
    let fallo = false;
    try {
      this.snack.open(await this.llamar(accion, administrador), 'Entendido', { duration: 8000 });
    } catch (err) {
      // 404 o 409 (HU-8.6): el mensaje del backend explica qué cambió; la lista se refresca.
      fallo = true;
      this.snack.open(mensajeDeError(err), 'Entendido', { duration: 10000 });
    } finally {
      this.accionEnCurso.set(false);
    }
    if (accion !== 'reenviar' || fallo) {
      await this.cargar();
    }
    if (accion !== 'reenviar') {
      this.enfocarListado();
    }
  }

  private async llamar(accion: Accion, { id, correo }: Administrador): Promise<string> {
    switch (accion) {
      case 'desactivar':
        await this.api.desactivar(id);
        return `Desactivaste a ${correo}.`;
      case 'reactivar':
        await this.api.reactivar(id);
        return `Reactivaste a ${correo}.`;
      case 'eliminar':
        await this.api.eliminar(id);
        return `Eliminaste a ${correo}.`;
      case 'reenviar':
        return (await this.api.reenviarClave(id)).mensaje;
    }
  }

  private async confirmar(accion: Accion, administrador: Administrador): Promise<boolean> {
    const datos = this.datosDeConfirmacion(accion, administrador);
    const resultado = await new Promise<boolean | undefined>((resolver) => {
      this.dialogo
        .open<DialogoConfirmacion, DatosDialogoConfirmacion, boolean>(DialogoConfirmacion, {
          data: datos,
          width: '480px',
          maxWidth: '95vw',
          restoreFocus: true,
        })
        .afterClosed()
        .subscribe(resolver);
    });
    return resultado === true;
  }

  private datosDeConfirmacion(
    accion: Accion,
    { correo, estado }: Administrador,
  ): DatosDialogoConfirmacion {
    switch (accion) {
      case 'desactivar':
        return {
          titulo: `¿Desactivar a ${correo}?`,
          mensaje:
            'No podrá iniciar sesión mientras esté desactivado. Puedes reactivarlo cuando quieras.',
          accion: 'Desactivar',
          destructiva: true,
        };
      case 'reactivar':
        return {
          titulo: `¿Reactivar a ${correo}?`,
          mensaje: 'Podrá volver a iniciar sesión con su usuario o su correo.',
          accion: 'Reactivar',
        };
      default:
        return {
          titulo: `¿Eliminar a ${correo}?`,
          mensaje:
            estado === 'PENDIENTE_REGISTRO'
              ? 'Si nunca completó su registro, la cuenta se borra por completo y el correo queda libre.'
              : 'La cuenta deja de estar disponible y no se puede reactivar. Su correo, su usuario y su documento siguen ocupados.',
          accion: 'Eliminar',
          destructiva: true,
        };
    }
  }

  /** La fila acaba de desaparecer o cambiar: el foco pasa al título de la lista. */
  private enfocarListado(): void {
    afterNextRender(() => this.listado()?.nativeElement.focus(), { injector: this.injector });
  }

  private enfocarError(): void {
    afterNextRender(() => enfocarPrimerInvalido(this.anfitrion.nativeElement), {
      injector: this.injector,
    });
  }
}
