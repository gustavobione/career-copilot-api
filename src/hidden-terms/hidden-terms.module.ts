import { Module } from '@nestjs/common';
import { HiddenTermsController } from './hidden-terms.controller.js';
import { HiddenTermsService } from './hidden-terms.service.js';

@Module({
  controllers: [HiddenTermsController],
  providers: [HiddenTermsService],
  exports: [HiddenTermsService],
})
export class HiddenTermsModule {}
