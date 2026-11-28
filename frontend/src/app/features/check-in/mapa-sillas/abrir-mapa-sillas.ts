import { BreakpointObserver } from '@angular/cdk/layout';
import { inject, Injectable } from '@angular/core';
import { MatBottomSheet } from '@angular/material/bottom-sheet';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { DatosMapaSillas, MapaSillas, ResultadoMapaSillas } from './mapa-sillas';

/** Desde 600 px el mapa es un diálogo; debajo, una hoja inferior (`HU24-V1`). */
export const CONSULTA_ESCRITORIO = '(min-width: 600px)';

/** Abre el mapa de sillas como diálogo o como hoja inferior y devuelve cómo terminó (nada si se cancela). */
@Injectable({ providedIn: 'root' })
export class AbrirMapaSillas {
  private readonly dialogo = inject(MatDialog);
  private readonly hoja = inject(MatBottomSheet);
  private readonly pantalla = inject(BreakpointObserver);

  abrir(datos: DatosMapaSillas): Promise<ResultadoMapaSillas | undefined> {
    const comunes = {
      data: datos,
      ariaLabel: 'Cambiar silla',
      autoFocus: '.mapa__titulo',
      restoreFocus: true,
    };
    if (this.pantalla.isMatched(CONSULTA_ESCRITORIO)) {
      return firstValueFrom(
        this.dialogo
          .open<MapaSillas, DatosMapaSillas, ResultadoMapaSillas>(MapaSillas, {
            ...comunes,
            width: '720px',
            maxWidth: '95vw',
            maxHeight: '90vh',
          })
          .afterClosed(),
      );
    }
    return firstValueFrom(
      this.hoja
        .open<MapaSillas, DatosMapaSillas, ResultadoMapaSillas>(MapaSillas, comunes)
        .afterDismissed(),
    );
  }
}
