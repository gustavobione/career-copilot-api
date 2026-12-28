import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import { ProfileSchema } from './profile/profile.schema.js';

/** Serves the API docs: UI at `/docs`, JSON at `/docs-json`. */
export function setupOpenApi(app: INestApplication): void {
  const config = new DocumentBuilder().setTitle('career-copilot API').build();
  const document = SwaggerModule.createDocument(app, config);
  document.components = {
    ...document.components,
    schemas: {
      ...document.components?.schemas,
      // The web app generates its TypeScript types from this component.
      Profile: z.toJSONSchema(ProfileSchema, {
        target: 'openapi-3.0',
      }) as SchemaObject,
    },
  };
  SwaggerModule.setup('docs', app, document);
}
