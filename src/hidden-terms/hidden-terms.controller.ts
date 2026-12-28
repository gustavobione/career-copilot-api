import { Controller, Delete, Get, HttpCode, Param } from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiParam,
  getSchemaPath,
} from '@nestjs/swagger';
import { z } from 'zod';
import { ApiErrorResponses } from '../common/api-error-responses.js';
import { validateWith } from '../common/zod-validation.js';
import type { HiddenTerm } from './hidden-terms.schema.js';
import { HiddenTermsService } from './hidden-terms.service.js';

// An id of the database: a positive 32-bit integer, written in digits.
const Id = z.string().regex(/^\d+$/).transform(Number).pipe(z.int32().min(1));

@Controller('hidden-terms')
export class HiddenTermsController {
  constructor(private readonly terms: HiddenTermsService) {}

  @Get()
  // This component is registered in `src/openapi.ts`.
  @ApiOkResponse({ schema: { $ref: getSchemaPath('HiddenTerms') } })
  @ApiErrorResponses()
  async list(): Promise<{ terms: HiddenTerm[] }> {
    return { terms: await this.terms.list() };
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiParam({ name: 'id', schema: { type: 'integer', minimum: 1 } })
  @ApiNoContentResponse()
  @ApiErrorResponses({ 400: 'Identificador inválido.' })
  remove(@Param('id') id: string): Promise<void> {
    return this.terms.remove(validateWith(Id, id, 'Identificador inválido.'));
  }
}
