import { readdirSync, readFileSync } from 'node:fs';
import { type INestApplication } from '@nestjs/common';
import { createApp } from '../src/app.factory.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const migrations = new URL('../prisma/migrations/', import.meta.url);

/** The statements of the migration whose folder ends with `name`. */
function statements(name: string): string[] {
  const folder = readdirSync(migrations).find((f) => f.endsWith(name));
  const sql = readFileSync(
    new URL(`${folder}/migration.sql`, migrations),
    'utf8',
  );
  return sql
    .replace(/^\s*--.*$/gm, '')
    .split(';')
    .filter((statement) => statement.trim());
}

describe('Migração da versão do rascunho (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('dá uma versão ao rascunho que já existe', async () => {
    const undo = new Error('undo');
    let rows: unknown;

    // In a schema of its own, gone with the rollback.
    const run = app.get(PrismaService).$transaction(async (db) => {
      await db.$executeRawUnsafe('CREATE SCHEMA migration_test');
      await db.$executeRawUnsafe('SET LOCAL search_path TO migration_test');
      for (const sql of statements('_profile_draft')) {
        await db.$executeRawUnsafe(sql);
      }
      await db.$executeRawUnsafe(
        `INSERT INTO "ProfileDraft" (data, "updatedAt") VALUES ('{}', now())`,
      );
      for (const sql of statements('_draft_version')) {
        await db.$executeRawUnsafe(sql);
      }
      rows = await db.$queryRawUnsafe('SELECT version FROM "ProfileDraft"');
      throw undo;
    });

    await expect(run).rejects.toBe(undo);
    expect(rows).toEqual([
      { version: expect.stringMatching(/^[0-9a-f-]{36}$/) },
    ]);
  });
});
