import { Controller, Get } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Publico } from './auth/decoradores/publico.decorator';

@Controller()
export class AppController {
  constructor(private readonly dataSource: DataSource) {}

  @Publico()
  @Get('salud')
  async salud() {
    await this.dataSource.query('select 1');
    return { estado: 'ok' };
  }
}
