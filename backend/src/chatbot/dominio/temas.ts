import { Injectable } from '@nestjs/common';
import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { formatoPesos } from '../../finanzas/dominio/formato-pesos';
import { CIFRAS_CHATBOT, CifrasChatbot } from '../constantes-chatbot';
import type {
  Accion,
  Bloque,
  CodigoTema,
  DestinoEnlace,
  Parte,
} from '../dto/respuesta-chatbot.dto';
import type { Interpretador, ResultadoInterpretacion } from './interpretador';

/**
 * El archivo único de temas del chatbot (CB1): palabras clave, exclusiones,
 * textos y enlaces de los 12 temas (plan 025 §5). Las palabras se escriben ya
 * normalizadas (minúsculas, sin tildes ni signos). Las cifras de los textos
 * salen de `CIFRAS_CHATBOT` (RV18); una prueba puede pasar otras.
 */

export type BotonChatbot =
  'BUSCAR_VUELOS' | 'RESERVAR_Y_COMPRAR' | 'PROMOCIONES' | 'PLAZOS' | 'PAGOS';

export const BOTONES_CHATBOT: readonly BotonChatbot[] = [
  'BUSCAR_VUELOS',
  'RESERVAR_Y_COMPRAR',
  'PROMOCIONES',
  'PLAZOS',
  'PAGOS',
];

/** Texto de cada botón, tal como el usuario lo ve en la conversación (plan §5.2). */
export const TEXTO_BOTON: Record<BotonChatbot, string> = {
  BUSCAR_VUELOS: 'Buscar vuelos',
  RESERVAR_Y_COMPRAR: 'Cómo reservar y comprar',
  PROMOCIONES: 'Promociones',
  PLAZOS: 'Plazos y límites',
  PAGOS: 'Pagos',
};

// ---------------------------------------------------------------------------
// Palabras clave y exclusiones
// ---------------------------------------------------------------------------

interface DefinicionTema {
  codigo: CodigoTema;
  palabras: string[];
}

/** Una palabra suelta vale 1 y una frase de dos o más palabras vale 2. */
export const TEMAS: readonly DefinicionTema[] = [
  {
    codigo: 'SALUDO',
    palabras: [
      'hola',
      'buenas',
      'buenos dias',
      'buenas tardes',
      'buenas noches',
      'saludos',
      'hey',
    ],
  },
  {
    codigo: 'MENU',
    palabras: [
      'menu',
      'ayuda',
      'opciones',
      'que puedes hacer',
      'en que me ayudas',
      'que sabes',
    ],
  },
  {
    codigo: 'BUSCAR_VUELOS',
    palabras: [
      'buscar',
      'busco',
      'busqueda',
      'buscar vuelos',
      'encontrar vuelos',
      'hay vuelos',
      'vuelos disponibles',
      'quiero viajar',
    ],
  },
  {
    codigo: 'IDA_Y_VUELTA',
    palabras: [
      'ida y vuelta',
      'regreso',
      'vuelta',
      'solo ida',
      'pasajeros',
      'viajeros',
      'cuantas personas',
      'acompanantes',
    ],
  },
  {
    codigo: 'RESERVAR',
    palabras: [
      'reservar',
      'reserva',
      'reservas',
      'apartar',
      'separar',
      'como reservo',
    ],
  },
  {
    codigo: 'COMPRAR',
    palabras: [
      'comprar',
      'compra',
      'compro',
      'tiquete',
      'tiquetes',
      'boleto',
      'boletos',
      'pasaje',
      'pasajes',
      'como compro',
    ],
  },
  {
    codigo: 'CARRITO',
    palabras: ['carrito', 'agregar al carrito', 'items', 'canasta'],
  },
  {
    codigo: 'PROMOCIONES',
    palabras: [
      'promocion',
      'promociones',
      'oferta',
      'ofertas',
      'descuento',
      'descuentos',
      'promo',
      'rebaja',
    ],
  },
  {
    codigo: 'PLAZOS',
    palabras: [
      'plazo',
      'plazos',
      'limite',
      'limites',
      'vence',
      'vencimiento',
      'cuanto dura',
      'cuanto tiempo',
      'hasta cuando',
      'cuantos tiquetes',
      'maximo de tiquetes',
      'cierre de ventas',
      'cuantas horas',
    ],
  },
  {
    codigo: 'PAGOS_TARJETA',
    palabras: [
      'pagar',
      'pago',
      'pagos',
      'tarjeta',
      'tarjetas',
      'credito',
      'debito',
      'medio de pago',
      'como pago',
    ],
  },
  {
    codigo: 'SALDO_RECARGAS',
    palabras: [
      'saldo',
      'recargar',
      'recarga',
      'recargas',
      'billetera',
      'fondos',
    ],
  },
  {
    codigo: 'GRACIAS',
    palabras: [
      'gracias',
      'muchas gracias',
      'chao',
      'adios',
      'hasta luego',
      'listo',
      'perfecto',
    ],
  },
];

/** Lo que el chatbot no resuelve de ninguna forma: siempre es excepción. */
const PALABRAS_SIN_RESPUESTA: readonly string[] = [
  'silla',
  'sillas',
  'asiento',
  'asientos',
  'pasabordo',
  'pase de abordar',
  'mensaje',
  'mensajes',
  'administrador',
  'asesor',
];

const PALABRAS_CANCELACION: readonly string[] = [
  'cancelar',
  'cancelo',
  'cancela',
  'cancelacion',
  'cancelaciones',
  'anular',
  'anulo',
  'reembolso',
  'reembolsos',
  'devolucion',
  'devoluciones',
  'vuelo cancelado',
];

const PALABRAS_CHECKIN: readonly string[] = ['check in', 'checkin'];

/** Consultas sobre datos de la cuenta, que el chatbot no puede ver. */
const PALABRAS_DATOS_PROPIOS: readonly string[] = [
  'mi saldo',
  'cuanto saldo tengo',
  'cuanto tengo',
  'mis compras',
  'mis reservas',
  'mi reserva',
  'estado de mi',
];

/** Lo que sigue siendo excepción: lo que no se resuelve y los datos propios. */
export const PALABRAS_EXCLUSION: readonly string[] = [
  ...PALABRAS_SIN_RESPUESTA,
  ...PALABRAS_DATOS_PROPIOS,
];

/** La frase o palabra aparece completa (separada por espacios) en el texto normalizado. */
function aparece(texto: string, frase: string): boolean {
  return ` ${texto} `.includes(` ${frase} `);
}

/** El texto normalizado menciona alguna palabra de exclusión. */
export function contieneExclusion(textoNormalizado: string): boolean {
  return PALABRAS_EXCLUSION.some((p) => aparece(textoNormalizado, p));
}

/**
 * Lo que decide antes de leer una búsqueda en texto libre, en este orden:
 * lo que no se resuelve (silla, pasabordo, mensajes, administrador, asesor)
 * da la excepción; luego gana el tema de cancelaciones, luego el de check-in
 * (aunque la frase traiga ruta o datos propios), y al final los datos propios
 * dan la excepción. Devuelve el resultado o
 * `undefined` si el texto sigue a la búsqueda y a los demás temas.
 */
export function temaPrioritario(
  textoNormalizado: string,
): ResultadoInterpretacion | undefined {
  const hay = (palabras: readonly string[]) =>
    palabras.some((p) => aparece(textoNormalizado, p));
  if (hay(PALABRAS_SIN_RESPUESTA)) {
    return 'FUERA_DE_ALCANCE';
  }
  if (hay(PALABRAS_CANCELACION)) {
    return 'CANCELACIONES';
  }
  if (hay(PALABRAS_CHECKIN)) {
    return 'CHECKIN';
  }
  if (hay(PALABRAS_DATOS_PROPIOS)) {
    return 'FUERA_DE_ALCANCE';
  }
  return undefined;
}

/** Puntaje de cada tema con alguna coincidencia (las exclusiones no se miran aquí). */
export function puntuarTemas(
  textoNormalizado: string,
): Map<CodigoTema, number> {
  const puntajes = new Map<CodigoTema, number>();
  for (const tema of TEMAS) {
    let puntaje = 0;
    for (const palabra of tema.palabras) {
      if (aparece(textoNormalizado, palabra)) {
        puntaje += palabra.includes(' ') ? 2 : 1;
      }
    }
    if (puntaje > 0) {
      puntajes.set(tema.codigo, puntaje);
    }
  }
  return puntajes;
}

/**
 * Las exclusiones y los temas de check-in y cancelaciones ganan a cualquier otro tema; luego gana el
 * único tema con el puntaje máximo. Un empate o un puntaje 0 es excepción.
 */
@Injectable()
export class InterpretadorPorReglas implements Interpretador {
  interpretar(textoNormalizado: string): ResultadoInterpretacion {
    const prioritario = temaPrioritario(textoNormalizado);
    if (prioritario) {
      return prioritario;
    }
    const puntajes = puntuarTemas(textoNormalizado);
    const maximo = Math.max(0, ...puntajes.values());
    if (maximo < 1) {
      return 'FUERA_DE_ALCANCE';
    }
    const ganadores = [...puntajes].filter(([, p]) => p === maximo);
    return ganadores.length === 1 ? ganadores[0][0] : 'FUERA_DE_ALCANCE';
  }
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

/** Partes de un texto con `**negrita**`. Solo para textos del programador, nunca del usuario. */
export function partes(texto: string): Parte[] {
  return texto
    .split('**')
    .map((trozo, i): Parte =>
      i % 2 === 1 ? { texto: trozo, negrita: true } : { texto: trozo },
    )
    .filter((p) => p.texto.length > 0);
}

export function parrafo(texto: string): Bloque {
  return { tipo: 'PARRAFO', partes: partes(texto) };
}

const horas = (n: number): string => (n === 1 ? '1 hora' : `${n} horas`);
const tiquetes = (n: number): string =>
  n === 1 ? '1 tiquete' : `${n} tiquetes`;
const pesos = (n: number): string => `$${formatoPesos(n)}`;

export const TEXTO_TEMAS_DEL_MENU =
  '**Buscar vuelos**, **Cómo reservar y comprar**, **Promociones**, **Plazos y límites** y **Pagos**';

/** Lo que el chatbot explica además de los botones del menú. */
export const TEXTO_TAMBIEN_EXPLICO =
  'También te explico el **check-in** y las **cancelaciones**.';

export const FRASE_SESION = 'Para verlo, inicia sesión o regístrate.';

/** Textos de un tema con las cifras indicadas. */
function textoTema(codigo: CodigoTema, c: CifrasChatbot): Bloque[] {
  const nacional = c.visibilidadHoras[TipoVuelo.NACIONAL];
  const internacional = c.visibilidadHoras[TipoVuelo.INTERNACIONAL];
  switch (codigo) {
    case 'SALUDO':
      return [parrafo('¡Hola! ¿Con qué te ayudo?')];
    case 'MENU':
      return [
        parrafo(`Puedo ayudarte con: ${TEXTO_TEMAS_DEL_MENU}.`),
        parrafo(TEXTO_TAMBIEN_EXPLICO),
      ];
    case 'BUSCAR_VUELOS':
      return [parrafo('¿Desde qué ciudad sales?')];
    case 'IDA_Y_VUELTA':
      return [
        parrafo(
          `En **Buscar vuelos** eliges **Solo ida** o **Ida y vuelta** y hasta **${c.maxPasajeros} pasajeros**. En ida y vuelta, cada trayecto queda como una reserva aparte, con su propio código, y se paga por separado.`,
        ),
      ];
    case 'RESERVAR':
      return [
        parrafo(
          `Para reservar, busca tu vuelo, elige la clase y pulsa **Reservar**. Necesitas iniciar sesión y escribir los datos de cada viajero; al menos uno debe ser mayor de edad. La reserva guarda tus cupos **${horas(c.horasVigenciaReserva)}**, o hasta el cierre de ventas si llega antes, con el precio de ese momento. La pagas desde **Mis viajes**.`,
        ),
      ];
    case 'COMPRAR':
      return [
        parrafo(
          'Para comprar, desde el resumen del viaje agrega el vuelo al carrito o paga de una vez. Pagas con una tarjeta de tu billetera, en un solo pago y sin cargos extra. Recibes el código de reserva por correo, y el asiento lo eliges en el check-in.',
        ),
      ];
    case 'CARRITO':
      return [
        parrafo(
          `En el carrito juntas hasta **${c.maxItemsCarrito} vuelos** y los pagas juntos con una sola tarjeta. Los vuelos del carrito no vencen, pero el precio se recalcula al abrirlo y al pagar: si cambió, te pedimos confirmar el nuevo total. Puedes desmarcar los que no quieras pagar todavía.`,
        ),
      ];
    case 'PROMOCIONES':
      return [
        parrafo(
          'Cuando un vuelo tiene promoción, el precio ya aparece con el descuento en la búsqueda, en la ficha y en las noticias. Si hay varias, se aplica la de mayor porcentaje, sin sumarlas. Una reserva conserva el precio con el que la hiciste. Las ves todas en **Noticias**, con el filtro **Promociones**.',
        ),
      ];
    case 'PLAZOS':
      return [
        {
          tipo: 'LISTA',
          titulo: 'Plazos y límites',
          elementos: [
            partes(
              `La reserva vale **${horas(c.horasVigenciaReserva)}**, o hasta el cierre de ventas si llega antes.`,
            ),
            partes(
              `Las ventas cierran **${horas(nacional)} antes** de la salida en vuelos nacionales y **${horas(internacional)} antes** en internacionales.`,
            ),
            partes(
              `Máximo **${tiquetes(c.maxTiquetesPorClienteYVuelo)}** por cliente en cada vuelo.`,
            ),
            partes(
              `El check-in abre **${horas(c.aperturaCheckinHoras)} antes** y cierra **${horas(nacional)} antes** (nacional) o **${horas(internacional)} antes** (internacional).`,
            ),
            partes(
              `Una compra se puede cancelar hasta **${horas(c.horasCancelacionCompra)} antes** de la salida.`,
            ),
          ],
        },
      ];
    case 'PAGOS_TARJETA':
      return [
        parrafo(
          `Pagas con las tarjetas de tu billetera, de crédito o débito (hasta **${c.maxTarjetasVigentes}** vigentes). Todo el pago sale de una sola tarjeta, que debe tener saldo suficiente: si falta, te decimos cuánto y puedes recargarla. No hay cargos extra.`,
        ),
      ];
    case 'SALDO_RECARGAS':
      return [
        parrafo(
          `Cada tarjeta tiene su propio saldo. Lo recargas desde la billetera con montos de **${pesos(c.recargaMinima)}** a **${pesos(c.recargaMaxima)}** por recarga, hasta un saldo de **${pesos(c.saldoMaximo)}**. Si cancelas una compra, el dinero vuelve a la tarjeta con la que pagaste. Los menores de edad no registran tarjetas ni recargan. Yo no veo tu saldo: lo consultas en tu billetera.`,
        ),
      ];
    case 'GRACIAS':
      return [parrafo('¡Con gusto! Si tienes otra duda, aquí estoy.')];
    case 'CHECKIN':
      return [
        parrafo(
          `El check-in abre **${horas(c.aperturaCheckinHoras)} antes** de la salida y cierra **${horas(nacional)} antes** en vuelos nacionales y **${horas(internacional)} antes** en internacionales. Puedes hacerlo de dos formas: con el **check-in rápido**, con tu código de reserva y el documento de un viajero, sin iniciar sesión, o desde **Mis viajes**, con tu sesión iniciada.`,
        ),
      ];
    case 'CANCELACIONES':
      return [
        parrafo(
          `Una **reserva sin pagar** la cancelas desde **Mis viajes** mientras esté vigente, sin costo. Una **compra** la cancelas desde **Mis viajes** hasta **${horas(c.horasCancelacionCompra)} antes** de la salida: se cancela completa, con todos sus tiquetes (en ida y vuelta, cada trayecto por separado), y te devolvemos el **100 %** a la tarjeta con la que pagaste. Si ya hiciste el check-in, el pasabordo queda anulado. Si la aerolínea cancela tu vuelo, eliges en **Mis viajes** otro vuelo o el reembolso hasta ${horas(nacional)} antes de la salida (${internacional} en internacionales); si no eliges a tiempo, te reembolsamos.`,
        ),
      ];
  }
}

// ---------------------------------------------------------------------------
// Enlaces (8.7) y respuestas
// ---------------------------------------------------------------------------

/** Enlace de un tema: un destino, `SESION` (página que exige sesión) o ninguno. */
type EnlaceTema = DestinoEnlace | 'SESION' | null;

function enlaceTema(codigo: CodigoTema, esCliente: boolean): EnlaceTema {
  switch (codigo) {
    case 'IDA_Y_VUELTA':
    case 'COMPRAR':
      return 'BUSCAR_VUELOS';
    case 'RESERVAR':
    case 'PLAZOS':
      return esCliente ? 'MIS_VIAJES' : 'BUSCAR_VUELOS';
    case 'CANCELACIONES':
      return esCliente ? 'MIS_VIAJES' : 'SESION';
    case 'CARRITO':
      return esCliente ? 'CARRITO' : 'SESION';
    case 'PROMOCIONES':
      return 'PROMOCIONES';
    case 'PAGOS_TARJETA':
    case 'SALDO_RECARGAS':
      return esCliente ? 'BILLETERA' : 'SESION';
    default:
      return null;
  }
}

const ACCIONES_SESION: Accion[] = [
  { tipo: 'ENLACE', destino: 'INICIAR_SESION' },
  { tipo: 'ENLACE', destino: 'REGISTRARSE' },
];

const VOLVER: Accion[] = [{ tipo: 'VOLVER_AL_MENU' }];

export interface RespuestaDeTema {
  bloques: Bloque[];
  acciones: Accion[];
}

function armar(
  bloques: Bloque[],
  enlace: EnlaceTema,
  cierre: Accion[],
): RespuestaDeTema {
  const acciones: Accion[] = [];
  if (enlace === 'SESION') {
    bloques.push(parrafo(FRASE_SESION));
    acciones.push(...ACCIONES_SESION);
  } else if (enlace) {
    acciones.push({ tipo: 'ENLACE', destino: enlace });
  }
  acciones.push(...cierre);
  return { bloques, acciones };
}

/**
 * Check-in: «Hacer check-in» (el rápido no pide sesión) y, al cliente, «Ir a
 * Mis viajes»; el visitante recibe la invitación a iniciar sesión o registrarse.
 */
function respuestaCheckin(
  bloques: Bloque[],
  esCliente: boolean,
): RespuestaDeTema {
  const hacer: Accion = { tipo: 'ENLACE', destino: 'CHECK_IN' };
  if (esCliente) {
    return {
      bloques,
      acciones: [hacer, { tipo: 'ENLACE', destino: 'MIS_VIAJES' }, ...VOLVER],
    };
  }
  bloques.push(
    parrafo('Para hacerlo desde Mis viajes, inicia sesión o regístrate.'),
  );
  return { bloques, acciones: [hacer, ...ACCIONES_SESION, ...VOLVER] };
}

/**
 * Respuesta de un tema. `BUSCAR_VUELOS` solo trae la pregunta del origen: el
 * servicio deja abierto el paso. El visitante (y todo rol que no es cliente)
 * recibe los enlaces de sesión donde la página la exige.
 */
export function respuestaDeTema(
  codigo: CodigoTema,
  esCliente: boolean,
  cifras: CifrasChatbot = CIFRAS_CHATBOT,
): RespuestaDeTema {
  const bloques = textoTema(codigo, cifras);
  if (codigo === 'BUSCAR_VUELOS') {
    return { bloques, acciones: [] };
  }
  const cierre: Accion[] =
    codigo === 'SALUDO' || codigo === 'MENU' ? [{ tipo: 'MENU' }] : VOLVER;
  if (codigo === 'CHECKIN') {
    return respuestaCheckin(bloques, esCliente);
  }
  return armar(bloques, enlaceTema(codigo, esCliente), cierre);
}

/** Tema que identifica la respuesta de cada botón. */
export const TEMA_DE_BOTON: Record<BotonChatbot, CodigoTema> = {
  BUSCAR_VUELOS: 'BUSCAR_VUELOS',
  RESERVAR_Y_COMPRAR: 'RESERVAR',
  PROMOCIONES: 'PROMOCIONES',
  PLAZOS: 'PLAZOS',
  PAGOS: 'PAGOS_TARJETA',
};

/** Respuesta de un botón del menú (CB1): «Cómo reservar y comprar» y «Pagos» juntan dos textos. */
export function respuestaDeBoton(
  boton: BotonChatbot,
  esCliente: boolean,
  cifras: CifrasChatbot = CIFRAS_CHATBOT,
): RespuestaDeTema {
  if (boton === 'RESERVAR_Y_COMPRAR') {
    return armar(
      [...textoTema('RESERVAR', cifras), ...textoTema('COMPRAR', cifras)],
      enlaceTema('RESERVAR', esCliente),
      VOLVER,
    );
  }
  if (boton === 'PAGOS') {
    return armar(
      [
        ...textoTema('PAGOS_TARJETA', cifras),
        ...textoTema('SALDO_RECARGAS', cifras),
      ],
      enlaceTema('PAGOS_TARJETA', esCliente),
      VOLVER,
    );
  }
  return respuestaDeTema(TEMA_DE_BOTON[boton], esCliente, cifras);
}

/**
 * Excepción (CU-29, 8.4): lista los temas y recomienda a un administrador; al
 * cliente por la burbuja de mensajes, al visitante iniciando sesión o
 * registrándose. Solo «Volver al menú» al final.
 */
export function respuestaExcepcion(esCliente: boolean): RespuestaDeTema {
  const bloques = [
    parrafo(
      `Eso no lo puedo hacer. Puedo ayudarte con: ${TEXTO_TEMAS_DEL_MENU}.`,
    ),
    parrafo(
      esCliente
        ? 'Para lo demás, escríbele a un administrador con la burbuja de mensajes.'
        : 'Para lo demás, escríbele a un administrador. Para hacerlo, inicia sesión o regístrate.',
    ),
    parrafo(TEXTO_TAMBIEN_EXPLICO),
  ];
  return {
    bloques,
    acciones: esCliente ? VOLVER : [...ACCIONES_SESION, ...VOLVER],
  };
}
