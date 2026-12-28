import { Module } from '@nestjs/common';
import { CvImportController } from './cv-import.controller.js';
import { CvImportService } from './cv-import.service.js';

@Module({
  controllers: [CvImportController],
  providers: [CvImportService],
})
export class CvImportModule {}
