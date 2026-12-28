import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import { ApiError, ApiErrorFilter } from './common/api-error.js';
import { localHostOnly } from './common/local-host.js';
import { localOriginOnly, webOrigins } from './common/local-origin.js';
import { setupOpenApi } from './openapi.js';

export async function createApp(): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  });
  app.use(localHostOnly);
  const origins = webOrigins();
  app.use(localOriginOnly(origins));
  app.enableCors({ origin: origins });
  // JSON and PDF only: a form POST from any web page needs no CORS preflight.
  app.useBodyParser('json', { limit: '2mb' });
  app.useBodyParser('raw', { type: 'application/pdf', limit: '5mb' });
  app.use(explainBigPdf);
  app.useGlobalFilters(new ApiErrorFilter());
  setupOpenApi(app);
  return app;
}

/** The parser's own 413 is in English and does not say the limit. */
function explainBigPdf(
  error: { type?: string },
  request: Request,
  _response: Response,
  next: NextFunction,
): void {
  const bigPdf =
    error.type === 'entity.too.large' && request.is('application/pdf');
  next(
    bigPdf
      ? new ApiError(413, 'VALIDATION_ERROR', 'O PDF tem mais de 5 MB.')
      : error,
  );
}
