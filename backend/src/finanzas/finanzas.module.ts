import { Module } from '@nestjs/common';
import { BilleteraController } from './billetera.controller';
import { BilleteraService } from './billetera.service';

@Module({
  controllers: [BilleteraController],
  providers: [BilleteraService],
})
export class FinanzasModule {}
