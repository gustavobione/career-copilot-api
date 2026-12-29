import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { writePersonalData } from '../common/write-personal-data.js';
import { validateWith } from '../common/zod-validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Profile } from '../profile/profile.schema.js';
import { ProfileService } from '../profile/profile.service.js';
import {
  draftFromProfile,
  draftIssues,
  emptyDraft,
  type ProfileDraft,
  ProfileDraftSchema,
  type ProfileDraftView,
  PublishDraftSchema,
  SaveDraftSchema,
  toProfileInput,
} from './profile-draft.schema.js';

/** There is one draft: a single row, written only over the version seen. */
const DRAFT_ID = 1;

type StoredDraft = { draft: ProfileDraft; version: string };

@Injectable()
export class ProfileDraftService {
  private readonly logger = new Logger(ProfileDraftService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfileService,
  ) {}

  async get(): Promise<ProfileDraftView> {
    return view(await this.load());
  }

  /** The draft; 404 when none was started. */
  async load(): Promise<StoredDraft> {
    const row = await this.row(this.prisma);
    if (!row) throw noDraft();
    return this.parse(row);
  }

  /**
   * The only way to create a draft. Replaces any, without reading it: it may be
   * a broken one.
   */
  async start(from: 'EMPTY' | 'PROFILE'): Promise<ProfileDraftView> {
    const data =
      from === 'EMPTY'
        ? emptyDraft()
        : draftFromProfile(await this.profiles.get());
    const version = randomUUID();
    await this.write(() =>
      this.prisma.profileDraft.upsert({
        where: { id: DRAFT_ID },
        create: { id: DRAFT_ID, data, version },
        update: { data, version },
      }),
    );
    return view({ draft: data, version });
  }

  /**
   * Writes over the draft, never creating one: published or discarded
   * meanwhile, it would come back partial and replace the whole profile.
   */
  async save(input: unknown): Promise<ProfileDraftView> {
    const { version, draft } = validateWith(
      SaveDraftSchema,
      input,
      'Rascunho inválido.',
    );
    const next = randomUUID();
    // An update alone, so that nothing happens between looking and writing.
    const { count } = await this.write(() =>
      this.prisma.profileDraft.updateMany({
        where: { id: DRAFT_ID, version },
        data: { data: draft, version: next },
      }),
    );
    if (count === 0) throw await this.refusal(this.prisma);
    return view({ draft, version: next });
  }

  async discard(): Promise<void> {
    await this.prisma.profileDraft.deleteMany();
  }

  /** Saves the draft as the profile and deletes it: both or neither. */
  async publish(input: unknown): Promise<Profile> {
    const { version } = validateWith(
      PublishDraftSchema,
      input,
      'Corpo da requisição inválido.',
    );
    // The commit can fail too, and quote the row just as a write does.
    return writePersonalData(this.logger, 'o perfil', () =>
      this.prisma.$transaction(async (db) => {
        const row = await this.row(db);
        if (!row) throw noDraft();
        if (row.version !== version) throw changed();
        // Deleting first holds the row: a write in between has either changed
        // the version already, or waits for the commit and finds no draft.
        const { count } = await db.profileDraft.deleteMany({
          where: { id: DRAFT_ID, version },
        });
        if (count === 0) throw await this.refusal(db);
        // A refusal from here on undoes the delete.
        const { profile } = this.parse(row).draft;
        const issues = draftIssues(profile);
        if (issues.length > 0) {
          throw new ApiError(
            400,
            'VALIDATION_ERROR',
            'O rascunho ainda tem pendências.',
            issues,
          );
        }
        return this.profiles.save(toProfileInput(profile), db);
      }),
    );
  }

  private row(db: Prisma.TransactionClient) {
    return db.profileDraft.findUnique({ where: { id: DRAFT_ID } });
  }

  private parse(row: { data: unknown; version: string }): StoredDraft {
    // As in `ProfileService.get`: parsing restores the key order, and bad
    // stored data is a 500.
    const result = ProfileDraftSchema.safeParse(row.data);
    if (result.success) return { draft: result.data, version: row.version };
    // Paths only: the values are personal data.
    const paths = result.error.issues.map(({ path }) => path.join('.'));
    this.logger.error(`Rascunho salvo fora do schema em: ${paths.join(', ')}`);
    throw new ApiError(
      500,
      'INTERNAL',
      'O rascunho salvo não segue o formato atual. Descarte-o e comece de novo.',
    );
  }

  /** Why a write that named a version found no draft with it. */
  private async refusal(db: Prisma.TransactionClient): Promise<ApiError> {
    return (await this.row(db)) ? changed() : noDraft();
  }

  private write<T>(query: () => PromiseLike<T>): Promise<T> {
    return writePersonalData(this.logger, 'o rascunho', query);
  }
}

function noDraft(): ApiError {
  return new ApiError(404, 'NOT_FOUND', 'Nenhum rascunho em andamento.');
}

function changed(): ApiError {
  return new ApiError(409, 'CONFLICT', 'O rascunho mudou em outro lugar.');
}

function view({ draft, version }: StoredDraft): ProfileDraftView {
  return { draft, issues: draftIssues(draft.profile), version };
}
