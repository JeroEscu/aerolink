import { Component, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatToolbar } from '@angular/material/toolbar';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { Avatar } from '../../compartido/avatar/avatar';
import {
  RUTA_CARRITO,
  RUTA_CHECK_IN,
  RUTA_CUENTA,
  RUTA_INICIO,
  RUTA_INICIAR_SESION,
  RUTA_PERFIL,
  RUTA_REGISTRO,
} from '../../core/rutas';
import { ContadorCarritoService } from '../../core/carrito/contador-carrito.service';
import { ContadorPendientesService } from '../../core/mensajes/contador-pendientes.service';
import { SesionService } from '../../core/sesion/sesion.service';
import { esRutaAfin, OpcionMenu, opcionesDeMenu } from '../opciones-menu';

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
  protected readonly carrito = inject(ContadorCarritoService);
  protected readonly pendientes = inject(ContadorPendientesService);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  protected readonly rutaIniciarSesion = RUTA_INICIAR_SESION;
  protected readonly rutaRegistro = RUTA_REGISTRO;
  protected readonly rutaCarrito = RUTA_CARRITO;
  protected readonly rutaCheckIn = RUTA_CHECK_IN;

  /** Opciones del rol para escritorio (el perfil es el chip de la derecha). */
  protected readonly opciones = computed(() =>
    opcionesDeMenu(this.sesion.rol(), this.sesion.pendiente()).filter((o) => !o.soloMovil),
  );

  /** El logotipo lleva siempre al inicio, salvo el administrador pendiente, que va a completar su registro. */
  protected readonly rutaLogo = computed(() =>
    this.sesion.pendiente() ? this.sesion.rutaDeInicio() : RUTA_INICIO,
  );

  protected readonly esCliente = computed(() => this.sesion.rol() === 'CLIENTE');

  /** Nombre accesible del carrito: «Carrito, 2 vuelos» («1 vuelo»; «Carrito» si está vacío). */
  protected readonly nombreCarrito = computed(() => {
    const n = this.carrito.cantidad();
    return n === 0 ? 'Carrito' : `Carrito, ${n === 1 ? '1 vuelo' : n + ' vuelos'}`;
  });

  /** Administrador con el registro completo: el único que ve «Mensajes» y su contador. */
  private readonly esAdminActivo = computed(
    () => this.sesion.rol() === 'ADMINISTRADOR' && !this.sesion.pendiente(),
  );

  /** Cantidad del contador de una opción (0 si no lleva contador). */
  protected cantidad(opcion: OpcionMenu): number {
    switch (opcion.contador) {
      case 'carrito':
        return this.carrito.cantidad();
      case 'mensajes':
        return this.pendientes.cantidad();
      default:
        return 0;
    }
  }

  /** Nombre accesible de una opción con contador («Carrito, 2 vuelos», «Mensajes, 3 pendientes»). */
  protected nombreContador(opcion: OpcionMenu): string | null {
    if (opcion.contador === 'carrito') {
      return this.nombreCarrito();
    }
    if (opcion.contador === 'mensajes') {
      const n = this.pendientes.cantidad();
      return n === 0 ? 'Mensajes' : `Mensajes, ${n === 1 ? '1 pendiente' : n + ' pendientes'}`;
    }
    return null;
  }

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

  constructor() {
    // El contador sigue a la sesión: se pide al entrar como cliente y se borra al salir (C10).
    effect(() => {
      const cliente = this.esCliente();
      untracked(() => (cliente ? void this.carrito.refrescar() : this.carrito.reiniciar()));
    });
    // El contador de pendientes del administrador se lee al entrar y en cada navegación (MS2: sin
    // tiempo real); se borra al salir.
    effect(() => {
      const admin = this.esAdminActivo();
      this.url();
      untracked(() => (admin ? void this.pendientes.refrescar() : this.pendientes.reiniciar()));
    });
  }

  /** Opción resaltada por una ruta afín (el recorrido de reserva mantiene «Buscar vuelos»). */
  protected esAfin(opcion: OpcionMenu): boolean {
    return esRutaAfin(opcion, this.url());
  }

  protected cerrarSesion(): void {
    this.sesion.cerrarSesion();
  }
}
