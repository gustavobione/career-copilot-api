import { Module } from '@nestjs/common';
import { ScoutController } from './scout.controller.js';
import { ScoutService } from './scout.service.js';

@Module({
  controllers: [ScoutController],
  providers: [ScoutService],
})
export class ScoutModule {}
