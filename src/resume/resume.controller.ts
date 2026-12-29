import { Controller, Get, Param, StreamableFile } from '@nestjs/common';
import { ApiOkResponse, ApiProduces } from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiErrorResponses } from '../common/api-error-responses.js';
import {
  ResumeService,
  type VariantSummary,
  VariantSummarySchema,
} from './resume.service.js';

const variantErrors = {
  404: 'Versão de CV ou perfil não encontrado.',
  422: 'Falta tradução no perfil para o idioma da versão de CV.',
};

@Controller('resumes')
export class ResumeController {
  constructor(private readonly resumes: ResumeService) {}

  @Get('variants')
  @ApiOkResponse({
    schema: z.toJSONSchema(z.array(VariantSummarySchema), {
      target: 'openapi-3.0',
    }) as SchemaObject,
  })
  @ApiErrorResponses()
  listVariants(): Promise<VariantSummary[]> {
    return this.resumes.listVariants();
  }

  // Headers go on the returned files, so an error response never gets them.

  @Get('variants/:id/html')
  @ApiProduces('text/html')
  @ApiOkResponse({ schema: { type: 'string' } })
  @ApiErrorResponses(variantErrors)
  async html(@Param('id') id: string): Promise<StreamableFile> {
    const html = await this.resumes.renderHtml(id);
    return new StreamableFile(Buffer.from(html), {
      type: 'text/html; charset=utf-8',
    });
  }

  @Get('variants/:id/pdf')
  @ApiProduces('application/pdf')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @ApiErrorResponses(variantErrors)
  async pdf(@Param('id') id: string): Promise<StreamableFile> {
    const pdf = await this.resumes.renderPdf(id);
    // Only an existing variant gets here, so `id` is a slug: safe to quote.
    return new StreamableFile(pdf, {
      type: 'application/pdf',
      disposition: `inline; filename="cv-${id}.pdf"`,
    });
  }
}
