import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/app.factory.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetDb } from './db.js';

describe('Prisma (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createApp();
    await app.init();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDb(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('keeps a single Profile row when upserting id 1 twice', async () => {
    const upsert = (data: object) =>
      prisma.profile.upsert({
        where: { id: 1 },
        create: { id: 1, data },
        update: { data },
      });

    await upsert({ identity: { name: 'Ana Exemplo' } });
    const second = await upsert({ identity: { name: 'Ana Atualizada' } });

    expect(await prisma.profile.count()).toBe(1);
    expect(second.data).toEqual({ identity: { name: 'Ana Atualizada' } });
  });
});
