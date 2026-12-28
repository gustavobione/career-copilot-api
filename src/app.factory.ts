import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { ApiErrorFilter } from './common/api-error.js';
import { localHostOnly } from './common/local-host.js';
import { setupOpenApi } from './openapi.js';

export async function createApp(): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  app.use(localHostOnly);
  app.enableCors({ origin: 'http://localhost:3000' });
  // JSON only: a form POST from any web page needs no CORS preflight.
  app.useBodyParser('json', { limit: '2mb' });
  app.useGlobalFilters(new ApiErrorFilter());
  setupOpenApi(app);
  return app;
}
