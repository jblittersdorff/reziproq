import { Module } from '@nestjs/common';
import { MandatesController } from './mandates.controller.js';
import { MandatesService } from './mandates.service.js';

/** MD-01 (K2-g): Mandat je Beziehung */
@Module({
  controllers: [MandatesController],
  providers: [MandatesService],
  exports: [MandatesService],
})
export class MandatesModule {}
