import type { PrismaService } from '../prisma/prisma.service.js';
import { HiddenTermsService } from './hidden-terms.service.js';

// The database side (order, repeats, removal) is in the e2e suite.

function setUp() {
  const writes: unknown[] = [];
  const prisma = {
    hiddenTerm: {
      createMany: async (args: unknown) => {
        writes.push(args);
      },
    },
  };
  return {
    service: new HiddenTermsService(prisma as unknown as PrismaService),
    writes,
  };
}

describe('HiddenTermsService.add', () => {
  it('limpa o termo e guarda a chave sem caixa nem acentos', async () => {
    const { service, writes } = setUp();

    await service.add([' Ácme \n\t Secreta ', 'Jose\u0301']);

    expect(writes).toEqual([
      {
        data: [
          { value: 'Ácme Secreta', key: 'acme secreta' },
          { value: 'Jos\u00e9', key: 'jose' },
        ],
        skipDuplicates: true,
      },
    ]);
  });

  it('ignora o que está em branco e não grava uma lista vazia', async () => {
    const { service, writes } = setUp();

    await service.add(['  ', '', '\u0301']);
    await service.add([]);

    expect(writes).toEqual([]);
  });
});
