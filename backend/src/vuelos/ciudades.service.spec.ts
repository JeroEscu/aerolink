import { Repository } from 'typeorm';
import { AlmacenamientoService } from '../almacenamiento/almacenamiento.service';
import { Ciudad } from './entities/ciudad.entity';
import { CiudadesService } from './ciudades.service';

const ciudad = (nombre: string, extra: Partial<Ciudad> = {}): Ciudad => ({
  id: `id-${nombre}`,
  nombre,
  codigoPais: 'CO',
  latitud: 1,
  longitud: 2,
  zonaHoraria: 'America/Bogota',
  habilitadaInternacional: false,
  ...extra,
});

function preparar(filas: Ciudad[]) {
  const repositorio = { find: jest.fn().mockResolvedValue(filas) };
  const almacenamiento = {
    urlImagenCiudad: (n: string) => `ciudad:${n}`,
    urlImagenGenerica: () => 'generica',
  };
  return new CiudadesService(
    repositorio as unknown as Repository<Ciudad>,
    almacenamiento as unknown as AlmacenamientoService,
  );
}

describe('CiudadesService', () => {
  it('ordena por nombre en español, con tildes', async () => {
    const servicio = preparar([
      ciudad('Cali'),
      ciudad('Medellín'),
      ciudad('Bogotá'),
      ciudad('Armenia'),
      ciudad('Ibagué'),
      ciudad('Inírida'),
    ]);
    const nombres = (await servicio.listar()).map((c) => c.nombre);
    expect(nombres).toEqual([
      'Armenia',
      'Bogotá',
      'Cali',
      'Ibagué',
      'Inírida',
      'Medellín',
    ]);
  });

  it('devuelve solo los campos públicos, sin coordenadas', async () => {
    const servicio = preparar([
      ciudad('Madrid', {
        codigoPais: 'ES',
        zonaHoraria: 'Europe/Madrid',
        habilitadaInternacional: true,
      }),
    ]);
    expect(await servicio.listar()).toEqual([
      {
        id: 'id-Madrid',
        nombre: 'Madrid',
        codigoPais: 'ES',
        zonaHoraria: 'Europe/Madrid',
        habilitadaInternacional: true,
        imagenUrl: 'ciudad:Madrid',
      },
    ]);
  });

  it('imagenGenerica da la URL de la genérica', () => {
    expect(preparar([]).imagenGenerica()).toEqual({ imagenUrl: 'generica' });
  });
});
