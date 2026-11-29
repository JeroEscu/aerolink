import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { RespuestaCompletarRegistro, RespuestaRegistro, RespuestaSesion } from '../modelos/sesion';
import { UsuarioActual } from '../modelos/usuario';
import { ContadorMensajesService } from '../mensajes/contador-mensajes.service';
import { ContadorPendientesService } from '../mensajes/contador-pendientes.service';
import { PanelMensajesService } from '../mensajes/panel-mensajes.service';
import {
  RUTA_ADMINISTRADORES,
  RUTA_COMPLETAR_REGISTRO,
  RUTA_INICIAR_SESION,
  RUTA_INICIO,
  RUTA_VUELOS_ADMIN,
  RUTA_RECUPERAR_CONTRASENA,
  RUTA_REGISTRO,
  RUTA_RESTABLECER_CONTRASENA,
} from '../rutas';

export const CLAVE_TOKEN = 'aerolink_token';
export const CLAVE_ULTIMA_ACTIVIDAD = 'aerolink_ultima_actividad';
export const CLAVE_ULTIMA_RENOVACION = 'aerolink_ultima_renovacion';
/** Epoch ms del «Seguir conectado»: avisa a las otras pestañas de que cierren su diálogo. */
export const CLAVE_AVISO_INACTIVIDAD = 'aerolink_aviso_inactividad';

/** Pantallas solo para visitantes: si otra pestaña inicia sesión, esta pasa al inicio del usuario. */
const RUTAS_SIN_SESION: string[] = [
  RUTA_INICIAR_SESION,
  RUTA_REGISTRO,
  RUTA_RECUPERAR_CONTRASENA,
  RUTA_RESTABLECER_CONTRASENA,
];

/**
 * Rutas a las que se vuelve tras entrar (lista blanca de `rutaTrasEntrar`): el resumen del viaje
 * (`/vuelos…`), la página para elegir la solución de una fuerza mayor (`/mis-viajes/<id>/solucion`,
 * enlace del correo), el check-in de una compra (`/mis-viajes/<id>/check-in`) y `/mensajes` exacto
 * (enlace del correo de respuesta). Nada de URL externas ni de `//…`.
 */
const RUTA_PERMITIDA_TRAS_ENTRAR =
  /^(?:\/vuelos(?:[/?#]|$)|\/mis-viajes\/[0-9a-f-]{36}\/(?:solucion|check-in)$|\/mensajes$)/;

const CLAVES_DE_SESION = [CLAVE_ULTIMA_ACTIVIDAD, CLAVE_ULTIMA_RENOVACION, CLAVE_AVISO_INACTIVIDAD];

/** Minutos de inactividad tras los cuales se cierra la sesión. */
export const MS_CIERRE_INACTIVIDAD = 30 * 60_000;
// Margen para reconocer un cierre por inactividad hecho por otra pestaña (su reloj corre cada 15 s).
const MARGEN_CIERRE_REMOTO = 60_000;

export const MENSAJE_SIN_CONEXION = 'No hay conexión con el servidor.';

/** Por qué se cerró la sesión: la pantalla de inicio de sesión muestra el aviso que corresponda. */
export type MotivoCierre = 'manual' | 'inactividad' | 'cuenta-no-disponible';

export function leerMarcaDeTiempo(clave: string): number | null {
  try {
    const valor = localStorage.getItem(clave);
    const numero = valor === null ? NaN : Number(valor);
    return Number.isFinite(numero) ? numero : null;
  } catch {
    return null;
  }
}

export function escribirMarca(clave: string, valor: number): void {
  try {
    localStorage.setItem(clave, String(valor));
  } catch {
    // Sin almacenamiento no hay coordinación entre pestañas.
  }
}

function borrarClave(clave: string): void {
  try {
    localStorage.removeItem(clave);
  } catch {
    // Nada que borrar si el almacenamiento está bloqueado.
  }
}

// Todo acceso a localStorage va en try/catch (puede estar bloqueado o lleno).
function leerToken(): string | null {
  try {
    return localStorage.getItem(CLAVE_TOKEN);
  } catch {
    return null;
  }
}

function escribirToken(token: string | null): void {
  try {
    if (token === null) {
      localStorage.removeItem(CLAVE_TOKEN);
    } else {
      localStorage.setItem(CLAVE_TOKEN, token);
    }
  } catch {
    // Sin almacenamiento, la sesión dura solo mientras la pestaña esté abierta.
  }
}

@Injectable({ providedIn: 'root' })
export class SesionService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly contadorMensajes = inject(ContadorMensajesService);
  private readonly contadorPendientes = inject(ContadorPendientesService);
  private readonly panelMensajes = inject(PanelMensajesService);

  readonly token = signal<string | null>(leerToken());
  readonly usuario = signal<UsuarioActual | null>(null);
  readonly rol = computed(() => this.usuario()?.tipo ?? null);
  readonly pendiente = computed(() => this.usuario()?.estado === 'PENDIENTE_REGISTRO');

  /** Aviso pendiente de «Inicio del cliente»: el registro quedó sin foto (HU-1.7). */
  readonly fotoNoGuardada = signal(false);

  /** Aviso pendiente del panel del administrador: acaba de activar su cuenta (HU-7). */
  readonly cuentaActivada = signal(false);

  /** Motivo del último cierre de sesión; lo lee (y consume) la pantalla de inicio de sesión. */
  readonly motivoCierre = signal<MotivoCierre | null>(null);

  /** Aviso de éxito para la pantalla de inicio de sesión (p. ej. tras restablecer la contraseña). */
  readonly avisoExito = signal<string | null>(null);

  /**
   * Resumen del viaje al que se vuelve tras iniciar sesión o registrarse (HU-15, plan §9.2): lo guarda
   * el diálogo «Iniciar sesión / Crear cuenta» del visitante. Vive en memoria, igual que `avisoExito`:
   * si se recarga la página de acceso se pierde y se cae al inicio normal.
   */
  readonly volverTrasEntrar = signal<string | null>(null);

  /** `ultima_actividad` que la otra pestaña borró al cerrar sesión (para deducir el motivo). */
  private actividadPrevia: number | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      const escuchar = (evento: StorageEvent) => this.alCambiarAlmacenamiento(evento);
      window.addEventListener('storage', escuchar);
      inject(DestroyRef).onDestroy(() => window.removeEventListener('storage', escuchar));
    }
  }

  guardarToken(token: string): void {
    escribirToken(token);
    this.token.set(token);
  }

  /**
   * Crea la cuenta de cliente (HU-1): datos e imagen van en una sola petición y el CAPTCHA en
   * la cabecera. Si funciona, deja la sesión iniciada. Propaga el error de HTTP.
   */
  async registrar(cuerpo: FormData, tokenCaptcha: string): Promise<RespuestaRegistro> {
    const respuesta = await firstValueFrom(
      this.http.post<RespuestaRegistro>(`${environment.apiUrl}/auth/registro`, cuerpo, {
        headers: { 'X-Turnstile-Token': tokenCaptcha },
      }),
    );
    this.iniciarConRespuesta(respuesta);
    this.fotoNoGuardada.set(respuesta.fotoGuardada === false);
    return respuesta;
  }

  /**
   * Completa el registro del administrador pendiente (HU-7): datos e imagen en una sola petición.
   * Actualiza el usuario de la sesión sin tocar el token. Propaga el error de HTTP.
   */
  async completarRegistro(cuerpo: FormData): Promise<RespuestaCompletarRegistro> {
    const respuesta = await firstValueFrom(
      this.http.post<RespuestaCompletarRegistro>(
        `${environment.apiUrl}/auth/completar-registro`,
        cuerpo,
      ),
    );
    this.usuario.set(respuesta.usuario);
    this.fotoNoGuardada.set(respuesta.fotoGuardada === false);
    this.cuentaActivada.set(true);
    return respuesta;
  }

  /** Deja la sesión iniciada con la respuesta del registro o del inicio de sesión. */
  iniciarConRespuesta(respuesta: RespuestaSesion): void {
    this.guardarToken(respuesta.token);
    this.usuario.set(respuesta.usuario);
    const ahora = Date.now();
    escribirMarca(CLAVE_ULTIMA_ACTIVIDAD, ahora);
    escribirMarca(CLAVE_ULTIMA_RENOVACION, ahora);
  }

  /**
   * Inicia sesión con usuario o correo. El CAPTCHA va en la cabecera. Propaga el error de
   * HTTP: las credenciales malas responden 401 sin token, así que el interceptor no cierra sesión.
   */
  async iniciarSesion(
    identificador: string,
    contrasena: string,
    tokenCaptcha: string,
  ): Promise<RespuestaSesion> {
    const respuesta = await firstValueFrom(
      this.http.post<RespuestaSesion>(
        `${environment.apiUrl}/auth/iniciar-sesion`,
        { identificador: identificador.trim(), contrasena },
        { headers: { 'X-Turnstile-Token': tokenCaptcha } },
      ),
    );
    this.iniciarConRespuesta(respuesta);
    return respuesta;
  }

  /** Cambia el token por uno nuevo de 30 minutos (`POST /auth/renovar`). Propaga el error. */
  async renovar(): Promise<void> {
    const { token } = await firstValueFrom(
      this.http.post<{ token: string; expiraEn: string }>(`${environment.apiUrl}/auth/renovar`, {}),
    );
    this.guardarToken(token);
    escribirMarca(CLAVE_ULTIMA_RENOVACION, Date.now());
  }

  /** Lee `GET /usuarios/yo` y guarda el usuario. Propaga el error de HTTP. */
  async cargarUsuario(): Promise<void> {
    const usuario = await firstValueFrom(
      this.http.get<UsuarioActual>(`${environment.apiUrl}/usuarios/yo`),
    );
    this.usuario.set(usuario);
  }

  /** Refresca datos del usuario sin pedirlos otra vez (p. ej. el chip tras editar el perfil). */
  actualizarUsuario(parcial: Partial<UsuarioActual>): void {
    this.usuario.update((actual) => (actual === null ? null : { ...actual, ...parcial }));
  }

  /** Restaura la sesión al iniciar la aplicación. Un 401 borra el token. */
  async restaurar(): Promise<void> {
    if (this.token() === null) {
      return;
    }
    try {
      await this.cargarUsuario();
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 401) {
        this.limpiar();
      } else if (err instanceof HttpErrorResponse && err.status === 0) {
        // Sin conexión: se conserva el token y se avisa.
        // Carga diferida: no entra en el paquete inicial.
        const { MatSnackBar } = await import('@angular/material/snack-bar');
        this.injector.get(MatSnackBar).open(MENSAJE_SIN_CONEXION, 'Entendido', { duration: 10000 });
      }
    }
  }

  /**
   * Cierra la sesión (CU-09) y lleva al inicio de sesión. Las otras pestañas lo notan por el
   * evento `storage`: el token se borra al final, cuando ya no quedan las demás claves.
   */
  cerrarSesion(motivo: MotivoCierre = 'manual'): void {
    this.motivoCierre.set(motivo);
    CLAVES_DE_SESION.forEach(borrarClave);
    this.limpiar();
    void this.router.navigateByUrl(RUTA_INICIAR_SESION);
  }

  /** Página de inicio del usuario con sesión (RUTA_INICIO si no hay). */
  rutaDeInicio(): string {
    const usuario = this.usuario();
    if (usuario === null) {
      return RUTA_INICIO;
    }
    if (usuario.estado === 'PENDIENTE_REGISTRO') {
      return RUTA_COMPLETAR_REGISTRO;
    }
    switch (usuario.tipo) {
      case 'CLIENTE':
        return RUTA_INICIO;
      case 'ADMINISTRADOR':
        return RUTA_VUELOS_ADMIN;
      case 'ROOT':
        return RUTA_ADMINISTRADORES;
    }
  }

  /**
   * A dónde ir tras entrar: la ruta guardada en `volverTrasEntrar` si la sesión es de un cliente y
   * está en la lista blanca (el resumen del viaje, que empieza por `/vuelos`, o la página para elegir
   * la solución de una fuerza mayor, `/mis-viajes/:id/solucion`); si no, la página de inicio.
   * Siempre limpia el valor guardado.
   */
  rutaTrasEntrar(): string {
    const destino = this.volverTrasEntrar();
    this.volverTrasEntrar.set(null);
    return destino !== null &&
      RUTA_PERMITIDA_TRAS_ENTRAR.test(destino) &&
      this.usuario()?.tipo === 'CLIENTE' &&
      !this.pendiente()
      ? destino
      : this.rutaDeInicio();
  }

  private limpiar(): void {
    escribirToken(null);
    this.token.set(null);
    this.usuario.set(null);
    // El siguiente usuario no ve el panel ni las respuestas del anterior.
    this.contadorMensajes.reiniciar();
    this.contadorPendientes.reiniciar();
    this.panelMensajes.cerrar();
  }

  /** Refleja en esta pestaña lo que hizo otra con la sesión. */
  private alCambiarAlmacenamiento(evento: StorageEvent): void {
    if (evento.key === null) {
      // `localStorage.clear()` en otra pestaña.
      if (leerToken() === null && this.token() !== null) {
        this.cerrarPorOtraPestana();
      }
      return;
    }
    if (evento.key === CLAVE_ULTIMA_ACTIVIDAD && evento.newValue === null) {
      const previa = Number(evento.oldValue);
      this.actividadPrevia = evento.oldValue !== null && Number.isFinite(previa) ? previa : null;
      return;
    }
    if (evento.key !== CLAVE_TOKEN) {
      return;
    }
    if (evento.newValue === null) {
      if (this.token() !== null) {
        this.cerrarPorOtraPestana();
      }
    } else if (evento.newValue !== this.token()) {
      const entraba = this.usuario() === null;
      this.token.set(evento.newValue);
      if (entraba) {
        // Otra pestaña inició sesión: se carga el usuario para que esta también la refleje.
        void this.cargarUsuario()
          .then(() => this.salirDePantallaSinSesion())
          .catch(() => undefined);
      }
    }
  }

  /** Una pantalla sin sesión (inicio de sesión, registro…) sigue a la otra pestaña. */
  private salirDePantallaSinSesion(): void {
    const ruta = this.router.url.split(/[?#]/)[0];
    if (!RUTAS_SIN_SESION.includes(ruta)) {
      return;
    }
    // Los avisos de esa pantalla (cierre de sesión, contraseña restablecida) ya no aplican.
    this.motivoCierre.set(null);
    this.avisoExito.set(null);
    void this.router.navigateByUrl(this.rutaDeInicio());
  }

  private cerrarPorOtraPestana(): void {
    const previa = this.actividadPrevia;
    this.actividadPrevia = null;
    const inactividad =
      previa !== null && Date.now() - previa >= MS_CIERRE_INACTIVIDAD - MARGEN_CIERRE_REMOTO;
    this.motivoCierre.set(inactividad ? 'inactividad' : 'manual');
    this.limpiar();
    void this.router.navigateByUrl(RUTA_INICIAR_SESION);
  }
}
