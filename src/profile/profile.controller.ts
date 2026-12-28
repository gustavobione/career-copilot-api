import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProduces,
  getSchemaPath,
} from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';
import { validateWith } from '../common/zod-validation.js';
import type { Profile } from './profile.schema.js';
import { ProfileService } from './profile.service.js';

const ImportBody = z.strictObject({ yaml: z.string() });

// The `Profile` component is registered in `src/openapi.ts`.
const profileRef = { $ref: getSchemaPath('Profile') };

@Controller('profile')
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @Get()
  @ApiOkResponse({ schema: profileRef })
  get(): Promise<Profile> {
    return this.profiles.get();
  }

  @Put()
  @ApiBody({ schema: profileRef })
  @ApiOkResponse({ schema: profileRef })
  save(@Body() body: unknown): Promise<Profile> {
    return this.profiles.save(body);
  }

  @Post('import')
  @ApiBody({
    schema: z.toJSONSchema(ImportBody, {
      target: 'openapi-3.0',
    }) as SchemaObject,
  })
  @ApiCreatedResponse({ schema: profileRef })
  importYaml(@Body() body: unknown): Promise<Profile> {
    const { yaml } = validateWith(
      ImportBody,
      body,
      'Corpo da requisição inválido.',
    );
    return this.profiles.importYaml(yaml);
  }

  @Get('export')
  @ApiProduces('text/yaml')
  @ApiOkResponse({ schema: { type: 'string' } })
  async exportYaml(): Promise<StreamableFile> {
    // Headers go on the returned file, so an error response never gets them.
    const yaml = await this.profiles.exportYaml();
    return new StreamableFile(Buffer.from(yaml), {
      type: 'text/yaml; charset=utf-8',
      disposition: 'attachment; filename="profile.yaml"',
    });
  }
}
