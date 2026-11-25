import { MotivoFuerzaMayor } from '../vuelos/motivos-fuerza-mayor';
import { TipoSolucion } from './reserva';
import { ClaseVuelo, EstadoVuelo, HoraVuelo, TipoVuelo } from './vuelo';

/* ---------- Administrador: cancelar un vuelo por fuerza mayor (HU-12, E5) ---------- */

/** Cuerpo de `POST /api/admin/vuelos/:codigo/fuerza-mayor`: el administrador solo elige el motivo. */
export interface DatosConfirmarFuerzaMayor {
  version: number;
  motivo: MotivoFuerzaMayor;
  /** Solo con `OTRO` (de 10 a 300 caracteres); con otro motivo no se envía */
  otroMotivo?: string;
}

/** Respuesta 200 de `POST /api/admin/vuelos/:codigo/fuerza-mayor`. */
export interface ResultadoFuerzaMayor {
  codigo: number;
  estado: EstadoVuelo;
  version: number;
  /** Texto del motivo: el de la lista o el escrito con «Otro» */
  motivo: string;
  tituloNoticia: string;
  /** Ya no había tiempo para elegir: se reembolsó de inmediato (E7) */
  sinVentana: boolean;
  /** Compradores avisados (con ventana) o reembolsados (sin ventana) */
  compradoresAvisados: number;
  reservasPendientes: number;
  reservasReembolsadas: number;
  tiquetesReembolsados: number;
  /** Dígitos enteros (DAT-3) */
  totalReembolsado: string;
  reservasSinPagarCanceladas: number;
  promocionesDesactivadas: number;
}

/* ---------- Comprador: elegir la solución de una reserva (HU-12, E6, E10) ---------- */

/** Acción que ofrece un vuelo candidato: misma ruta o solo origen o destino en común (V10). */
export type AccionCandidato = Exclude<TipoSolucion, 'REINTEGRAR'>;

export interface ViajeroSolucion {
  idTiquete: string;
  nombres: string;
  apellidos: string;
  menor: boolean;
  /** Años cumplidos con la fecha de Colombia */
  edad: number;
  clase: ClaseVuelo;
  /** Dígitos enteros (DAT-3) */
  precioPagado: string;
  /** Candidatos que este viajero no puede usar (J4 o RF-20): no se ofrecen */
  vuelosNoDisponibles: number[];
}

export interface CandidatoSolucionVuelo {
  codigo: number;
  origen: string;
  destino: string;
  tipo: TipoVuelo;
  salida: HoraVuelo;
  accion: AccionCandidato;
  cupos: Record<ClaseVuelo, number>;
}

/** Tiquetes pagados del comprador en un candidato, antes de esta solución (RF-20). */
export interface OcupacionSolucionVuelo {
  codigoVuelo: number;
  tiquetesPagados: number;
}

/** `GET /api/reservas/:id/solucion`. */
export interface PaginaSolucion {
  idReserva: string;
  codigoReserva: string;
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    tipo: TipoVuelo;
    salida: HoraVuelo;
  };
  /** Texto de la noticia de la cancelación; nulo si no se puede leer */
  motivo: string | null;
  /** ISO 8601 en UTC: salida menos 1 h o 3 h */
  plazo: string;
  /** Tarjeta del PAGO, a donde va el reembolso */
  tarjeta: { tipo: 'CREDITO' | 'DEBITO'; ultimos4: string };
  incluyeMenor: boolean;
  viajeros: ViajeroSolucion[];
  candidatos: CandidatoSolucionVuelo[];
  ocupacion: OcupacionSolucionVuelo[];
}

/** Una solución del cuerpo de `POST /api/reservas/:id/solucion`. */
export interface SolucionEnvio {
  idTiquete: string;
  tipo: TipoSolucion;
  /** Obligatorio en REPROGRAMAR y REUBICAR; en REINTEGRAR no se envía */
  codigoVueloNuevo?: number;
}

/** Respuesta 200 de `POST /api/reservas/:id/solucion`. */
export interface ResultadoSolucion {
  idReserva: string;
  codigoReserva: string;
  reprogramados: number;
  reubicados: number;
  reembolsados: number;
  /** Dígitos enteros (DAT-3) */
  totalReembolsado: string;
  reservasNuevas: { id: string; codigoReserva: string; codigoVuelo: number }[];
}
