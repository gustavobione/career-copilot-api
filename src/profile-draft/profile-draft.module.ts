import { Module } from '@nestjs/common';
import { ProfileModule } from '../profile/profile.module.js';
import { ProfileDraftController } from './profile-draft.controller.js';
import { ProfileDraftService } from './profile-draft.service.js';

@Module({
  imports: [ProfileModule],
  controllers: [ProfileDraftController],
  providers: [ProfileDraftService],
  exports: [ProfileDraftService],
})
export class ProfileDraftModule {}
