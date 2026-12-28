import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiErrorResponses } from '../common/api-error-responses.js';
import { ApiError } from '../common/api-error.js';
import { CvImportService, type CvText } from './cv-import.service.js';

@Controller('cv-import')
export class CvImportController {
  constructor(private readonly cvImport: CvImportService) {}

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
