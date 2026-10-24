import { Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatError, MatFormField } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatOption, MatSelect } from '@angular/material/select';
import { mensajeDeErrores } from '../../core/formularios/validadores';
import { Ubicacion } from '../../core/modelos/ubicacion';
import { UbicacionesApiService } from '../../core/ubicaciones/ubicaciones-api.service';
import { Aviso } from '../aviso/aviso';
import { CODIGO_COLOMBIA, ConControlesLugar, marcarListasLugar } from './lugar-nacimiento';

export const MENSAJE_ERROR_LISTA = 'No pudimos cargar la lista. Revisa tu conexión.';
export const AYUDA_SOLO_COLOMBIA = 'Solo se piden si naciste en Colombia.';

type Campo = 'paisNacimiento' | 'departamentoNacimiento' | 'municipioNacimiento';

/**
 * País, departamento y municipio encadenados (CC1). Colombia viene elegida; con otro país,
 * departamento y municipio se vacían y se deshabilitan. La búsqueda dentro de cada lista es la del
 * teclado de `mat-select` (escribir las primeras letras).
 */
@Component({
  selector: 'app-selector-lugar-nacimiento',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatError,
    MatFormField,
    MatIcon,
    MatOption,
    MatSelect,
    Aviso,
  ],
  templateUrl: './selector-lugar-nacimiento.html',
  styleUrl: './selector-lugar-nacimiento.scss',
})
export class SelectorLugarNacimiento implements OnInit {
  private readonly api = inject(UbicacionesApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly grupo = input.required<ConControlesLugar>();

  protected readonly paises = signal<Ubicacion[]>([]);
  protected readonly departamentos = signal<Ubicacion[]>([]);
  protected readonly municipios = signal<Ubicacion[]>([]);
  protected readonly cargando = signal(true);
  /** Las listas de países y departamentos ya llegaron. */
  protected readonly listas = signal(false);
  protected readonly fallo = signal(false);
  protected readonly mensajeFallo = MENSAJE_ERROR_LISTA;
  protected readonly ayudaSoloColombia = AYUDA_SOLO_COLOMBIA;

  ngOnInit(): void {
    const { paisNacimiento, departamentoNacimiento } = this.grupo().controls;
    paisNacimiento.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // Un país nuevo siempre empieza sin departamento ni municipio.
      this.vaciar('departamentoNacimiento');
      this.vaciar('municipioNacimiento');
      this.municipios.set([]);
      this.sincronizar();
    });
    departamentoNacimiento.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((codigo) => {
        this.vaciar('municipioNacimiento');
        this.municipios.set([]);
        this.sincronizar();
        if (codigo) {
          void this.cargarMunicipios(codigo);
        }
      });
    void this.cargar();
  }

  protected esColombia(): boolean {
    return this.grupo().controls.paisNacimiento.value === CODIGO_COLOMBIA;
  }

  protected mensaje(campo: Campo): string | null {
    return mensajeDeErrores(this.grupo().controls[campo].errors);
  }

  protected placeholder(campo: 'pais' | 'departamento' | 'municipio'): string {
    if (this.cargando()) {
      return 'Cargando…';
    }
    if (campo === 'pais') {
      return 'Elige un país';
    }
    if (!this.esColombia()) {
      return 'No aplica';
    }
    if (campo === 'municipio' && !this.grupo().controls.departamentoNacimiento.value) {
      return 'Elige primero el departamento';
    }
    return campo === 'departamento' ? 'Elige un departamento' : 'Elige un municipio';
  }

  protected reintentar(): void {
    void this.cargar();
  }

  private async cargar(): Promise<void> {
    this.cargando.set(true);
    this.fallo.set(false);
    this.listas.set(false);
    marcarListasLugar(this.grupo().controls, false);
    this.sincronizar();
    try {
      // Al volver a un paso con departamento elegido, sus municipios vuelven a salir de la caché.
      const departamento = this.grupo().controls.departamentoNacimiento.value;
      const [paises, departamentos, municipios] = await Promise.all([
        this.api.paises(),
        this.api.departamentos(),
        departamento ? this.api.municipios(departamento) : Promise.resolve([] as Ubicacion[]),
      ]);
      this.paises.set(paises);
      this.departamentos.set(departamentos);
      this.municipios.set(municipios);
      this.listas.set(true);
      marcarListasLugar(this.grupo().controls, true);
    } catch {
      this.fallo.set(true);
    } finally {
      this.cargando.set(false);
      this.sincronizar();
    }
  }

  private async cargarMunicipios(codigo: string): Promise<void> {
    try {
      const lista = await this.api.municipios(codigo);
      // Si mientras tanto eligió otro departamento, esta respuesta ya no sirve.
      if (this.grupo().controls.departamentoNacimiento.value === codigo) {
        this.municipios.set(lista);
      }
    } catch {
      if (this.grupo().controls.departamentoNacimiento.value === codigo) {
        this.fallo.set(true);
      }
    }
  }

  private vaciar(campo: Campo): void {
    this.grupo().controls[campo].reset('', { emitEvent: false });
  }

  /** Habilita o deshabilita departamento y municipio según el país y lo ya elegido. */
  private sincronizar(): void {
    const { departamentoNacimiento, municipioNacimiento } = this.grupo().controls;
    const pideLugar = this.listas() && this.esColombia();
    this.alternar(departamentoNacimiento, pideLugar);
    this.alternar(municipioNacimiento, pideLugar && departamentoNacimiento.value !== '');
  }

  private alternar(control: AbstractControl, habilitar: boolean): void {
    if (habilitar && control.disabled) {
      control.enable({ emitEvent: false });
    } else if (!habilitar && control.enabled) {
      control.disable({ emitEvent: false });
    }
  }
}
