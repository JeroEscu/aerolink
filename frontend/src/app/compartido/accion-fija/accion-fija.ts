import { Directive, ElementRef, inject, OnDestroy, OnInit } from '@angular/core';
import { EspacioBurbujasService } from '../../core/burbujas/espacio-burbujas.service';

/**
 * Marca una barra de acción que queda fija abajo de la pantalla (`position: sticky` o `fixed`):
 * publica su alto para que las burbujas flotantes suban sobre ella. Si en algún ancho la barra
 * vuelve al flujo normal (`position: static`), publica 0.
 */
@Directive({ selector: '[appAccionFija]' })
export class AccionFija implements OnInit, OnDestroy {
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly espacio = inject(EspacioBurbujasService);
  private readonly clave = Symbol('accion-fija');
  private observador: ResizeObserver | null = null;
  private readonly alCambiarVentana = () => this.medir();

  ngOnInit(): void {
    this.medir();
    if (typeof ResizeObserver !== 'undefined') {
      this.observador = new ResizeObserver(() => this.medir());
      this.observador.observe(this.elemento);
    }
    // Un cambio de ancho puede volver estática a la barra sin cambiar su alto.
    window.addEventListener('resize', this.alCambiarVentana);
  }

  ngOnDestroy(): void {
    this.observador?.disconnect();
    window.removeEventListener('resize', this.alCambiarVentana);
    this.espacio.retirar(this.clave);
  }

  private medir(): void {
    const posicion = getComputedStyle(this.elemento).position;
    const fija = posicion === 'sticky' || posicion === 'fixed';
    this.espacio.publicar(this.clave, fija ? this.elemento.offsetHeight : 0);
  }
}
