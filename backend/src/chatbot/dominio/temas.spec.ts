import { TipoVuelo } from '../../common/enums/tipo-vuelo.enum';
import { CIFRAS_CHATBOT } from '../constantes-chatbot';
import type { Accion, Bloque, CodigoTema } from '../dto/respuesta-chatbot.dto';
import { normalizarTexto } from './normalizar';
import {
  BOTONES_CHATBOT,
  contieneExclusion,
  FRASE_SESION,
  InterpretadorPorReglas,
  PALABRAS_EXCLUSION,
  respuestaDeBoton,
  respuestaDeTema,
  respuestaExcepcion,
  temaPrioritario,
  TEMAS,
  TEXTO_BOTON,
} from './temas';

const interprete = new InterpretadorPorReglas();
const interpretar = (frase: string) =>
  interprete.interpretar(normalizarTexto(frase));

/** Texto plano de los bloques (sin negritas), un renglón por párrafo o elemento. */
function plano(bloques: Bloque[]): string[] {
  return bloques.flatMap((b) =>
    b.tipo === 'PARRAFO'
      ? [b.partes.map((p) => p.texto).join('')]
      : b.elementos.map((e) => e.map((p) => p.texto).join('')),
  );
}

const textoDe = (bloques: Bloque[]) => plano(bloques).join('\n');
const destinos = (acciones: Accion[]) =>
  acciones.map((a) => (a.tipo === 'ENLACE' ? a.destino : a.tipo));

describe('InterpretadorPorReglas (plan 025 §5.2 y §5.3)', () => {
  it.each<[string, CodigoTema]>([
    ['hola', 'SALUDO'],
    ['¡Buenos días!', 'SALUDO'],
    ['menú', 'MENU'],
    ['¿qué puedes hacer?', 'MENU'],
    ['quiero buscar vuelos', 'BUSCAR_VUELOS'],
    ['quiero viajar', 'BUSCAR_VUELOS'],
    ['ida y vuelta', 'IDA_Y_VUELTA'],
    ['¿cuántos pasajeros puedo llevar?', 'IDA_Y_VUELTA'],
    ['quiero reservar', 'RESERVAR'],
    ['¿cómo reservo?', 'RESERVAR'],
    ['¿cómo compro un tiquete?', 'COMPRAR'],
    ['boletos', 'COMPRAR'],
    ['agregar al carrito', 'CARRITO'],
    ['mi carrito', 'CARRITO'],
    ['¿hay descuentos?', 'PROMOCIONES'],
    ['ofertas', 'PROMOCIONES'],
    ['¿Cuánto dura una reserva?', 'PLAZOS'],
    ['¿CUÁNTO dura una reserva?', 'PLAZOS'],
    ['cuanto dura una reserva', 'PLAZOS'],
    ['cierre de ventas', 'PLAZOS'],
    ['¿cómo pago?', 'PAGOS_TARJETA'],
    ['tarjeta de crédito', 'PAGOS_TARJETA'],
    ['quiero recargar', 'SALDO_RECARGAS'],
    ['billetera', 'SALDO_RECARGAS'],
    ['muchas gracias', 'GRACIAS'],
    ['chao', 'GRACIAS'],
  ])('«%s» responde %s', (frase, tema) => {
    expect(interpretar(frase)).toBe(tema);
  });

  it('cubre los 12 temas con al menos una palabra clave', () => {
    expect(TEMAS.map((t) => t.codigo)).toHaveLength(12);
    for (const tema of TEMAS) {
      expect(tema.palabras.length).toBeGreaterThan(0);
      for (const palabra of tema.palabras) {
        expect(palabra).toBe(normalizarTexto(palabra));
      }
    }
  });

  it.each([
    ['vuelo'],
    ['asdf qwerty'],
    ['¿cuál es la capital de Francia?'],
    [''],
    ['hola menu'],
    ['quiero reservar y pagar'],
    ['quiero comprar y reservar'],
  ])('«%s» no tiene ganador claro y da la excepción', (frase) => {
    expect(interpretar(frase)).toBe('FUERA_DE_ALCANCE');
  });

  it('compara por palabra completa: «pasaje» no coincide con «pasajeros»', () => {
    // «pasajeros» es de IDA_Y_VUELTA (1); «pasaje» (COMPRAR) no debe sumar.
    expect(interpretar('pasajeros')).toBe('IDA_Y_VUELTA');
    expect(interpretar('pasaje')).toBe('COMPRAR');
    expect(interpretar('pasajeross')).toBe('FUERA_DE_ALCANCE');
  });

  it('una frase vale más que una palabra suelta', () => {
    // PLAZOS: «cuanto dura» (2) contra RESERVAR: «reserva» (1).
    expect(interpretar('cuánto dura una reserva')).toBe('PLAZOS');
  });

  describe('exclusiones (8.3)', () => {
    it.each([
      ['quiero cambiar mi silla'],
      ['¿en qué silla voy en el check-in?'],
      ['¿cuánto saldo tengo?'],
      ['mis compras'],
      ['quiero escribirle a un administrador'],
      ['descargar el pasabordo'],
    ])('«%s» da la excepción aunque nombre un tema', (frase) => {
      expect(interpretar(frase)).toBe('FUERA_DE_ALCANCE');
    });

    it.each(PALABRAS_EXCLUSION.map((p) => [p]))(
      'la palabra «%s» gana a cualquier tema',
      (palabra) => {
        const temas = 'hola reservar tiquete pago plazo promocion carrito';
        expect(contieneExclusion(palabra)).toBe(true);
        expect(interprete.interpretar(`${palabra} ${temas}`)).toBe(
          'FUERA_DE_ALCANCE',
        );
        expect(interprete.interpretar(`${temas} ${palabra}`)).toBe(
          'FUERA_DE_ALCANCE',
        );
        expect(interprete.interpretar(palabra)).toBe('FUERA_DE_ALCANCE');
      },
    );

    it('no confunde palabras que solo contienen una exclusión', () => {
      expect(contieneExclusion('mensajeria')).toBe(false);
      expect(contieneExclusion('quiero reservar')).toBe(false);
    });
  });

  describe('prioridad antes de la búsqueda en texto libre', () => {
    const prioritario = (frase: string) =>
      temaPrioritario(normalizarTexto(frase));

    it.each([
      ['¿en qué silla voy en el check-in?'],
      ['vuelos de Pereira a Madrid y mi silla'],
      ['quiero el pasabordo del vuelo a Cali'],
      ['mensajes de vuelos a Madrid'],
      ['hablar con un asesor sobre vuelos a Cali'],
      ['mi saldo para vuelos a Madrid'],
      ['mis compras de tiquetes a Cali'],
      ['cancelar el pasabordo'],
    ])('«%s» es excepción, no búsqueda', (frase) => {
      expect(prioritario(frase)).toBe('FUERA_DE_ALCANCE');
    });

    it.each([
      ['¿hasta cuándo puedo cancelar?'],
      ['plazo para cancelar'],
      ['cancelar mi vuelo de Pereira a Madrid'],
      ['¿cómo cancelo mi reserva?'],
      ['quiero un reembolso'],
      ['devoluciones'],
      ['anulo mi compra'],
      ['mi vuelo cancelado'],
      ['check-in y cancelar'],
    ])('«%s» es el tema de cancelaciones', (frase) => {
      expect(prioritario(frase)).toBe('CANCELACIONES');
    });

    it('«plazo para cancelar» es cancelaciones y no «Plazos»', () => {
      expect(interpretar('plazo para cancelar')).toBe('CANCELACIONES');
    });

    it.each([
      ['¿cómo hago el check-in?'],
      ['¿cuándo abre el check-in?'],
      ['¿Cuántas horas antes es el CHECK-IN?'],
      ['hacer checkin'],
      ['vuelos de Pereira a Madrid para el check-in'],
      ['check in de mi reserva'],
    ])('«%s» es el tema de check-in', (frase) => {
      expect(prioritario(frase)).toBe('CHECKIN');
      expect(interpretar(frase)).toBe('CHECKIN');
    });

    it.each([
      ['vuelos de Pereira a Madrid'],
      ['hola'],
      ['plazos'],
      ['quiero reservar un vuelo'],
      ['vuelos mañana en la tarde'],
    ])('«%s» sigue su camino', (frase) => {
      expect(prioritario(frase)).toBeUndefined();
    });
  });
});

describe('respuestas por botón (plan §5.2)', () => {
  it('los textos de los 5 botones salen como en el plan', () => {
    expect(BOTONES_CHATBOT.map((b) => TEXTO_BOTON[b])).toEqual([
      'Buscar vuelos',
      'Cómo reservar y comprar',
      'Promociones',
      'Plazos y límites',
      'Pagos',
    ]);
  });

  it('«Cómo reservar y comprar» junta los textos de reservar y comprar', () => {
    const r = respuestaDeBoton('RESERVAR_Y_COMPRAR', true);
    expect(r.bloques).toEqual([
      ...respuestaDeTema('RESERVAR', true).bloques,
      ...respuestaDeTema('COMPRAR', true).bloques,
    ]);
    expect(destinos(r.acciones)).toEqual(['MIS_VIAJES', 'VOLVER_AL_MENU']);
  });

  it('«Pagos» junta los textos de pagos y saldo, con el enlace de pagos', () => {
    const r = respuestaDeBoton('PAGOS', true);
    expect(r.bloques).toEqual([
      ...respuestaDeTema('PAGOS_TARJETA', true).bloques,
      ...respuestaDeTema('SALDO_RECARGAS', true).bloques,
    ]);
    expect(destinos(r.acciones)).toEqual(['BILLETERA', 'VOLVER_AL_MENU']);
  });

  it('«Promociones» y «Plazos y límites» responden su tema', () => {
    expect(respuestaDeBoton('PROMOCIONES', true)).toEqual(
      respuestaDeTema('PROMOCIONES', true),
    );
    expect(respuestaDeBoton('PLAZOS', true)).toEqual(
      respuestaDeTema('PLAZOS', true),
    );
    expect(respuestaDeBoton('BUSCAR_VUELOS', true)).toEqual(
      respuestaDeTema('BUSCAR_VUELOS', true),
    );
  });

  it('«Buscar vuelos» pregunta el origen y no trae acciones', () => {
    const r = respuestaDeTema('BUSCAR_VUELOS', true);
    expect(plano(r.bloques)).toEqual(['¿Desde qué ciudad sales?']);
    expect(r.acciones).toEqual([]);
  });
});

describe('«Plazos y límites» (RV18, criterio 2)', () => {
  it('informa las cifras reales de las constantes', () => {
    const r = respuestaDeTema('PLAZOS', true);
    expect(r.bloques).toHaveLength(1);
    const lista = r.bloques[0];
    expect(lista.tipo).toBe('LISTA');
    expect(lista.tipo === 'LISTA' && lista.titulo).toBe('Plazos y límites');
    expect(plano(r.bloques)).toEqual([
      'La reserva vale 24 horas, o hasta el cierre de ventas si llega antes.',
      'Las ventas cierran 1 hora antes de la salida en vuelos nacionales y 3 horas antes en internacionales.',
      'Máximo 5 tiquetes por cliente en cada vuelo.',
      'El check-in abre 24 horas antes y cierra 1 hora antes (nacional) o 3 horas antes (internacional).',
      'Una compra se puede cancelar hasta 1 hora antes de la salida.',
    ]);
  });

  it('pone en negrita las cifras', () => {
    const lista = respuestaDeTema('PLAZOS', true).bloques[0];
    if (lista.tipo !== 'LISTA') {
      throw new Error('Se esperaba una lista');
    }
    expect(lista.elementos[0]).toEqual([
      { texto: 'La reserva vale ' },
      { texto: '24 horas', negrita: true },
      { texto: ', o hasta el cierre de ventas si llega antes.' },
    ]);
  });

  it('con otras cifras el texto cambia', () => {
    const r = respuestaDeTema('PLAZOS', true, {
      ...CIFRAS_CHATBOT,
      horasVigenciaReserva: 48,
      horasCancelacionCompra: 2,
      visibilidadHoras: {
        [TipoVuelo.NACIONAL]: 2,
        [TipoVuelo.INTERNACIONAL]: 4,
      },
      aperturaCheckinHoras: 12,
      maxTiquetesPorClienteYVuelo: 3,
    });
    expect(plano(r.bloques)).toEqual([
      'La reserva vale 48 horas, o hasta el cierre de ventas si llega antes.',
      'Las ventas cierran 2 horas antes de la salida en vuelos nacionales y 4 horas antes en internacionales.',
      'Máximo 3 tiquetes por cliente en cada vuelo.',
      'El check-in abre 12 horas antes y cierra 2 horas antes (nacional) o 4 horas antes (internacional).',
      'Una compra se puede cancelar hasta 2 horas antes de la salida.',
    ]);
  });

  it('usa el singular con una sola unidad', () => {
    const texto = textoDe(
      respuestaDeTema('PLAZOS', true, {
        ...CIFRAS_CHATBOT,
        horasVigenciaReserva: 1,
        maxTiquetesPorClienteYVuelo: 1,
      }).bloques,
    );
    expect(texto).toContain('La reserva vale 1 hora,');
    expect(texto).toContain('Máximo 1 tiquete por cliente');
  });
});

describe('cifras de los demás temas salen de las constantes', () => {
  const otras = {
    ...CIFRAS_CHATBOT,
    horasVigenciaReserva: 36,
    maxPasajeros: 4,
    maxItemsCarrito: 8,
    maxTarjetasVigentes: 3,
    recargaMinima: 20_000,
    recargaMaxima: 40_000_000,
    saldoMaximo: 900_000_000,
  };

  it('con las cifras reales', () => {
    expect(textoDe(respuestaDeTema('IDA_Y_VUELTA', true).bloques)).toContain(
      'hasta 5 pasajeros',
    );
    expect(textoDe(respuestaDeTema('RESERVAR', true).bloques)).toContain(
      'tus cupos 24 horas, o hasta el cierre de ventas',
    );
    expect(textoDe(respuestaDeTema('CARRITO', true).bloques)).toContain(
      'hasta 10 vuelos',
    );
    expect(textoDe(respuestaDeTema('PAGOS_TARJETA', true).bloques)).toContain(
      '(hasta 5 vigentes)',
    );
    const saldo = textoDe(respuestaDeTema('SALDO_RECARGAS', true).bloques);
    expect(saldo).toContain('montos de $10.000 a $50.000.000 por recarga');
    expect(saldo).toContain('hasta un saldo de $999.999.999');
  });

  it('con otras cifras', () => {
    expect(
      textoDe(respuestaDeTema('IDA_Y_VUELTA', true, otras).bloques),
    ).toContain('hasta 4 pasajeros');
    expect(textoDe(respuestaDeTema('RESERVAR', true, otras).bloques)).toContain(
      'tus cupos 36 horas',
    );
    expect(textoDe(respuestaDeTema('CARRITO', true, otras).bloques)).toContain(
      'hasta 8 vuelos',
    );
    expect(
      textoDe(respuestaDeTema('PAGOS_TARJETA', true, otras).bloques),
    ).toContain('(hasta 3 vigentes)');
    const saldo = textoDe(
      respuestaDeTema('SALDO_RECARGAS', true, otras).bloques,
    );
    expect(saldo).toContain('montos de $20.000 a $40.000.000 por recarga');
    expect(saldo).toContain('hasta un saldo de $900.000.000');
  });
});

describe('enlaces y variantes por rol (8.7, plan §5.4)', () => {
  it('el cliente recibe el enlace de cada tema', () => {
    const esperado: Record<CodigoTema, string[]> = {
      SALUDO: ['MENU'],
      MENU: ['MENU'],
      BUSCAR_VUELOS: [],
      IDA_Y_VUELTA: ['BUSCAR_VUELOS', 'VOLVER_AL_MENU'],
      RESERVAR: ['MIS_VIAJES', 'VOLVER_AL_MENU'],
      COMPRAR: ['BUSCAR_VUELOS', 'VOLVER_AL_MENU'],
      CARRITO: ['CARRITO', 'VOLVER_AL_MENU'],
      PROMOCIONES: ['PROMOCIONES', 'VOLVER_AL_MENU'],
      PLAZOS: ['MIS_VIAJES', 'VOLVER_AL_MENU'],
      PAGOS_TARJETA: ['BILLETERA', 'VOLVER_AL_MENU'],
      SALDO_RECARGAS: ['BILLETERA', 'VOLVER_AL_MENU'],
      GRACIAS: ['VOLVER_AL_MENU'],
      CHECKIN: ['CHECK_IN', 'MIS_VIAJES', 'VOLVER_AL_MENU'],
      CANCELACIONES: ['MIS_VIAJES', 'VOLVER_AL_MENU'],
    };
    for (const codigo of Object.keys(esperado) as CodigoTema[]) {
      expect(destinos(respuestaDeTema(codigo, true).acciones)).toEqual(
        esperado[codigo],
      );
    }
  });

  it('el visitante recibe los enlaces de sesión en carrito, pagos y saldo, con la frase final', () => {
    for (const tema of [
      'CARRITO',
      'PAGOS_TARJETA',
      'SALDO_RECARGAS',
    ] as const) {
      const cliente = respuestaDeTema(tema, true);
      const visitante = respuestaDeTema(tema, false);
      expect(destinos(visitante.acciones)).toEqual([
        'INICIAR_SESION',
        'REGISTRARSE',
        'VOLVER_AL_MENU',
      ]);
      expect(plano(visitante.bloques)).toEqual([
        ...plano(cliente.bloques),
        FRASE_SESION,
      ]);
    }
    expect(FRASE_SESION).toBe('Para verlo, inicia sesión o regístrate.');
  });

  it('el visitante va a Buscar vuelos en Reservar y Plazos, sin frase de sesión', () => {
    for (const tema of ['RESERVAR', 'PLAZOS'] as const) {
      const cliente = respuestaDeTema(tema, true);
      const visitante = respuestaDeTema(tema, false);
      expect(destinos(visitante.acciones)).toEqual([
        'BUSCAR_VUELOS',
        'VOLVER_AL_MENU',
      ]);
      expect(visitante.bloques).toEqual(cliente.bloques);
    }
  });

  it('en los botones combinados la frase de sesión va una sola vez, al final', () => {
    const r = respuestaDeBoton('PAGOS', false);
    const renglones = plano(r.bloques);
    expect(renglones.filter((t) => t === FRASE_SESION)).toHaveLength(1);
    expect(renglones[renglones.length - 1]).toBe(FRASE_SESION);
    expect(destinos(r.acciones)).toEqual([
      'INICIAR_SESION',
      'REGISTRARSE',
      'VOLVER_AL_MENU',
    ]);
    expect(
      destinos(respuestaDeBoton('RESERVAR_Y_COMPRAR', false).acciones),
    ).toEqual(['BUSCAR_VUELOS', 'VOLVER_AL_MENU']);
  });

  it('el saludo y el menú terminan con los 5 botones del menú', () => {
    expect(plano(respuestaDeTema('SALUDO', true).bloques)).toEqual([
      '¡Hola! ¿Con qué te ayudo?',
    ]);
    expect(plano(respuestaDeTema('MENU', true).bloques)).toEqual([
      'Puedo ayudarte con: Buscar vuelos, Cómo reservar y comprar, Promociones, Plazos y límites y Pagos.',
      'También te explico el check-in y las cancelaciones.',
    ]);
  });
});

describe('excepción (8.4, plan §5.4)', () => {
  const lista =
    'Eso no lo puedo hacer. Puedo ayudarte con: Buscar vuelos, Cómo reservar y comprar, Promociones, Plazos y límites y Pagos.';

  it('al cliente le recomienda la burbuja de mensajes y solo trae «Volver al menú»', () => {
    const r = respuestaExcepcion(true);
    expect(plano(r.bloques)).toEqual([
      lista,
      'Para lo demás, escríbele a un administrador con la burbuja de mensajes.',
      'También te explico el check-in y las cancelaciones.',
    ]);
    expect(r.acciones).toEqual([{ tipo: 'VOLVER_AL_MENU' }]);
  });

  it('al visitante le recomienda iniciar sesión o registrarse, con sus acciones', () => {
    const r = respuestaExcepcion(false);
    expect(plano(r.bloques)).toEqual([
      lista,
      'Para lo demás, escríbele a un administrador. Para hacerlo, inicia sesión o regístrate.',
      'También te explico el check-in y las cancelaciones.',
    ]);
    expect(destinos(r.acciones)).toEqual([
      'INICIAR_SESION',
      'REGISTRARSE',
      'VOLVER_AL_MENU',
    ]);
  });
});

describe('formato de los textos', () => {
  it('ningún texto lleva HTML ni marcas sin resolver', () => {
    const todos: Bloque[] = [];
    for (const esCliente of [true, false]) {
      for (const tema of TEMAS) {
        todos.push(...respuestaDeTema(tema.codigo, esCliente).bloques);
      }
      for (const boton of BOTONES_CHATBOT) {
        todos.push(...respuestaDeBoton(boton, esCliente).bloques);
      }
      todos.push(...respuestaExcepcion(esCliente).bloques);
    }
    expect(todos.length).toBeGreaterThan(20);
    for (const texto of plano(todos)) {
      expect(texto).not.toMatch(/[<>]/);
      expect(texto).not.toContain('**');
      expect(texto.length).toBeGreaterThan(0);
    }
  });

  it('cada respuesta trae partes con texto no vacío y sin negrita falsa', () => {
    const bloques = respuestaDeTema('RESERVAR', true).bloques;
    for (const b of bloques) {
      if (b.tipo === 'PARRAFO') {
        for (const p of b.partes) {
          expect(p.texto).not.toBe('');
          expect(p.negrita === undefined || p.negrita === true).toBe(true);
        }
      }
    }
  });
});

describe('check-in y cancelaciones', () => {
  const otrasCifras = {
    ...CIFRAS_CHATBOT,
    horasCancelacionCompra: 2,
    visibilidadHoras: {
      [TipoVuelo.NACIONAL]: 2,
      [TipoVuelo.INTERNACIONAL]: 5,
    },
    aperturaCheckinHoras: 12,
  };

  it('check-in: texto con las cifras de las constantes', () => {
    expect(plano(respuestaDeTema('CHECKIN', true).bloques)).toEqual([
      'El check-in abre 24 horas antes de la salida y cierra 1 hora antes en vuelos nacionales y 3 horas antes en internacionales. Puedes hacerlo de dos formas: con el check-in rápido, con tu código de reserva y el documento de un viajero, sin iniciar sesión, o desde Mis viajes, con tu sesión iniciada.',
    ]);
  });

  it('check-in: con otras cifras el texto cambia', () => {
    expect(
      plano(respuestaDeTema('CHECKIN', true, otrasCifras).bloques)[0],
    ).toContain(
      'abre 12 horas antes de la salida y cierra 2 horas antes en vuelos nacionales y 5 horas antes en internacionales',
    );
  });

  it('check-in: el cliente recibe «Hacer check-in» y «Ir a Mis viajes»', () => {
    expect(destinos(respuestaDeTema('CHECKIN', true).acciones)).toEqual([
      'CHECK_IN',
      'MIS_VIAJES',
      'VOLVER_AL_MENU',
    ]);
  });

  it('check-in: el visitante recibe el check-in, la invitación a iniciar sesión y registrarse', () => {
    const r = respuestaDeTema('CHECKIN', false);
    expect(plano(r.bloques).at(-1)).toBe(
      'Para hacerlo desde Mis viajes, inicia sesión o regístrate.',
    );
    expect(destinos(r.acciones)).toEqual([
      'CHECK_IN',
      'INICIAR_SESION',
      'REGISTRARSE',
      'VOLVER_AL_MENU',
    ]);
  });

  it('cancelaciones: texto con las cifras de las constantes', () => {
    expect(plano(respuestaDeTema('CANCELACIONES', true).bloques)).toEqual([
      'Una reserva sin pagar la cancelas desde Mis viajes mientras esté vigente, sin costo. Una compra la cancelas desde Mis viajes hasta 1 hora antes de la salida: se cancela completa, con todos sus tiquetes (en ida y vuelta, cada trayecto por separado), y te devolvemos el 100 % a la tarjeta con la que pagaste. Si ya hiciste el check-in, el pasabordo queda anulado. Si la aerolínea cancela tu vuelo, eliges en Mis viajes otro vuelo o el reembolso hasta 1 hora antes de la salida (3 en internacionales); si no eliges a tiempo, te reembolsamos.',
    ]);
  });

  it('cancelaciones: con otras cifras el texto cambia', () => {
    const texto = plano(
      respuestaDeTema('CANCELACIONES', true, otrasCifras).bloques,
    )[0];
    expect(texto).toContain('hasta 2 horas antes de la salida: se cancela');
    expect(texto).toContain(
      'el reembolso hasta 2 horas antes de la salida (5 en internacionales)',
    );
  });

  it('cancelaciones: el cliente va a Mis viajes; el visitante, a iniciar sesión o registrarse', () => {
    const cliente = respuestaDeTema('CANCELACIONES', true);
    const visitante = respuestaDeTema('CANCELACIONES', false);
    expect(destinos(cliente.acciones)).toEqual([
      'MIS_VIAJES',
      'VOLVER_AL_MENU',
    ]);
    expect(plano(visitante.bloques)).toEqual([
      ...plano(cliente.bloques),
      FRASE_SESION,
    ]);
    expect(destinos(visitante.acciones)).toEqual([
      'INICIAR_SESION',
      'REGISTRARSE',
      'VOLVER_AL_MENU',
    ]);
  });

  it('«Plazos y límites» no cambia', () => {
    expect(destinos(respuestaDeBoton('PLAZOS', true).acciones)).toEqual([
      'MIS_VIAJES',
      'VOLVER_AL_MENU',
    ]);
  });
});
