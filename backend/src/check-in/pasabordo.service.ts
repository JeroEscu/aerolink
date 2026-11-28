import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { readFileSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import { toBuffer as qrComoPng } from 'qrcode';
import { DataSource, EntityManager } from 'typeorm';
import { RUTA_LOGO } from '../almacenamiento/imagenes-predeterminadas';
import { Clase } from '../common/enums/clase.enum';
import { TipoDocumento } from '../common/enums/tipo-documento.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { HoraVuelo, horaVuelo } from '../vuelos/dominio/hora-vuelo';
import { EMBARQUE_ANTES_MIN } from './constantes-check-in';
import { etiquetaSilla } from './dominio/cabina';
import { horaEmbarque } from './dominio/embarque';

/** Datos que lleva un pasabordo (CK8). Nunca se guarda: se genera cada vez (DB3). */
export interface DatosPasabordo {
  idTiquete: string;
  idReserva: string;
  codigoReserva: string;
  pasajero: string;
  tipoDocumento: string;
  documento: string;
  codigoVuelo: number;
  tipoVuelo: TipoVuelo;
  origen: string;
  destino: string;
  salida: HoraVuelo;
  clase: Clase;
  /** Fila y letra, «14C». */
  silla: string;
  horaEmbarque: HoraVuelo;
  /** Contenido del QR: token aleatorio y opaco, sin datos personales (CK8). */
  codigoQr: string;
  /** Dirección escrita en el check-in; no va en el PDF. */
  correoPasabordo: string;
}

/** Un par «etiqueta: valor» del pasabordo, en el orden en que se dibuja. */
export interface CampoPasabordo {
  etiqueta: string;
  valor: string;
}

interface FilaPasabordo {
  id_tiquete: string;
  id_reserva: string;
  codigo_reserva: string;
  nombres: string;
  apellidos: string;
  tipo_documento: string;
  documento: string;
  codigo_vuelo: number;
  tipo: TipoVuelo;
  salida: Date;
  clase: Clase;
  numero_silla: number;
  codigo_qr: string;
  correo_pasabordo: string;
  origen: string;
  zona_origen: string;
  destino: string;
}

const NOMBRE_TIPO_DOCUMENTO: Record<string, string> = {
  [TipoDocumento.CEDULA_CIUDADANIA]: 'Cédula de ciudadanía',
  [TipoDocumento.TARJETA_IDENTIDAD]: 'Tarjeta de identidad',
  [TipoDocumento.PASAPORTE]: 'Pasaporte',
  [TipoDocumento.OTRO]: 'Documento',
};

const NOMBRE_CLASE: Record<Clase, string> = {
  [Clase.ECONOMICA]: 'Económica',
  [Clase.PRIMERA]: 'Primera clase',
};

const NOMBRE_TIPO_VUELO: Record<TipoVuelo, string> = {
  [TipoVuelo.NACIONAL]: 'Nacional',
  [TipoVuelo.INTERNACIONAL]: 'Internacional',
};

// Paleta de `docs/DESIGN.md` §2.
const MARINO = '#122952';
const CIAN_ACCION = '#00708A';
const CIAN_SUAVE = '#E6F7FB';
const TEXTO_SECUNDARIO = '#5B6577';
const LINEA = '#D9E0E8';
const BLANCO = '#FFFFFF';

const ANCHO = 595.28;
const MARGEN = 50;

const lugarYHora = (h: HoraVuelo): string =>
  `${h.hora} · ${h.ciudad}, ${h.zona}`;

/** Nombre del archivo: `pasabordo-R000123-14C.pdf`. */
export function nombreArchivoPasabordo(
  datos: Pick<DatosPasabordo, 'codigoReserva' | 'silla'>,
): string {
  return `pasabordo-${datos.codigoReserva}-${datos.silla}.pdf`;
}

/**
 * Campos del pasabordo con su rótulo (CK8, RF-51): pasajero, tipo y número de
 * documento, vuelo, ruta, salida con fecha, hora y zona, clase, silla, hora de
 * embarque, puerta «Por asignar» (E2) y código de reserva.
 */
export function camposPasabordo(datos: DatosPasabordo): CampoPasabordo[] {
  return [
    { etiqueta: 'Pasajero', valor: datos.pasajero },
    {
      etiqueta: 'Documento',
      valor: `${datos.tipoDocumento} · ${datos.documento}`,
    },
    { etiqueta: 'Código de reserva', valor: datos.codigoReserva },
    { etiqueta: 'Ruta', valor: `${datos.origen} → ${datos.destino}` },
    { etiqueta: 'Fecha de salida', valor: datos.salida.fecha },
    { etiqueta: 'Hora de salida', valor: lugarYHora(datos.salida) },
    { etiqueta: 'Vuelo', valor: String(datos.codigoVuelo) },
    { etiqueta: 'Clase', valor: NOMBRE_CLASE[datos.clase] },
    { etiqueta: 'Hora de embarque', valor: lugarYHora(datos.horaEmbarque) },
    { etiqueta: 'Puerta de embarque', valor: 'Por asignar' },
    { etiqueta: 'Silla', valor: datos.silla },
  ];
}

/**
 * Pasabordo en PDF (CK8, CK9, RF-51): A4 vertical, una página, con logotipo,
 * datos del viaje y un QR con `codigo_qr`. Helvetica estándar (cubre tildes y
 * ñ). Sin código de barras. Se genera cada vez que se pide (DB3).
 */
@Injectable()
export class PasabordoService {
  private readonly logger = new Logger(PasabordoService.name);
  private logo: Buffer | null | undefined;
  /** Se puede cambiar en las pruebas para simular que falta el archivo. */
  private rutaLogo = RUTA_LOGO;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Datos del pasabordo de un tiquete con `CHECKIN` CONFIRMADO; `null` si no lo
   * tiene (sin check-in, anulado) o no cumple los filtros. `idReserva` limita a
   * una compra (el token de check-in) e `idCliente` al comprador (K7).
   */
  async datosPasabordo(
    idTiquete: string,
    filtros: {
      idReserva?: string;
      idCliente?: string;
      manager?: EntityManager;
    } = {},
  ): Promise<DatosPasabordo | null> {
    const manager = filtros.manager ?? this.dataSource.manager;
    const filas: FilaPasabordo[] = await manager.query(
      `SELECT t.id_tiquete, r.id_reserva, r.codigo_reserva, vj.nombres, vj.apellidos,
              vj.tipo_documento, vj.documento, v.codigo_vuelo, v.tipo, v.salida,
              t.clase, s.numero AS numero_silla, c.codigo_qr, c.correo_pasabordo,
              o.nombre AS origen, o.zona_horaria AS zona_origen, d.nombre AS destino
       FROM tiquete t
       JOIN checkin c ON c.id_tiquete = t.id_tiquete AND c.estado = 'CONFIRMADO'
       JOIN silla s ON s.id_silla = t.id_silla
       JOIN reserva r ON r.id_reserva = t.id_reserva
       JOIN viajero vj ON vj.id_viajero = t.id_viajero
       JOIN vuelo v ON v.codigo_vuelo = r.codigo_vuelo
       JOIN ciudad o ON o.id_ciudad = v.id_ciudad_origen
       JOIN ciudad d ON d.id_ciudad = v.id_ciudad_destino
       WHERE t.id_tiquete = $1
         AND ($2::uuid IS NULL OR r.id_reserva = $2)
         AND ($3::uuid IS NULL OR r.id_cliente = $3)`,
      [idTiquete, filtros.idReserva ?? null, filtros.idCliente ?? null],
    );
    if (filas.length === 0) {
      return null;
    }
    const f = filas[0];
    const salida = new Date(f.salida);
    return {
      idTiquete: f.id_tiquete,
      idReserva: f.id_reserva,
      codigoReserva: f.codigo_reserva,
      pasajero: `${f.nombres} ${f.apellidos}`,
      tipoDocumento: NOMBRE_TIPO_DOCUMENTO[f.tipo_documento] ?? 'Documento',
      documento: f.documento,
      codigoVuelo: f.codigo_vuelo,
      tipoVuelo: f.tipo,
      origen: f.origen,
      destino: f.destino,
      salida: horaVuelo(salida, f.zona_origen, f.origen),
      clase: f.clase,
      silla: etiquetaSilla(f.tipo, f.numero_silla),
      horaEmbarque: horaVuelo(
        horaEmbarque(salida, f.tipo),
        f.zona_origen,
        f.origen,
      ),
      codigoQr: f.codigo_qr,
      correoPasabordo: f.correo_pasabordo,
    };
  }

  /** PDF del pasabordo en memoria. */
  async generarPdf(datos: DatosPasabordo): Promise<Buffer> {
    const qr = await qrComoPng(datos.codigoQr, {
      errorCorrectionLevel: 'M',
      margin: 1,
      scale: 8,
      type: 'png',
    });
    const logo = this.leerLogo();
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      info: { Title: `Pasabordo ${datos.codigoReserva} ${datos.silla}` },
    });
    const trozos: Buffer[] = [];
    const terminado = new Promise<Buffer>((resolver, rechazar) => {
      doc.on('data', (t: Buffer) => trozos.push(t));
      doc.on('end', () => resolver(Buffer.concat(trozos)));
      doc.on('error', rechazar);
    });
    this.dibujar(doc, datos, qr, logo);
    doc.end();
    return terminado;
  }

  /** El logotipo se lee una vez por proceso; si falta, el PDF sale solo con el texto y se avisa. */
  private leerLogo(): Buffer | null {
    if (this.logo === undefined) {
      try {
        this.logo = readFileSync(this.rutaLogo);
      } catch {
        this.logger.warn(
          'No se encontró el logotipo del pasabordo; se genera solo con el texto.',
        );
        this.logo = null;
      }
    }
    return this.logo;
  }

  private dibujar(
    doc: PDFKit.PDFDocument,
    datos: DatosPasabordo,
    qr: Buffer,
    logo: Buffer | null,
  ): void {
    const ancho = ANCHO - 2 * MARGEN;
    const mitad = MARGEN + ancho / 2 + 10;

    // Cabecera marino con el logotipo, «Aerolink» y el título.
    doc.rect(0, 0, ANCHO, 130).fill(MARINO);
    let xTexto = MARGEN;
    if (logo) {
      doc.roundedRect(MARGEN, 32, 62, 62, 12).fill(BLANCO);
      doc.image(logo, MARGEN + 6, 38, { fit: [50, 50], align: 'center' });
      xTexto = MARGEN + 76;
    }
    doc.fillColor(BLANCO).font('Helvetica-Bold').fontSize(20);
    doc.text('Aerolink', xTexto, 52, { lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(28);
    doc.text('Pasabordo', MARGEN, 38, { width: ancho, align: 'right' });
    doc.font('Helvetica').fontSize(11);
    doc.text(
      `Vuelo ${datos.codigoVuelo} · ${NOMBRE_TIPO_VUELO[datos.tipoVuelo]}`,
      MARGEN,
      76,
      { width: ancho, align: 'right' },
    );

    // Tarjeta del pasajero.
    doc.roundedRect(MARGEN, 160, ancho, 112, 12).lineWidth(1).stroke(LINEA);
    this.par(doc, 'Pasajero', datos.pasajero, MARGEN + 20, 174, 20, ancho - 40);
    this.par(
      doc,
      'Documento',
      `${datos.tipoDocumento} · ${datos.documento}`,
      MARGEN + 20,
      218,
      12,
      ancho / 2 - 30,
    );
    this.par(
      doc,
      'Código de reserva',
      datos.codigoReserva,
      mitad,
      218,
      12,
      ancho / 2 - 30,
    );

    // Ruta, con la flecha dibujada (la fuente estándar no trae «→»).
    doc.fillColor(MARINO).font('Helvetica-Bold').fontSize(30);
    doc.text(datos.origen, MARGEN, 296, { lineBreak: false });
    const finOrigen = MARGEN + doc.widthOfString(datos.origen);
    doc
      .lineWidth(2)
      .strokeColor(CIAN_ACCION)
      .moveTo(finOrigen + 14, 313)
      .lineTo(finOrigen + 38, 313)
      .stroke();
    doc
      .fillColor(CIAN_ACCION)
      .moveTo(finOrigen + 42, 313)
      .lineTo(finOrigen + 34, 308)
      .lineTo(finOrigen + 34, 318)
      .fill();
    doc.fillColor(MARINO).font('Helvetica-Bold').fontSize(30);
    doc.text(datos.destino, finOrigen + 56, 296, { lineBreak: false });

    // Cuadrícula de dos columnas.
    const col = ancho / 2 - 10;
    this.par(doc, 'Fecha de salida', datos.salida.fecha, MARGEN, 350, 13, col);
    this.par(
      doc,
      'Hora de salida',
      lugarYHora(datos.salida),
      mitad,
      350,
      13,
      col,
    );
    this.par(doc, 'Vuelo', String(datos.codigoVuelo), MARGEN, 394, 13, col);
    this.par(doc, 'Clase', NOMBRE_CLASE[datos.clase], mitad, 394, 13, col);
    this.par(
      doc,
      'Hora de embarque',
      lugarYHora(datos.horaEmbarque),
      MARGEN,
      438,
      13,
      col,
    );
    this.par(doc, 'Puerta de embarque', 'Por asignar', mitad, 438, 13, col);

    // Silla.
    const [, fila, letra] = /^(\d+)([A-Z])$/.exec(datos.silla) ?? [
      '',
      datos.silla,
      '',
    ];
    doc.roundedRect(MARGEN, 490, ancho, 82, 12).fill(CIAN_SUAVE);
    this.par(doc, 'Fila', fila, MARGEN + 26, 506, 24, 120);
    this.par(doc, 'Letra', letra, MARGEN + 26 + ancho / 3, 506, 24, 120);
    this.par(
      doc,
      'Silla',
      datos.silla,
      MARGEN + 26 + (2 * ancho) / 3,
      506,
      24,
      120,
    );

    // Corte y QR.
    doc
      .lineWidth(1)
      .strokeColor(LINEA)
      .dash(4, { space: 4 })
      .moveTo(MARGEN, 596)
      .lineTo(ANCHO - MARGEN, 596)
      .stroke()
      .undash();
    doc.image(qr, MARGEN, 620, { width: 160, height: 160 });
    doc.fillColor(MARINO).font('Helvetica-Bold').fontSize(12);
    doc.text('Presenta este código QR al abordar.', MARGEN + 190, 650, {
      width: ancho - 190,
    });
    doc.fillColor(TEXTO_SECUNDARIO).font('Helvetica').fontSize(11);
    doc.text(
      `Llega con tiempo: el abordaje empieza ${EMBARQUE_ANTES_MIN[TipoVuelo.NACIONAL]} minutos antes de la salida en vuelos nacionales y ${EMBARQUE_ANTES_MIN[TipoVuelo.INTERNACIONAL]} minutos antes en vuelos internacionales.`,
      MARGEN + 190,
      668,
      { width: ancho - 190 },
    );
    doc.text('Lleva el mismo documento que registraste.', MARGEN + 190, 718, {
      width: ancho - 190,
    });

    // Pie.
    doc
      .lineWidth(1)
      .strokeColor(LINEA)
      .moveTo(MARGEN, 800)
      .lineTo(ANCHO - MARGEN, 800)
      .stroke();
    doc.fillColor(TEXTO_SECUNDARIO).font('Helvetica').fontSize(9);
    doc.text(
      'Aerolink · Pasabordo emitido al confirmar el check-in.',
      MARGEN,
      812,
      { lineBreak: false },
    );
  }

  /** Rótulo pequeño y, debajo, el valor en negrita. */
  private par(
    doc: PDFKit.PDFDocument,
    etiqueta: string,
    valor: string,
    x: number,
    y: number,
    tamano: number,
    ancho: number,
  ): void {
    doc.fillColor(TEXTO_SECUNDARIO).font('Helvetica').fontSize(10);
    doc.text(etiqueta, x, y, { width: ancho, lineBreak: false });
    doc.fillColor(MARINO).font('Helvetica-Bold').fontSize(tamano);
    doc.text(valor, x, y + 15, { width: ancho });
  }
}
