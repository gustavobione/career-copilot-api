import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module.js';
import { ProfileModule } from './profile/profile.module.js';
import { ProfileDraftModule } from './profile-draft/profile-draft.module.js';
import { ResumeModule } from './resume/resume.module.js';
import { OpportunitiesModule } from './opportunities/opportunities.module.js';
import { ScoutModule } from './scout/scout.module.js';
import { ApplicationsModule } from './applications/applications.module.js';
import { PostsModule } from './posts/posts.module.js';
import { InsightsModule } from './insights/insights.module.js';
import { ImportsModule } from './imports/imports.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { MatchingModule } from './matching/matching.module.js';
import { LlmModule } from './llm/llm.module.js';
import { CvImportModule } from './cv-import/cv-import.module.js';
import { HiddenTermsModule } from './hidden-terms/hidden-terms.module.js';

@Module({
  imports: [
    HealthModule,
    ProfileModule,
    ProfileDraftModule,
    ResumeModule,
    OpportunitiesModule,
    ScoutModule,
    ApplicationsModule,
    PostsModule,
    InsightsModule,
    ImportsModule,
    PrismaModule,
    MatchingModule,
    LlmModule,
    CvImportModule,
    HiddenTermsModule,
  ],
})
export class AppModule {}
