import { makeProfile } from '../../test/fixtures/profile.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { ProfileService } from '../profile/profile.service.js';
import { draftFromProfile, emptyDraft } from './profile-draft.schema.js';
import { ProfileDraftService } from './profile-draft.service.js';

// What the database ends up holding is in the e2e suite.

type Row = { version: string; data: unknown };
type Where = { id: number; version: string };

/** One draft row. `between` runs right after the first read of it. */
function setUp(
  initial: Row | null,
  between: (row: Row) => Row | null = (row) => row,
) {
  let row = initial;
  let reads = 0;
  const calls: string[] = [];
  const matches = (where: Where) => row?.version === where.version;
  const profileDraft = {
    findUnique: async () => {
      calls.push('read');
      const found = row && { ...row };
      if (row && ++reads === 1) row = between(row);
      return found;
    },
    updateMany: async ({ where, data }: { where: Where; data: Row }) => {
      calls.push('update');
      if (!matches(where)) return { count: 0 };
      row = data;
      return { count: 1 };
    },
    deleteMany: async ({ where }: { where: Where }) => {
      calls.push('delete');
      if (!matches(where)) return { count: 0 };
      row = null;
      return { count: 1 };
    },
  };
  const prisma = {
    profileDraft,
    $transaction: (run: (db: unknown) => unknown) => run({ profileDraft }),
  };
  const profiles = {
    save: async () => {
      calls.push('profile');
      return makeProfile();
    },
  };
  const service = new ProfileDraftService(
    prisma as unknown as PrismaService,
    profiles as unknown as ProfileService,
  );
  return { service, calls, stored: () => row };
}

const conflict = {
  status: 409,
  code: 'CONFLICT',
  message: 'O rascunho mudou em outro lugar.',
};
const missing = {
  status: 404,
  code: 'NOT_FOUND',
  message: 'Nenhum rascunho em andamento.',
};

describe('ProfileDraftService.save', () => {
  const body = { version: 'v1', draft: emptyDraft() };

  it('grava por cima da versão vista, numa única escrita', async () => {
    const { service, calls, stored } = setUp({ version: 'v1', data: {} });

    const view = await service.save(body);

    expect(calls).toEqual(['update']);
    expect(view.draft).toEqual(emptyDraft());
    expect(view.version).not.toBe('v1');
    expect(stored()?.version).toBe(view.version);
  });

  it.each([
    ['sem rascunho', null, missing],
    ['com outra versão', { version: 'v2', data: {} }, conflict],
  ])('%s não grava nada', async (_, row, error) => {
    const { service, stored } = setUp(row);

    await expect(service.save(body)).rejects.toMatchObject(error);
    expect(stored()).toEqual(row);
  });

  it.each([{}, emptyDraft(), { draft: emptyDraft() }, { ...body, extra: 1 }])(
    'um corpo inválido é 400 antes de tocar o banco: %#',
    async (input) => {
      const { service, calls } = setUp(null);

      await expect(service.save(input)).rejects.toMatchObject({ status: 400 });
      expect(calls).toEqual([]);
    },
  );
});

describe('ProfileDraftService.publish', () => {
  const row = { version: 'v1', data: draftFromProfile(makeProfile()) };

  it.each([
    ['salvo', () => ({ ...row, version: 'v2' }), conflict],
    ['apagado', () => null, missing],
  ])(
    'o rascunho %s entre a leitura e a escrita não vira perfil',
    async (_, between, error) => {
      const { service, calls, stored } = setUp(row, between);

      await expect(service.publish({ version: 'v1' })).rejects.toMatchObject(
        error,
      );
      expect(calls).not.toContain('profile');
      expect(stored()).toEqual(between());
    },
  );
});
