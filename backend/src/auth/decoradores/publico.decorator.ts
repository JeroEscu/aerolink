import { SetMetadata } from '@nestjs/common';

export const ES_PUBLICO = 'es_publico';

/** Marca una ruta como pública: no exige token. Todo lo demás es protegido. */
export const Publico = () => SetMetadata(ES_PUBLICO, true);
