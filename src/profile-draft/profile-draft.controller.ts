import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiErrorResponses } from '../common/api-error-responses.js';
import { validateWith } from '../common/zod-validation.js';
import type { Profile } from '../profile/profile.schema.js';
import {
  type ProfileDraftView,
  PublishDraftSchema,
} from './profile-draft.schema.js';
import { ProfileDraftService } from './profile-draft.service.js';

const StartBody = z.strictObject({ from: z.enum(['EMPTY', 'PROFILE']) });

// These components are registered in `src/openapi.ts`.
const viewRef = { $ref: getSchemaPath('ProfileDraftView') };

const conflict = 'O rascunho mudou em outro lugar.';

@Controller('profile-draft')
export class ProfileDraftController {
  constructor(private readonly drafts: ProfileDraftService) {}

  @Get()
  @ApiOkResponse({ schema: viewRef })
  @ApiErrorResponses({ 404: 'Nenhum rascunho em andamento.' })
  get(): Promise<ProfileDraftView> {
    return this.drafts.get();
  }

  @Post()
  @ApiBody({
    schema: z.toJSONSchema(StartBody, {
      target: 'openapi-3.0',
    }) as SchemaObject,
  })
  @ApiCreatedResponse({ schema: viewRef })
  @ApiErrorResponses({
    400: 'Corpo da requisição inválido.',
    404: 'Nenhum perfil cadastrado.',
  })
  start(@Body() body: unknown): Promise<ProfileDraftView> {
    const { from } = validateWith(
      StartBody,
      body,
      'Corpo da requisição inválido.',
    );
    return this.drafts.start(from);
  }

  @Put()
  @ApiBody({
    // `SaveDraftSchema`, pointing at the component the draft already has.
    schema: {
      type: 'object',
      required: ['version', 'draft'],
      additionalProperties: false,
      properties: {
        version: { type: 'string' },
        draft: { $ref: getSchemaPath('ProfileDraft') },
      },
    },
  })
  @ApiOkResponse({ schema: viewRef })
  @ApiErrorResponses({
    400: 'Rascunho inválido.',
    404: 'Nenhum rascunho em andamento.',
    409: conflict,
  })
  save(@Body() body: unknown): Promise<ProfileDraftView> {
    return this.drafts.save(body);
  }

  @Delete()
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiErrorResponses()
  discard(): Promise<void> {
    return this.drafts.discard();
  }

  @Post('publish')
  @HttpCode(200)
  @ApiBody({
    schema: z.toJSONSchema(PublishDraftSchema, {
      target: 'openapi-3.0',
    }) as SchemaObject,
  })
  @ApiOkResponse({ schema: { $ref: getSchemaPath('Profile') } })
  @ApiErrorResponses({
    400: 'O rascunho ainda tem pendências.',
    404: 'Nenhum rascunho em andamento.',
    409: conflict,
  })
  publish(@Body() body: unknown): Promise<Profile> {
    return this.drafts.publish(body);
  }
}
