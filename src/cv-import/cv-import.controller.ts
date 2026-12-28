import { Body, Controller, Headers, HttpCode, Post, Res } from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiErrorResponses } from '../common/api-error-responses.js';
import { ApiError } from '../common/api-error.js';
import { clientSignal } from '../common/client-signal.js';
import { validateWith } from '../common/zod-validation.js';
import type { ProfileDraftView } from '../profile-draft/profile-draft.schema.js';
import { CvImportSchema } from './cv-import.schema.js';
import { CvImportService, type CvText } from './cv-import.service.js';

@Controller('cv-import')
export class CvImportController {
  constructor(private readonly cvImport: CvImportService) {}

  @Post('cvs')
  @ApiBody({ schema: { $ref: getSchemaPath('CvImport') } })
  @ApiCreatedResponse({ schema: { $ref: getSchemaPath('ProfileDraftView') } })
  @ApiErrorResponses({
    400: 'Corpo da requisição inválido.',
    404: 'Nenhum rascunho em andamento.',
    429: 'O limite do plano do Claude acabou.',
    502: 'O Claude não devolveu uma resposta que desse para usar.',
    503: 'O Claude Code não está instalado ou conectado pelo plano.',
    504: 'O Claude demorou demais.',
  })
  importCv(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ProfileDraftView> {
    const cv = validateWith(
      CvImportSchema,
      body,
      'Corpo da requisição inválido.',
    );
    return this.cvImport.import(cv, clientSignal(response));
  }

  @Post('pdf')
  @HttpCode(200)
  @ApiConsumes('application/pdf')
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ApiOkResponse({ schema: { $ref: getSchemaPath('CvText') } })
  @ApiErrorResponses({
    413: 'PDF com mais de 5 MB.',
    415: 'O corpo não é `application/pdf`.',
    422: 'O arquivo não é um PDF, tem senha ou não tem texto.',
  })
  readPdf(
    @Headers('content-type') contentType: string | undefined,
    @Body() body: unknown,
  ): Promise<CvText> {
    if (contentType?.split(';')[0].trim().toLowerCase() !== 'application/pdf') {
      throw new ApiError(415, 'VALIDATION_ERROR', 'Envie o CV como PDF.');
    }
    // With no body at all, the parser leaves none.
    return this.cvImport.read(Buffer.isBuffer(body) ? body : Buffer.alloc(0));
  }
}
