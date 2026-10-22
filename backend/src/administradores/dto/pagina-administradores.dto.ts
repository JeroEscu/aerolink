import { AdministradorDto } from './administrador.dto';

/** Página de administradores. Una página fuera de rango trae `elementos: []`. */
export class PaginaAdministradoresDto {
  elementos: AdministradorDto[];
  total: number;
  pagina: number;
  tamano: number;
}
