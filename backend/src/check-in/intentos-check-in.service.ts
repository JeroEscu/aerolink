import { Injectable } from '@nestjs/common';
import { CHECKIN_RAPIDO_INTENTOS_POR_MINUTO } from './constantes-check-in';

const VENTANA_MS = 60_000;
/** Con tantas IP en el mapa, cada fallo nuevo poda las vencidas de todas. */
const PODA_GENERAL_DESDE = 1000;

/**
 * Contador de intentos fallidos del check-in rápido por IP (CK3, SEG-10, plan
 * §4.2). En memoria y por proceso: con varias instancias el límite se
 * multiplica (se anota para el despliegue). Ventana deslizante de 60 s.
 */
@Injectable()
export class IntentosCheckinService {
  private readonly fallos = new Map<string, number[]>();

  /** `true` si la IP ya tiene el máximo de fallos en el último minuto. */
  estaBloqueada(ip: string): boolean {
    return this.recientes(ip).length >= CHECKIN_RAPIDO_INTENTOS_POR_MINUTO;
  }

  /** Cuenta un intento fallido de esta IP. */
  registrarFallo(ip: string): void {
    if (this.fallos.size >= PODA_GENERAL_DESDE) {
      for (const clave of [...this.fallos.keys()]) {
        this.recientes(clave);
      }
    }
    const marcas = this.recientes(ip);
    marcas.push(Date.now());
    this.fallos.set(ip, marcas);
  }

  /** Para las pruebas: borra todos los contadores. */
  limpiar(): void {
    this.fallos.clear();
  }

  /** Marcas de los últimos 60 s de la IP; poda las vencidas y borra la clave vacía. */
  private recientes(ip: string): number[] {
    const marcas = this.fallos.get(ip);
    if (!marcas) {
      return [];
    }
    const desde = Date.now() - VENTANA_MS;
    const vigentes = marcas.filter((m) => m > desde);
    if (vigentes.length === 0) {
      this.fallos.delete(ip);
    } else if (vigentes.length !== marcas.length) {
      this.fallos.set(ip, vigentes);
    }
    return vigentes;
  }
}
