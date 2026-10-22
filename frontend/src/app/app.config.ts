import { DATE_PIPE_DEFAULT_OPTIONS, registerLocaleData } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import localeEsCo from '@angular/common/locales/es-CO';
import {
  ApplicationConfig,
  inject,
  LOCALE_ID,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { autenticacionInterceptor } from './core/sesion/autenticacion.interceptor';
import { SesionService } from './core/sesion/sesion.service';

registerLocaleData(localeEsCo);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withInterceptors([autenticacionInterceptor])),
    // La barra no pinta opciones hasta saber quién es el usuario (sin parpadeo de rol).
    provideAppInitializer(() => inject(SesionService).restaurar()),
    { provide: LOCALE_ID, useValue: 'es-CO' },
    // Hora de Colombia.
    { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: '-0500' } },
  ],
};
