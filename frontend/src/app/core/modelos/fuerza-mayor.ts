import { MotivoFuerzaMayor } from '../vuelos/motivos-fuerza-mayor';
import { ClaseVuelo, EstadoVuelo, HoraVuelo, TipoVuelo } from './vuelo';

// Los tipos de la pantalla del lote (hasta `PantallaFuerzaMayor` y `ResolucionEnvio`) los usa
// `features/vuelos-admin/fuerza-mayor/lote.ts`, que se elimina en T20 junto con ellos.

/** Solución de un tiquete pagado de un vuelo cancelado por fuerza mayor (HU-12). */
export type TipoSolucion = 'REPROGRAMAR' | 'REUBICAR' | 'REINTEGRAR';

/** Acción que ofrece un vuelo candidato: misma ruta o solo origen o destino en común (V10). */
export type AccionCandidato = 'REPROGRAMAR' | 'REUBICAR';

export interface ViajeroFuerzaMayor {
  idViajero: string;
  nombres: string;
  apellidos: string;
  menor: boolean;
  /** Años cumplidos con la fecha de Colombia */
  edad: number;
  /** `md5(tipo_documento|documento)`: sirve para comparar documentos sin mostrarlos (J4) */
  claveDocumento: string;
}

export interface TiqueteFuerzaMayor {
  idTiquete: string;
  clase: ClaseVuelo;
  /** Dígitos enteros (DAT-3) */
  precioPagado: string;
  /** Últimos 4 dígitos de la tarjeta del PAGO de la cadena; null si no se halla */
  tarjetaUltimos4: string | null;
  viajero: ViajeroFuerzaMayor;
}

export interface ReservaFuerzaMayor {
  idReserva: string;
  codigoReserva: string;
  idCliente: string;
  /** «Nombres Apellidos» */
  comprador: string;
  incluyeMenor: boolean;
  tiquetes: TiqueteFuerzaMayor[];
}

export interface CandidatoFuerzaMayor {
  codigo: number;
  origen: string;
  destino: string;
  tipo: TipoVuelo;
  salida: HoraVuelo;
  accion: AccionCandidato;
  cupos: Record<ClaseVuelo, number>;
}

/** Lo que un comprador ya tiene en un vuelo candidato (RF-20). */
export interface OcupacionFuerzaMayor {
  idCliente: string;
  codigoVuelo: number;
  tiquetesPagados: number;
}

/**
 * Documentos con un tiquete activo (RESERVADA vigente o PAGADA) en un vuelo candidato, de cualquier
 * cliente (RF-26, J4). Son claves de comparación, no documentos.
 */
export interface DocumentosActivosFuerzaMayor {
  codigoVuelo: number;
  claves: string[];
}

/** `GET /api/admin/vuelos/:codigo/fuerza-mayor`. */
export interface PantallaFuerzaMayor {
  vuelo: {
    codigo: number;
    origen: string;
    destino: string;
    tipo: TipoVuelo;
    salida: HoraVuelo;
    estado: EstadoVuelo;
    version: number;
  };
  conteos: {
    tiquetesPagados: number;
    economica: number;
    primera: number;
    reservasConPagados: number;
    reservasSinPagar: number;
  };
  reservas: ReservaFuerzaMayor[];
  candidatos: CandidatoFuerzaMayor[];
  ocupacion: OcupacionFuerzaMayor[];
  documentosActivos: DocumentosActivosFuerzaMayor[];
}

/** Una resolución del cuerpo de `POST /api/admin/vuelos/:codigo/fuerza-mayor`. */
export interface ResolucionEnvio {
  idTiquete: string;
  tipo: TipoSolucion;
  /** Obligatorio salvo en REINTEGRAR, donde no se envía */
  codigoVueloNuevo?: number;
}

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
