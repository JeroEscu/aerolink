import { LineaPanel } from '../../compartido/panel-tu-viaje/panel-tu-viaje';
import { Cotizacion, TEXTO_CLASE } from '../../core/modelos/reserva';

/** Etiqueta de cada vuelo en el panel y en los títulos: el primero es la ida. */
export function etiquetaDeVuelo(indice: number): string {
  return indice === 0 ? 'Vuelo de ida' : 'Vuelo de regreso';
}

/** Filas de «Tu viaje» a partir de la cotización. */
export function lineasDeCotizacion(c: Cotizacion, pasajeros: number): LineaPanel[] {
  return c.vuelos.map((v, i) => ({
    titulo: `${etiquetaDeVuelo(i)} · ${v.codigo}`,
    detalle: `${v.origen} → ${v.destino} · ${TEXTO_CLASE[v.clase]}`,
    pasajeros,
    precio: v.precioTiquete,
    subtotal: v.subtotal,
  }));
}
