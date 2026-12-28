import { Module } from '@nestjs/common';
import { ProfileModule } from '../profile/profile.module.js';
import { PdfService } from './pdf.service.js';
import { ResumeController } from './resume.controller.js';
import { ResumeService } from './resume.service.js';

@Module({
  imports: [ProfileModule],
  controllers: [ResumeController],
  providers: [ResumeService, PdfService],
})
export class ResumeModule {}
