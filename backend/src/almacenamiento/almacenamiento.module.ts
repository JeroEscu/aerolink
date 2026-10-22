import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import {
  AlmacenamientoService,
  CLIENTE_SUPABASE,
} from './almacenamiento.service';

@Module({
  providers: [
    {
      provide: CLIENTE_SUPABASE,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        config.getOrThrow<string>('STORAGE_MODE') === 'supabase'
          ? createClient(
              config.getOrThrow<string>('SUPABASE_URL'),
              config.getOrThrow<string>('SUPABASE_SECRET_KEY'),
              { auth: { persistSession: false } },
            )
          : null,
    },
    AlmacenamientoService,
  ],
  exports: [AlmacenamientoService],
})
export class AlmacenamientoModule {}
