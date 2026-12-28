import { Injectable, Logger } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { writePersonalData } from '../common/write-personal-data.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type Profile,
  ProfileSchema,
  validateProfile,
} from './profile.schema.js';
import { parseProfileYaml, stringifyProfileYaml } from './profile.yaml.js';

/** The master profile is a single row. */
const PROFILE_ID = 1;

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<Profile> {
    const row = await this.prisma.profile.findUnique({
      where: { id: PROFILE_ID },
    });
    if (!row) {
      throw new ApiError(404, 'NOT_FOUND', 'Nenhum perfil cadastrado.');
    }
    // Parsing restores the schema's key order, which jsonb does not keep.
    // Not `validateProfile`: bad stored data is our fault (500), not a 400.
    const result = ProfileSchema.safeParse(row.data);
    if (result.success) return result.data;
    // Paths only: the values are personal data.
    const paths = result.error.issues.map(({ path }) => path.join('.'));
    this.logger.error(`Perfil salvo fora do schema em: ${paths.join(', ')}`);
    throw new ApiError(
      500,
      'INTERNAL',
      'O perfil salvo não segue o formato atual. Importe o YAML de novo.',
    );
  }

  /** `db` lets a caller save inside its own transaction. */
  async save(
    input: unknown,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<Profile> {
    const profile = validateProfile(input);
    await writePersonalData(this.logger, 'o perfil', () =>
      db.profile.upsert({
        where: { id: PROFILE_ID },
        create: { id: PROFILE_ID, data: profile },
        update: { data: profile },
      }),
    );
    return profile;
  }

  async importYaml(text: string): Promise<Profile> {
    return this.save(parseProfileYaml(text));
  }

  async exportYaml(): Promise<string> {
    return stringifyProfileYaml(await this.get());
  }
}
