import { inspect } from 'node:util';
import { type INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ProfileService } from '../src/profile/profile.service.js';
import {
  draftFromProfile,
  emptyDraft,
} from '../src/profile-draft/profile-draft.schema.js';
import { resetDb } from './db.js';
import { expectDocumentedErrors } from './docs.js';
import { makeProfile } from './fixtures/profile.js';

/** The fixture as a draft, with another name, so a publish is visible. */
function makeDraft() {
  const draft = draftFromProfile(makeProfile());
  draft.profile.identity.name = 'Bia Exemplo';
  return draft;
}

describe('Profile draft (e2e)', () => {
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

  const http = () => request(app.getHttpServer());
  const saveProfile = () =>
    http().put('/profile').send(makeProfile()).expect(200);
  const start = (from: string) => http().post('/profile-draft').send({ from });
  /** The version of the draft there is, or one of a draft there is not. */
  const current = async (): Promise<string> =>
    (await http().get('/profile-draft')).body.version ?? 'none';
  const publishing = () => http().post('/profile-draft/publish');
  const publish = async (version?: string) =>
    publishing().send({ version: version ?? (await current()) });
  const put = async (draft: object, version?: string) =>
    http()
      .put('/profile-draft')
      .send({ version: version ?? (await current()), draft });
  /** Starts a draft and writes this one over it. */
  const putNew = async (draft: object) => {
    await start('EMPTY').expect(201);
    expect((await put(draft)).status).toBe(200);
  };

  it('GET sem rascunho → 404', async () => {
    const res = await http().get('/profile-draft').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('POST EMPTY → 201 com o rascunho vazio e as pendências', async () => {
    const res = await start('EMPTY').expect(201);
    expect(res.body.draft).toEqual(emptyDraft());
    expect(res.body.issues.map(({ path }: { path: string }) => path)).toEqual([
      'identity.name',
      'identity.location',
      'identity.email',
    ]);
  });

  it('POST PROFILE copia o perfil e substitui o rascunho anterior', async () => {
    await saveProfile();
    await start('EMPTY').expect(201);

    const res = await start('PROFILE').expect(201);

    expect(res.body).toEqual({
      draft: draftFromProfile(makeProfile()),
      issues: [],
      version: expect.any(String),
    });
    expect(await prisma.profileDraft.count()).toBe(1);
  });

  it('POST PROFILE sem perfil → 404 e mantém o rascunho', async () => {
    await putNew(makeDraft());

    const res = await start('PROFILE').expect(404);

    expect(res.body.error.code).toBe('NOT_FOUND');
    const kept = await http().get('/profile-draft').expect(200);
    expect(kept.body.draft).toEqual(makeDraft());
  });

  it('POST com origem desconhecida → 400', async () => {
    const res = await start('YAML').expect(400);
    expect(res.body.error.issues[0].path).toBe('from');
  });

  it('cada escrita dá uma versão nova, também a um rascunho recriado', async () => {
    const versions = [(await start('EMPTY').expect(201)).body.version];
    versions.push((await put(makeDraft())).body.version);
    versions.push((await put(makeDraft())).body.version);
    await http().delete('/profile-draft').expect(204);
    versions.push((await start('EMPTY').expect(201)).body.version);
    versions.push((await start('EMPTY').expect(201)).body.version);

    expect(new Set(versions).size).toBe(5);
    const kept = await http().get('/profile-draft').expect(200);
    expect(kept.body.version).toBe(versions.at(-1));
  });

  it('PUT grava o rascunho e GET o devolve como estava, na ordem do schema', async () => {
    const draft = makeDraft();
    draft.profile.skills[0].level = '';
    draft.notes.push({
      id: 'note-1',
      list: 'skills',
      itemId: 'Cypress',
      field: 'level',
      message: 'Confira.',
    });
    draft.files.push({ name: 'qa.pdf', lang: 'pt-BR', variantId: 'qa-pt' });

    await start('EMPTY').expect(201);
    const res = await put(draft);
    expect(res.status).toBe(200);
    expect(res.body.draft).toEqual(draft);
    expect(res.body.issues).toEqual([
      { path: 'skills.0.level', message: 'Preencha este campo.' },
    ]);

    const saved = await http().get('/profile-draft').expect(200);
    expect(saved.body).toEqual(res.body);
    expect(JSON.stringify(saved.body.draft)).toBe(JSON.stringify(draft));
  });

  it.each([
    ['sem lista', {}],
    ['com uma lista desconhecida', { list: 'identity' }],
  ])('PUT com um aviso %s → 400', async (_, list) => {
    await start('EMPTY').expect(201);
    const note = { id: 'note-1', itemId: 'qa', field: 'end', message: 'Veja.' };

    const res = await put({ ...makeDraft(), notes: [{ ...note, ...list }] });

    expect(res.status).toBe(400);
    expect(res.body.error.issues[0].path).toBe('draft.notes.0.list');
  });

  it.each([
    ['nunca criado', async () => undefined],
    [
      'já publicado',
      async () => {
        await putNew(makeDraft());
        expect((await publish()).status).toBe(200);
      },
    ],
    [
      'já descartado',
      async () => {
        await putNew(makeDraft());
        await http().delete('/profile-draft').expect(204);
      },
    ],
  ])('PUT num rascunho %s → 404 e nada é criado', async (_, prepare) => {
    await prepare();

    const res = await put(makeDraft());

    expect(res.status).toBe(404);

    expect(res.body.error).toEqual({
      code: 'NOT_FOUND',
      message: 'Nenhum rascunho em andamento.',
    });
    expect(await prisma.profileDraft.count()).toBe(0);
  });

  const conflict = {
    code: 'CONFLICT',
    message: 'O rascunho mudou em outro lugar.',
  };

  /** A draft that cannot be published, so the order of the answers shows. */
  const pending = () => {
    const draft = makeDraft();
    draft.profile.skills[0].level = '';
    return draft;
  };

  it.each([
    ['PUT', 'put', '/profile-draft', { draft: emptyDraft() }],
    ['publicar', 'post', '/profile-draft/publish', {}],
  ] as const)(
    '%s responde 400, depois 404, depois 409',
    async (_, method, path, body) => {
      const send = (fields: object) => http()[method](path).send(fields);
      const stale = { ...body, version: 'velha' };

      // With no draft: the body is looked at first.
      await send(body).expect(400);
      await send({ ...stale, extra: 1 }).expect(400);
      await send(stale).expect(404);

      await putNew(pending());

      await send(body).expect(400);
      const res = await send(stale).expect(409);
      expect(res.body.error).toEqual(conflict);
    },
  );

  it('dois PUT com a mesma versão: o segundo é 409 e o primeiro fica', async () => {
    const { version } = (await start('EMPTY').expect(201)).body;

    const first = await put(makeDraft(), version);
    const second = await put(emptyDraft(), version);

    expect([first.status, second.status]).toEqual([200, 409]);
    const kept = await http().get('/profile-draft').expect(200);
    expect(kept.body).toEqual(first.body);
  });

  it('dois PUT juntos com a mesma versão: um só grava', async () => {
    const { version } = (await start('EMPTY').expect(201)).body;

    const results = await Promise.all([
      put(makeDraft(), version),
      put(emptyDraft(), version),
    ]);

    expect(results.map(({ status }) => status).sort((a, b) => a - b)).toEqual([
      200, 409,
    ]);
  });

  it('um rascunho descartado e criado de novo não aceita a versão antiga', async () => {
    const { version } = (await start('EMPTY').expect(201)).body;
    await http().delete('/profile-draft').expect(204);
    await start('EMPTY').expect(201);

    expect((await put(makeDraft(), version)).status).toBe(409);
    expect((await publish(version)).status).toBe(409);
  });

  it('publicar com uma versão antiga não muda o perfil nem o rascunho', async () => {
    await saveProfile();
    const { version } = (await start('PROFILE').expect(201)).body;
    const changed = await put(makeDraft(), version);

    const res = await publish(version);

    expect(res.status).toBe(409);
    expect(res.body.error).toEqual(conflict);
    const profile = await http().get('/profile').expect(200);
    expect(profile.body).toEqual(makeProfile());
    const kept = await http().get('/profile-draft').expect(200);
    expect(kept.body).toEqual(changed.body);
  });

  it('duas publicações juntas: uma 200, a outra 404, o perfil salvo uma vez', async () => {
    await putNew(makeDraft());
    const saves = vi.spyOn(app.get(ProfileService), 'save');
    const version = await current();

    const results = await Promise.all([publish(version), publish(version)]);

    expect(results.map(({ status }) => status).sort((a, b) => a - b)).toEqual([
      200, 404,
    ]);
    expect(saves).toHaveBeenCalledTimes(1);
    saves.mockRestore();
  });

  it('um PUT no meio da publicação espera e é 404', async () => {
    await putNew(makeDraft());
    const version = await current();
    const profiles = app.get(ProfileService);
    const save = profiles.save.bind(profiles);
    let late: ReturnType<typeof put> | undefined;
    const saves = vi
      .spyOn(profiles, 'save')
      .mockImplementation(async (...args) => {
        // Sent while the publish holds the draft; not awaited, as it waits.
        late = put(emptyDraft(), version).then((res) => res);
        await new Promise((resolve) => setTimeout(resolve, 300));
        return save(...args);
      });

    expect((await publish(version)).status).toBe(200);
    expect((await late)?.status).toBe(404);
    expect(await prisma.profileDraft.count()).toBe(0);
    saves.mockRestore();
  });

  it('PUT fora do formato sem rascunho → 400', async () => {
    await http().put('/profile-draft').send({}).expect(400);
  });

  it('PUT fora do formato → 400 e mantém o rascunho', async () => {
    await putNew(makeDraft());

    const res = await put({ ...makeDraft(), extra: true });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Rascunho inválido.');

    const saved = await http().get('/profile-draft').expect(200);
    expect(saved.body.draft).toEqual(makeDraft());
  });

  it('DELETE → 204, mesmo sem rascunho', async () => {
    await start('EMPTY').expect(201);

    await http().delete('/profile-draft').expect(204);
    await http().delete('/profile-draft').expect(204);
    await http().get('/profile-draft').expect(404);
  });

  it('publicar sem rascunho → 404', async () => {
    expect((await publish()).status).toBe(404);
  });

  it('publicar incompleto → 400 com as pendências e nada muda', async () => {
    await saveProfile();
    const draft = makeDraft();
    draft.profile.skills[0].level = '';
    await putNew(draft);

    const res = await publish();
    expect(res.status).toBe(400);

    expect(res.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'O rascunho ainda tem pendências.',
      issues: [{ path: 'skills.0.level', message: 'Preencha este campo.' }],
    });
    const profile = await http().get('/profile').expect(200);
    expect(profile.body).toEqual(makeProfile());
    await http().get('/profile-draft').expect(200);
  });

  it('publicar completo → 200, troca o perfil e apaga o rascunho', async () => {
    await saveProfile();
    await putNew(makeDraft());

    const res = await publish();
    expect(res.status).toBe(200);

    const expected = makeProfile();
    expected.identity.name = 'Bia Exemplo';
    expect(res.body).toEqual(expected);
    const profile = await http().get('/profile').expect(200);
    expect(profile.body).toEqual(expected);
    await http().get('/profile-draft').expect(404);
  });

  it('se o rascunho não puder ser apagado, o perfil não muda', async () => {
    await saveProfile();
    await putNew(makeDraft());
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION refuse_delete() RETURNS trigger LANGUAGE plpgsql
       AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER refuse_delete BEFORE DELETE ON "ProfileDraft"
       EXECUTE FUNCTION refuse_delete()`,
    );
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    try {
      expect((await publish()).status).toBe(500);
    } finally {
      await prisma.$executeRawUnsafe('DROP FUNCTION refuse_delete CASCADE');
      log.mockRestore();
    }

    const profile = await http().get('/profile').expect(200);
    expect(profile.body).toEqual(makeProfile());
  });

  // Each refuses the publish at another point of the transaction, quoting the
  // row as Postgres does.
  it.each([
    [
      'na escrita',
      [
        'ALTER TABLE "Profile" ADD CONSTRAINT "no_write" CHECK (false) NOT VALID',
      ],
      ['ALTER TABLE "Profile" DROP CONSTRAINT "no_write"'],
    ],
    [
      'no commit',
      [
        `CREATE FUNCTION refuse_commit() RETURNS trigger LANGUAGE plpgsql
         AS $$ BEGIN RAISE EXCEPTION 'refused' USING DETAIL = NEW.data::text;
         END $$`,
        `CREATE CONSTRAINT TRIGGER refuse_commit AFTER INSERT OR UPDATE
         ON "Profile" DEFERRABLE INITIALLY DEFERRED
         FOR EACH ROW EXECUTE FUNCTION refuse_commit()`,
      ],
      ['DROP FUNCTION refuse_commit CASCADE'],
    ],
  ])(
    'publicar com falha %s → nada muda e o log não leva dados',
    async (_, broken, fixed) => {
      await saveProfile();
      await putNew(makeDraft());
      const logged: unknown[] = [];
      const keep = (...args: unknown[]) => {
        logged.push(...args);
      };
      for (const level of ['log', 'warn', 'error'] as const) {
        vi.spyOn(Logger.prototype, level).mockImplementation(keep);
        vi.spyOn(console, level).mockImplementation(keep);
      }
      for (const sql of broken) await prisma.$executeRawUnsafe(sql);

      try {
        const res = await publish();
        expect(res.status).toBe(500);

        expect(res.body.error.code).toBe('INTERNAL');
        expect(logged.length).toBeGreaterThan(0);
        expect(inspect(logged, { depth: 10 })).not.toMatch(
          /Failing row|Cypress|Exemplo|Fictícia/,
        );
      } finally {
        for (const sql of fixed) await prisma.$executeRawUnsafe(sql);
        vi.restoreAllMocks();
      }

      const profile = await http().get('/profile').expect(200);
      expect(profile.body).toEqual(makeProfile());
      const draft = await http().get('/profile-draft').expect(200);
      expect(draft.body.draft).toEqual(makeDraft());
    },
  );

  /** A saved profile and a draft ready to replace it. */
  const readyToPublish = async () => {
    await saveProfile();
    await putNew(makeDraft());
  };

  // What any web page can send without a CORS preflight.
  it.each([
    ['formulário', 'http://evil.example'],
    ['formulário', 'null'],
    ['sem corpo', 'http://evil.example'],
    ['sem corpo', 'null'],
  ])('publicar %s com Origin %s → 403 e nada muda', async (body, origin) => {
    await readyToPublish();
    const post = publishing().set('Origin', origin);

    const res = await (
      body === 'formulário' ? post.type('form').send('a=1') : post
    ).expect(403);

    expect(res.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Origem não permitida.' },
    });
    const profile = await http().get('/profile').expect(200);
    expect(profile.body).toEqual(makeProfile());
    const draft = await http().get('/profile-draft').expect(200);
    expect(draft.body.draft).toEqual(makeDraft());
  });

  // The other tests here send no Origin, like the web app's server.
  it.each(['http://localhost:3000', 'http://127.0.0.1:3000'])(
    'publicar com a origem da web %s → 200',
    async (origin) => {
      await readyToPublish();

      await publishing()
        .set('Origin', origin)
        .send({ version: await current() })
        .expect(200);
    },
  );

  it.each(['localhost:3001', '127.0.0.1:3001'])(
    'publicar da própria API em %s, como faz o /docs → 200',
    async (host) => {
      await readyToPublish();

      await publishing()
        .set('Host', host)
        .set('Origin', `http://${host}`)
        .send({ version: await current() })
        .expect(200);
    },
  );

  it('DELETE de outra origem → 403 e o rascunho fica', async () => {
    await start('EMPTY').expect(201);

    await http()
      .delete('/profile-draft')
      .set('Origin', 'http://evil.example')
      .expect(403);

    await http().get('/profile-draft').expect(200);
  });

  it('rascunho salvo fora do schema → 500 sem logar valores, e dá para recomeçar', async () => {
    const data = { profile: { identity: { name: 'Ana Exemplo' } } };
    await prisma.profileDraft.create({ data: { id: 1, data } });
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    const res = await http().get('/profile-draft').expect(500);
    // No GET can give it: taken from the row, so that the draft is looked at.
    const { version } = await prisma.profileDraft.findUniqueOrThrow({
      where: { id: 1 },
    });
    expect((await publish(version)).status).toBe(500);

    expect(res.body.error).toEqual({
      code: 'INTERNAL',
      message:
        'O rascunho salvo não segue o formato atual. Descarte-o e comece de novo.',
    });
    const logged = log.mock.calls.flat().map(String).join('\n');
    expect(logged).toContain('profile.identity.email');
    expect(logged).not.toContain('Ana Exemplo');
    log.mockRestore();

    await start('EMPTY').expect(201);
    await prisma.profileDraft.update({ where: { id: 1 }, data: { data } });
    await http().delete('/profile-draft').expect(204);
  });

  it('GET /docs-json descreve os componentes e as rotas do rascunho', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    const { ProfileDraft, ProfileDraftView } = body.components.schemas;
    const draft = ProfileDraft.properties.profile.properties;
    const experience = draft.experiences.items.properties;

    expect(draft.skills.items.properties.level.enum).toEqual([
      '',
      'BASICO',
      'INTERMEDIARIO',
      'AVANCADO',
    ]);
    expect(experience.end).toEqual({ type: 'string', nullable: true });
    expect(draft.targets.properties.salaryMin.nullable).toBe(true);
    expect(
      Object.keys(experience.translations.properties.en.properties),
    ).toEqual(['role', 'context']);
    expect(experience.translations.required).toEqual(['en']);
    const note = ProfileDraft.properties.notes.items;
    expect(note.required).toContain('list');
    expect(note.properties.list.enum).toEqual([
      'experiences',
      'projects',
      'bullets',
      'skills',
      'education',
      'languages',
      'variants',
    ]);
    expect(ProfileDraftView.required).toEqual(['draft', 'issues', 'version']);

    const json = (content: { content: Record<string, { schema: unknown }> }) =>
      content.content['application/json'].schema;
    const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
    const { get, post, put, delete: remove } = body.paths['/profile-draft'];
    const publishing = body.paths['/profile-draft/publish'].post;
    expect(json(get.responses['200'])).toEqual(ref('ProfileDraftView'));
    expect(json(post.responses['201'])).toEqual(ref('ProfileDraftView'));
    expect(json(put.responses['200'])).toEqual(ref('ProfileDraftView'));
    expect(json(put.requestBody)).toMatchObject({
      required: ['version', 'draft'],
      properties: {
        version: { type: 'string' },
        draft: ref('ProfileDraft'),
      },
    });
    expect(json(publishing.requestBody)).toMatchObject({
      required: ['version'],
      properties: { version: { type: 'string' } },
    });
    expect(json(post.requestBody)).toMatchObject({ required: ['from'] });
    expect(remove.responses['204']).toBeDefined();
    expect(json(publishing.responses['200'])).toEqual(ref('Profile'));
    expectDocumentedErrors(get.responses, ['404', 'default']);
    expectDocumentedErrors(post.responses, ['400', '404', 'default']);
    expectDocumentedErrors(put.responses, ['400', '404', '409', 'default']);
    expectDocumentedErrors(remove.responses, ['default']);
    expectDocumentedErrors(publishing.responses, [
      '400',
      '404',
      '409',
      'default',
    ]);
  });
});
