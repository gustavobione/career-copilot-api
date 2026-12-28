import type { PrismaService } from '../prisma/prisma.service.js';
import type { ProfileService } from '../profile/profile.service.js';
import { emptyDraft } from './profile-draft.schema.js';
import { ProfileDraftService } from './profile-draft.service.js';

// What the database ends up holding is in the e2e suite.

/** A service whose database answers that it updated `count` rows. */
function setUp(count: number) {
  const calls: string[] = [];
  // Only the update: a read followed by a write would fail here.
  const prisma = {
    profileDraft: {
      updateMany: async () => {
        calls.push('update');
        return { count };
      },
    },
  };
  const service = new ProfileDraftService(
    prisma as unknown as PrismaService,
    {} as ProfileService,
  );
  return { service, calls };
}

describe('ProfileDraftService.save', () => {
  it('só atualiza o rascunho que existe, numa única escrita', async () => {
    const { service, calls } = setUp(1);

    const { draft } = await service.save(emptyDraft());

    expect(draft).toEqual(emptyDraft());
    expect(calls).toEqual(['update']);
  });

  it('sem rascunho é 404', async () => {
    const { service } = setUp(0);

    await expect(service.save(emptyDraft())).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Nenhum rascunho em andamento.',
    });
  });

  it('um corpo inválido é 400 antes de tocar o banco', async () => {
    const { service, calls } = setUp(0);

    await expect(service.save({})).rejects.toMatchObject({ status: 400 });
    expect(calls).toEqual([]);
  });
});
