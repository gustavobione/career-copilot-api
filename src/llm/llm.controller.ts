import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, getSchemaPath } from '@nestjs/swagger';
import { ApiErrorResponses } from '../common/api-error-responses.js';
import { LlmService, type LlmStatus } from './llm.service.js';

@Controller('llm')
export class LlmController {
  constructor(private readonly llm: LlmService) {}

  @Get('status')
  @ApiOkResponse({ schema: { $ref: getSchemaPath('LlmStatus') } })
  @ApiErrorResponses()
  status(): Promise<LlmStatus> {
    return this.llm.status();
  }
}
