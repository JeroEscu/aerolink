import { Component, computed, inject } from '@angular/core';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatToolbar } from '@angular/material/toolbar';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Avatar } from '../../compartido/avatar/avatar';
import {
  RUTA_CUENTA,
  RUTA_INICIO,
  RUTA_INICIAR_SESION,
  RUTA_PERFIL,
  RUTA_REGISTRO,
} from '../../core/rutas';
import { SesionService } from '../../core/sesion/sesion.service';
import { opcionesDeMenu } from '../opciones-menu';

/**
 * Barra superior según el usuario: visitante (logotipo, «Iniciar sesión» y «Registrarse»); con
 * sesión, logotipo, chip con foto y nombre (enlace al perfil, o a «Mi cuenta» en root) y «Cerrar sesión». El administrador pendiente no tiene
 * usuario visible: solo «Cerrar sesión».
 */
@Component({
  selector: 'app-barra-superior',
  imports: [MatToolbar, MatButton, MatAnchor, MatIcon, RouterLink, RouterLinkActive, Avatar],
  templateUrl: './barra-superior.html',
  styleUrl: './barra-superior.scss',
})
export class BarraSuperior {
  protected readonly sesion = inject(SesionService);
  protected readonly rutaIniciarSesion = RUTA_INICIAR_SESION;
  protected readonly rutaRegistro = RUTA_REGISTRO;

  /** Opciones del rol para escritorio (el perfil es el chip de la derecha). */
  protected readonly opciones = computed(() =>
    opcionesDeMenu(this.sesion.rol(), this.sesion.pendiente()).filter((o) => !o.soloMovil),
  );

  /** El logotipo lleva siempre al inicio, salvo el administrador pendiente, que va a completar su registro. */
  protected readonly rutaLogo = computed(() =>
    this.sesion.pendiente() ? this.sesion.rutaDeInicio() : RUTA_INICIO,
  );

  protected readonly esRoot = computed(() => this.sesion.rol() === 'ROOT');
  protected readonly rutaPerfil = computed(() => (this.esRoot() ? RUTA_CUENTA : RUTA_PERFIL));
  protected readonly etiquetaPerfil = computed(() => {
    return this.esRoot() ? 'Mi cuenta: cambiar contraseña' : `Editar perfil: ${this.nombre()}`;
  });

  /** Cliente o administrador: «Camila R.» (primer nombre e inicial del primer apellido). Root: «Mi cuenta». */
  protected readonly nombre = computed(() => {
    const u = this.sesion.usuario();
    if (u === null) {
      return '';
    }
    if (u.tipo === 'ROOT') {
      return 'Mi cuenta';
    }
    const nombre = u.nombres?.trim().split(/\s+/)[0];
    const inicial = u.apellidos?.trim()[0];
    if (!nombre) {
      return u.usuario ?? '';
    }
    return inicial ? `${nombre} ${inicial.toUpperCase()}.` : nombre;
  });

  protected readonly iniciales = computed(() => {
    const u = this.sesion.usuario();
    if (u === null) {
      return '';
    }
    const nombre = u.nombres?.trim()[0];
    const apellido = u.apellidos?.trim()[0];
    if (nombre && apellido) {
      return (nombre + apellido).toUpperCase();
    }
    return (u.usuario ?? '').slice(0, 2).toUpperCase();
  });

  protected cerrarSesion(): void {
    this.sesion.cerrarSesion();
  }
}
