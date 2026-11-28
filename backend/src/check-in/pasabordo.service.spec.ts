import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { RUTA_LOGO } from '../almacenamiento/imagenes-predeterminadas';
import { Clase } from '../common/enums/clase.enum';
import { TipoVuelo } from '../common/enums/tipo-vuelo.enum';
import { HoraVuelo } from '../vuelos/dominio/hora-vuelo';
import { numeroDeEtiqueta } from './dominio/cabina';
import {
  camposPasabordo,
  DatosPasabordo,
  nombreArchivoPasabordo,
  PasabordoService,
} from './pasabordo.service';

const hora = (fecha: string, h: string, ciudad = 'Pereira'): HoraVuelo => ({
  instante: '2026-11-29T15:30:00.000Z',
  fecha,
  hora: h,
  ciudad,
  zona: 'UTC-5',
});

const DATOS: DatosPasabordo = {
  idTiquete: 'a',
  idReserva: 'b',
  codigoReserva: 'R000123',
  pasajero: 'Camila Restrepo Gil',
  tipoDocumento: 'Cédula de ciudadanía',
  documento: '1088254763',
  codigoVuelo: 1032,
  tipoVuelo: TipoVuelo.NACIONAL,
  origen: 'Pereira',
  destino: 'Bogotá',
  salida: hora('29/11/2026', '10:30'),
  clase: Clase.ECONOMICA,
  silla: '14C',
  horaEmbarque: hora('29/11/2026', '09:50'),
  codigoQr: 'Zm9vYmFyLXRva2VuLWFsZWF0b3Jpby0xMjM0NTY3OA',
  correoPasabordo: 'camila@correo.co',
};

/**
 * Texto de un PDF generado por pdfkit: inflama cada flujo y decodifica las
 * cadenas hexadecimales de los operadores de texto (Helvetica estándar, WinAnsi).
 */
function textoDelPdf(pdf: Buffer): string {
  const crudo = pdf.toString('latin1');
  const partes: string[] = [];
  for (const m of crudo.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    let contenido: string;
    try {
      contenido = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    } catch {
      continue;
    }
    for (const linea of contenido.split('\n')) {
      if (!/T[jJ]\s*$/.test(linea)) {
        continue;
      }
      const hex = [...linea.matchAll(/<([0-9a-f]+)>/gi)]
        .map((h) => Buffer.from(h[1], 'hex').toString('latin1'))
        .join('');
      partes.push(hex);
    }
  }
  return partes.join('\n');
}

const paginas = (pdf: Buffer) =>
  (pdf.toString('latin1').match(/\/Type \/Page\b(?!s)/g) ?? []).length;
const imagenes = (pdf: Buffer) =>
  (pdf.toString('latin1').match(/\/Subtype \/Image/g) ?? []).length;

// Generar un PDF dentro de Jest es lento (zlib y PNG en el entorno aislado): se reutilizan.
jest.setTimeout(120_000);

describe('PasabordoService (CK8, CK9, RF-51)', () => {
  const servicio = new PasabordoService({} as never);
  let pdf: Buffer;
  let texto: string;

  beforeAll(async () => {
    pdf = await servicio.generarPdf(DATOS);
    texto = textoDelPdf(pdf);
  });

  describe('generarPdf', () => {
    it('devuelve un PDF de una sola página', () => {
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      expect(pdf.subarray(-6).toString()).toContain('%%EOF');
      expect(paginas(pdf)).toBe(1);
    });

    it('trae el logotipo y el QR como imágenes (RUTA_LOGO existe desde src/)', () => {
      expect(existsSync(RUTA_LOGO)).toBe(true);
      expect(RUTA_LOGO).toBe(
        join(__dirname, '..', '..', 'semillas', 'imagenes', 'logo.png'),
      );
      // Cada PNG con transparencia lleva su imagen y su máscara: logotipo + QR.
      expect(imagenes(pdf)).toBeGreaterThanOrEqual(2);
    });

    it('lleva todos los campos de CK8 con «Por asignar» y «Hora de embarque»', () => {
      for (const esperado of [
        'Aerolink',
        'Pasabordo',
        'Vuelo 1032 · Nacional',
        'Camila Restrepo Gil',
        'Cédula de ciudadanía · 1088254763',
        'R000123',
        'Pereira',
        'Bogotá',
        '29/11/2026',
        '10:30 · Pereira, UTC-5',
        'Económica',
        'Hora de embarque',
        '09:50 · Pereira, UTC-5',
        'Por asignar',
        '14C',
        'Presenta este código QR al abordar.',
      ]) {
        expect(texto).toContain(esperado);
      }
      expect(texto).not.toMatch(/hora de abordaje/i);
    });

    it('no escribe en el PDF el contenido del QR ni el correo en texto', () => {
      expect(texto).not.toContain(DATOS.codigoQr);
      expect(texto).not.toContain(DATOS.correoPasabordo);
    });

    it('si falta el logotipo sale solo con el texto (el QR sigue) y avisa una sola vez', async () => {
      const sinLogo = new PasabordoService({} as never);
      (sinLogo as unknown as { rutaLogo: string }).rutaLogo = join(
        __dirname,
        'no-existe.png',
      );
      const aviso = jest
        .spyOn(
          (sinLogo as unknown as { logger: { warn: () => void } }).logger,
          'warn',
        )
        .mockImplementation(() => undefined);
      const internacional = await sinLogo.generarPdf({
        ...DATOS,
        tipoVuelo: TipoVuelo.INTERNACIONAL,
        clase: Clase.PRIMERA,
        silla: '5K',
      });
      expect(internacional.subarray(0, 5).toString()).toBe('%PDF-');
      expect(imagenes(internacional)).toBeLessThan(imagenes(pdf));
      expect(imagenes(internacional)).toBeGreaterThanOrEqual(1);
      const t = textoDelPdf(internacional);
      expect(t).toContain('Vuelo 1032 · Internacional');
      expect(t).toContain('Primera clase');
      expect(t).toContain('5K');
      await sinLogo.generarPdf(DATOS);
      expect(aviso).toHaveBeenCalledTimes(1);
    });
  });

  describe('camposPasabordo', () => {
    it('lista los campos de CK8 en orden, con la puerta «Por asignar»', () => {
      const campos = camposPasabordo(DATOS);
      expect(campos.map((c) => c.etiqueta)).toEqual([
        'Pasajero',
        'Documento',
        'Código de reserva',
        'Ruta',
        'Fecha de salida',
        'Hora de salida',
        'Vuelo',
        'Clase',
        'Hora de embarque',
        'Puerta de embarque',
        'Silla',
      ]);
      expect(
        campos.find((c) => c.etiqueta === 'Puerta de embarque')?.valor,
      ).toBe('Por asignar');
      expect(campos.find((c) => c.etiqueta === 'Ruta')?.valor).toBe(
        'Pereira → Bogotá',
      );
    });
  });

  it('el nombre del archivo es pasabordo-<reserva>-<silla>.pdf', () => {
    expect(nombreArchivoPasabordo(DATOS)).toBe('pasabordo-R000123-14C.pdf');
  });

  describe('datosPasabordo', () => {
    it('devuelve null si no hay fila (sin check-in confirmado o fuera de los filtros)', async () => {
      const query = jest.fn().mockResolvedValue([]);
      const s = new PasabordoService({} as never);
      await expect(
        s.datosPasabordo('t', { manager: { query } as never }),
      ).resolves.toBeNull();
      expect(query).toHaveBeenCalledTimes(1);
      const [sql, parametros] = query.mock.calls[0] as [string, unknown[]];
      expect(sql).toContain("c.estado = 'CONFIRMADO'");
      expect(parametros).toEqual(['t', null, null]);
    });

    it('arma la silla, la salida y la hora de embarque en la zona del origen', async () => {
      const query = jest.fn().mockResolvedValue([
        {
          id_tiquete: 't',
          id_reserva: 'r',
          codigo_reserva: 'R000123',
          nombres: 'Camila',
          apellidos: 'Restrepo Gil',
          tipo_documento: 'CEDULA_CIUDADANIA',
          documento: '1088254763',
          codigo_vuelo: 1032,
          tipo: TipoVuelo.NACIONAL,
          salida: new Date('2026-11-29T15:30:00Z'),
          clase: Clase.ECONOMICA,
          numero_silla: numeroDeEtiqueta(TipoVuelo.NACIONAL, '14C'),
          codigo_qr: 'qr',
          correo_pasabordo: 'c@correo.co',
          origen: 'Pereira',
          zona_origen: 'America/Bogota',
          destino: 'Bogotá',
        },
      ]);
      const datos = await new PasabordoService({} as never).datosPasabordo(
        't',
        { idReserva: 'r', idCliente: 'c', manager: { query } as never },
      );
      expect(datos).toMatchObject({
        pasajero: 'Camila Restrepo Gil',
        tipoDocumento: 'Cédula de ciudadanía',
        silla: '14C',
        salida: { fecha: '29/11/2026', hora: '10:30', zona: 'UTC-5' },
        horaEmbarque: { fecha: '29/11/2026', hora: '09:50', zona: 'UTC-5' },
        codigoQr: 'qr',
      });
      expect((query.mock.calls[0] as [string, unknown[]])[1]).toEqual([
        't',
        'r',
        'c',
      ]);
    });
  });
});
