import { Injectable, Logger } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { validateWith } from '../common/zod-validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Profile } from '../profile/profile.schema.js';
import { ProfileService } from '../profile/profile.service.js';
import {
  draftFromProfile,
  draftIssues,
  emptyDraft,
  type ProfileDraft,
  ProfileDraftSchema,
  type ProfileDraftView,
  toProfileInput,
} from './profile-draft.schema.js';

/** There is one draft: a single row, and the last write wins. */
const DRAFT_ID = 1;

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

  /** The draft, or an empty one that is not saved. */
  async read(): Promise<ProfileDraft> {
    return (await this.find()) ?? emptyDraft();
  }

  /** Replaces any draft, without reading it: it may be a broken one. */
  async start(from: 'EMPTY' | 'PROFILE'): Promise<ProfileDraftView> {
    return this.store(
      from === 'EMPTY'
        ? emptyDraft()
        : draftFromProfile(await this.profiles.get()),
    );
  }

  async save(input: unknown): Promise<ProfileDraftView> {
    return this.store(
      validateWith(ProfileDraftSchema, input, 'Rascunho inválido.'),
    );
  }

  async discard(): Promise<void> {
    await this.prisma.profileDraft.deleteMany();
  }

  /** Saves the draft as the profile and deletes it: both or neither. */
  async publish(): Promise<Profile> {
    const { profile } = await this.load();
    const issues = draftIssues(profile);
    if (issues.length > 0) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'O rascunho ainda tem pendências.',
        issues,
      );
    }
    return this.prisma.$transaction(async (db) => {
      const saved = await this.profiles.save(toProfileInput(profile), db);
      await db.profileDraft.deleteMany();
      return saved;
    });
  }

  private async load(): Promise<ProfileDraft> {
    const draft = await this.find();
    if (!draft) {
      throw new ApiError(404, 'NOT_FOUND', 'Nenhum rascunho em andamento.');
    }
    return draft;
  }

  private async find(): Promise<ProfileDraft | undefined> {
    const row = await this.prisma.profileDraft.findUnique({
      where: { id: DRAFT_ID },
    });
    if (!row) return undefined;
    // As in `ProfileService.get`: parsing restores the key order, and bad
    // stored data is a 500.
    const result = ProfileDraftSchema.safeParse(row.data);
    if (result.success) return result.data;
    // Paths only: the values are personal data.
    const paths = result.error.issues.map(({ path }) => path.join('.'));
    this.logger.error(`Rascunho salvo fora do schema em: ${paths.join(', ')}`);
    throw new ApiError(
      500,
      'INTERNAL',
      'O rascunho salvo não segue o formato atual. Descarte-o e comece de novo.',
    );
  }

  private async store(data: ProfileDraft): Promise<ProfileDraftView> {
    try {
      await this.prisma.profileDraft.upsert({
        where: { id: DRAFT_ID },
        create: { id: DRAFT_ID, data },
        update: { data },
      });
    } catch (error) {
      // Only the kind of error: Postgres quotes the failing row, which is
      // personal data, and Prisma prints it.
      const { name, code } = error as { name?: string; code?: string };
      this.logger.error(`Falha ao salvar o rascunho: ${name} ${code ?? ''}`);
      throw new ApiError(500, 'INTERNAL', 'Não consegui salvar o rascunho.');
    }
    return view(data);
  }
}

function view(draft: ProfileDraft): ProfileDraftView {
  return { draft, issues: draftIssues(draft.profile) };
}
