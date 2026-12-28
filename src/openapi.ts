import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiErrorBodySchema } from './common/api-error.js';
import { CvImportSchema } from './cv-import/cv-import.schema.js';
import { CvTextSchema } from './cv-import/cv-import.service.js';
import { HiddenTermsSchema } from './hidden-terms/hidden-terms.schema.js';
import { LlmStatusSchema } from './llm/llm.service.js';
import { ProfileSchema } from './profile/profile.schema.js';
import {
  ProfileDraftSchema,
  ProfileDraftViewSchema,
} from './profile-draft/profile-draft.schema.js';

function toOpenApi(schema: z.ZodType): SchemaObject {
  return z.toJSONSchema(schema, { target: 'openapi-3.0' }) as SchemaObject;
}

/** Serves the API docs: UI at `/docs`, JSON at `/docs-json`. */
export function setupOpenApi(app: INestApplication): void {
  const config = new DocumentBuilder().setTitle('career-copilot API').build();
  const document = SwaggerModule.createDocument(app, config);
  document.components = {
    ...document.components,
    schemas: {
      ...document.components?.schemas,
      // The web app generates its TypeScript types from these components.
      Profile: toOpenApi(ProfileSchema),
      ProfileDraft: toOpenApi(ProfileDraftSchema),
      ProfileDraftView: toOpenApi(ProfileDraftViewSchema),
      LlmStatus: toOpenApi(LlmStatusSchema),
      CvText: toOpenApi(CvTextSchema),
      CvImport: toOpenApi(CvImportSchema),
      HiddenTerms: toOpenApi(HiddenTermsSchema),
      ApiError: toOpenApi(ApiErrorBodySchema),
    },
  };
  SwaggerModule.setup('docs', app, document);
}
