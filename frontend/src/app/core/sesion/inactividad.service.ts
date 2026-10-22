import { HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import {
  DialogoInactividad,
  RespuestaInactividad,
} from './dialogo-inactividad/dialogo-inactividad';
import {
  CLAVE_AVISO_INACTIVIDAD,
  CLAVE_ULTIMA_ACTIVIDAD,
  CLAVE_ULTIMA_RENOVACION,
  escribirMarca,
  leerMarcaDeTiempo,
  MS_CIERRE_INACTIVIDAD,
  SesionService,
} from './sesion.service';

const MINUTO = 60_000;
/** El diálogo aparece un minuto antes del cierre. */
export const MS_AVISO_INACTIVIDAD = MS_CIERRE_INACTIVIDAD - MINUTO;
/** Como máximo una renovación cada 5 minutos. */
export const MS_ENTRE_RENOVACIONES = 5 * MINUTO;
/** La actividad se escribe en `localStorage` como máximo una vez cada 5 s. */
export const MS_ENTRE_ESCRITURAS = 5_000;
export const MS_REVISION_RELOJ = 15_000;

const EVENTOS_DE_ACTIVIDAD = ['click', 'keydown', 'mousemove', 'touchstart'] as const;

/**
 * Vigilante de inactividad (CU-09). Solo corre con sesión: guarda la última actividad
 * (compartida entre pestañas), renueva el token a lo sumo cada 5 minutos con actividad, avisa a
 * los 29 minutos y cierra la sesión a los 30. Las pestañas se coordinan con el evento `storage`.
 */
@Injectable({ providedIn: 'root' })
export class InactividadService {
  private readonly sesion = inject(SesionService);
  private readonly dialogo = inject(MatDialog);

  private armado = false;
  private ultimaEscritura = 0;
  private renovando = false;
  private reloj: ReturnType<typeof setInterval> | null = null;
  private renovacion: ReturnType<typeof setTimeout> | null = null;
  private ventana: MatDialogRef<DialogoInactividad, RespuestaInactividad> | null = null;

  private readonly haySesion = computed(() => this.sesion.token() !== null);

  constructor() {
    effect(() => {
      const hay = this.haySesion();
      untracked(() => (hay ? this.armar() : this.desarmar()));
    });
    inject(DestroyRef).onDestroy(() => this.desarmar());
  }

  private readonly alHaberActividad = (): void => {
    if (this.ventana !== null) {
      // Con el diálogo abierto solo cuenta «Seguir conectado».
      return;
    }
    const ahora = Date.now();
    if (ahora - this.ultimaEscritura >= MS_ENTRE_ESCRITURAS) {
      this.ultimaEscritura = ahora;
      escribirMarca(CLAVE_ULTIMA_ACTIVIDAD, ahora);
    }
    this.programarRenovacion(ahora);
  };

  private readonly alCambiarAlmacenamiento = (evento: StorageEvent): void => {
    if (evento.key === CLAVE_ULTIMA_RENOVACION) {
      // Otra pestaña renovó: el token nuevo ya llegó; la renovación pendiente de esta sobra.
      this.cancelarRenovacion();
    } else if (evento.key === CLAVE_ULTIMA_ACTIVIDAD || evento.key === CLAVE_AVISO_INACTIVIDAD) {
      if (evento.newValue !== null) {
        this.revisar();
      }
    }
  };

  private readonly alVolverAVer = (): void => {
    if (document.visibilityState === 'visible') {
      this.revisar();
    }
  };

  private armar(): void {
    if (this.armado) {
      return;
    }
    this.armado = true;
    for (const evento of EVENTOS_DE_ACTIVIDAD) {
      document.addEventListener(evento, this.alHaberActividad, { passive: true });
    }
    document.addEventListener('visibilitychange', this.alVolverAVer);
    window.addEventListener('storage', this.alCambiarAlmacenamiento);
    this.reloj = setInterval(() => this.revisar(), MS_REVISION_RELOJ);
    // Una `ultima_actividad` vieja cierra la sesión al cargar.
    this.revisar();
  }

  private desarmar(): void {
    if (!this.armado) {
      return;
    }
    this.armado = false;
    for (const evento of EVENTOS_DE_ACTIVIDAD) {
      document.removeEventListener(evento, this.alHaberActividad);
    }
    document.removeEventListener('visibilitychange', this.alVolverAVer);
    window.removeEventListener('storage', this.alCambiarAlmacenamiento);
    if (this.reloj !== null) {
      clearInterval(this.reloj);
      this.reloj = null;
    }
    this.cancelarRenovacion();
    const ventana = this.ventana;
    this.ventana = null;
    ventana?.close();
    this.ultimaEscritura = 0;
  }

  /** Compara la inactividad con los plazos: abre el diálogo, lo cierra o cierra la sesión. */
  private revisar(): void {
    if (this.sesion.token() === null) {
      return;
    }
    const ahora = Date.now();
    let ultima = leerMarcaDeTiempo(CLAVE_ULTIMA_ACTIVIDAD);
    if (ultima === null) {
      // Sin marca (la borraron o el almacenamiento falla): se cuenta desde ahora.
      ultima = ahora;
      escribirMarca(CLAVE_ULTIMA_ACTIVIDAD, ahora);
    }
    const inactivo = ahora - ultima;
    if (inactivo >= MS_CIERRE_INACTIVIDAD) {
      this.sesion.cerrarSesion('inactividad');
    } else if (inactivo >= MS_AVISO_INACTIVIDAD) {
      this.abrirDialogo();
    } else if (this.ventana !== null) {
      // La actividad (o «Seguir conectado») de otra pestaña mantiene viva la sesión.
      this.ventana.close();
    }
  }

  private abrirDialogo(): void {
    if (this.ventana !== null) {
      return;
    }
    const ventana = this.dialogo.open<DialogoInactividad, undefined, RespuestaInactividad>(
      DialogoInactividad,
      {
        disableClose: true,
        role: 'alertdialog',
        width: '440px',
        maxWidth: 'calc(100vw - 32px)',
      },
    );
    this.ventana = ventana;
    ventana.afterClosed().subscribe((respuesta) => {
      if (this.ventana === ventana) {
        this.ventana = null;
      }
      if (respuesta === 'seguir') {
        void this.seguirConectado();
      } else if (respuesta === 'cerrar') {
        this.sesion.cerrarSesion();
      }
    });
  }

  /** «Seguir conectado»: cuenta como actividad, avisa a las otras pestañas y renueva el token. */
  private async seguirConectado(): Promise<void> {
    const ahora = Date.now();
    this.ultimaEscritura = ahora;
    escribirMarca(CLAVE_ULTIMA_ACTIVIDAD, ahora);
    escribirMarca(CLAVE_AVISO_INACTIVIDAD, ahora);
    await this.renovar();
  }

  private programarRenovacion(ahora: number): void {
    if (this.renovacion !== null) {
      return;
    }
    const ultima = leerMarcaDeTiempo(CLAVE_ULTIMA_RENOVACION) ?? 0;
    const falta = ultima + MS_ENTRE_RENOVACIONES - ahora;
    if (falta <= 0) {
      void this.renovar();
    } else {
      // El token (30 min) no puede vencer antes del cierre por inactividad: se renueva a lo
      // sumo 5 minutos después de la última actividad.
      this.renovacion = setTimeout(() => {
        this.renovacion = null;
        void this.renovar();
      }, falta);
    }
  }

  private cancelarRenovacion(): void {
    if (this.renovacion !== null) {
      clearTimeout(this.renovacion);
      this.renovacion = null;
    }
  }

  private async renovar(): Promise<void> {
    if (this.renovando) {
      // Como máximo una petición en vuelo: la actividad durante una renovación lenta no la duplica.
      return;
    }
    this.renovando = true;
    try {
      await this.sesion.renovar();
    } catch (err) {
      // Un 401 cierra la sesión (el interceptor ya lo hizo si había token). Sin conexión
      // no se hace nada: la próxima actividad lo intenta de nuevo.
      if (err instanceof HttpErrorResponse && err.status === 401 && this.sesion.token() !== null) {
        this.sesion.cerrarSesion();
      }
    } finally {
      this.renovando = false;
    }
  }
}
