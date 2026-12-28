import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { ProfileDraftModule } from '../profile-draft/profile-draft.module.js';
import { CvImportController } from './cv-import.controller.js';
import { CvImportService } from './cv-import.service.js';

@Module({
  imports: [LlmModule, ProfileDraftModule],
  controllers: [CvImportController],
  providers: [CvImportService],
})
export class CvImportModule {}
