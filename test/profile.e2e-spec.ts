import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';
import { type INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TRANSLATION_LANGUAGES } from '../src/profile/languages.js';
import {
  parseProfileYaml,
  stringifyProfileYaml,
} from '../src/profile/profile.yaml.js';
import { resetDb } from './db.js';
import { expectDocumentedErrors } from './docs.js';
import { makeProfile } from './fixtures/profile.js';

const example = readFileSync(
  new URL('../examples/profile.example.yaml', import.meta.url),
  'utf8',
);

describe('Profile (e2e)', () => {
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
  const importYaml = (yaml: string) =>
    http().post('/profile/import').send({ yaml });

  it('se salvar falha, o log não leva dados do perfil', async () => {
    await http().put('/profile').send(makeProfile()).expect(200);
    const logged: unknown[] = [];
    for (const level of ['log', 'warn', 'error'] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation((...args) => {
        logged.push(...args);
      });
    }
    // The database refuses the write, as a full disk would.
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "Profile" ADD CONSTRAINT "no_write" CHECK (false) NOT VALID',
    );
    try {
      const res = await http().put('/profile').send(makeProfile()).expect(500);

      expect(res.body.error).toEqual({
        code: 'INTERNAL',
        message: 'Não consegui salvar o perfil.',
      });
      expect(logged.length).toBeGreaterThan(0);
      expect(inspect(logged, { depth: 10 })).not.toMatch(
        /Failing row|Cypress|Exemplo|Fictícia/,
      );
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "Profile" DROP CONSTRAINT "no_write"',
      );
      vi.restoreAllMocks();
    }
  });

  it('GET /profile sem perfil → 404 NOT_FOUND', async () => {
    const res = await http().get('/profile').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('POST /profile/import com o exemplo → 201 e GET devolve o mesmo perfil', async () => {
    const imported = await importYaml(example).expect(201);
    expect(imported.body).toEqual(parseProfileYaml(example));

    const res = await http().get('/profile').expect(200);
    expect(res.body).toEqual(imported.body);
  });

  it('importar duas vezes mantém um perfil só e o segundo vence', async () => {
    await importYaml(example).expect(201);
    await importYaml(stringifyProfileYaml(makeProfile())).expect(201);

    expect(await prisma.profile.count()).toBe(1);
    const res = await http().get('/profile').expect(200);
    expect(res.body).toEqual(makeProfile());
  });

  it('PUT /profile salva e devolve o perfil', async () => {
    const res = await http().put('/profile').send(makeProfile()).expect(200);
    expect(res.body).toEqual(makeProfile());

    const saved = await http().get('/profile').expect(200);
    expect(saved.body).toEqual(makeProfile());
  });

  it('YAML com erro de sintaxe → 400 YAML_PARSE_ERROR com a linha', async () => {
    const res = await importYaml('a: [1, 2').expect(400);
    expect(res.body.error.code).toBe('YAML_PARSE_ERROR');
    expect(res.body.error.issues[0].path).toMatch(/^linha/);
  });

  it('PUT com variante apontando para bullet inexistente → 400 e mantém o anterior', async () => {
    await http().put('/profile').send(makeProfile()).expect(200);
    const invalid = makeProfile();
    invalid.identity.name = 'Outra Pessoa';
    invalid.variants[0].bulletIds.push('sumiu');

    const res = await http().put('/profile').send(invalid).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');

    const saved = await http().get('/profile').expect(200);
    expect(saved.body).toEqual(makeProfile());
  });

  it('PUT com JSON malformado → 400 no formato de erro', async () => {
    const res = await http()
      .put('/profile')
      .set('Content-Type', 'application/json')
      .send('{"identity":')
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toEqual(expect.any(String));
  });

  it.each([
    ['sem corpo', undefined, '(raiz)'],
    ['sem yaml', {}, 'yaml'],
    ['com yaml que não é texto', { yaml: 42 }, 'yaml'],
  ])('import %s → 400 VALIDATION_ERROR', async (_, body, path) => {
    const res = await http().post('/profile/import').send(body).expect(400);
    expect(res.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Corpo da requisição inválido.',
      issues: [{ path, message: expect.stringMatching(/inválid/i) }],
    });
  });

  it.each(['/profile', '/profile/export'])(
    'GET %s com perfil salvo fora do schema → 500 INTERNAL, sem logar valores',
    async (path) => {
      const data = { identity: { name: 'Ana Exemplo', email: 'ana' } };
      await prisma.profile.create({ data: { id: 1, data } });
      const log = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => {});

      const res = await http().get(path).expect(500);

      expect(res.body.error).toEqual({
        code: 'INTERNAL',
        message:
          'O perfil salvo não segue o formato atual. Importe o YAML de novo.',
      });
      const logged = log.mock.calls.flat().map(String).join('\n');
      expect(logged).toContain('identity.email');
      expect(logged).toContain('experiences');
      expect(logged).not.toMatch(/Ana Exemplo|"ana"/);
      log.mockRestore();
    },
  );

  // What any web page can send without a CORS preflight. Its `Origin` is
  // enough to refuse it; without one, the form is still not read.
  it.each([
    ['https://evil.example', 403],
    [undefined, 400],
  ])(
    'POST /profile/import como formulário, Origin %s → %i e mantém o anterior',
    async (origin, status) => {
      await http().put('/profile').send(makeProfile()).expect(200);
      const post = http().post('/profile/import').type('form');

      const res = await (origin ? post.set('Origin', origin) : post)
        .send({ yaml: example })
        .expect(status);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');

      const saved = await http().get('/profile').expect(200);
      expect(saved.body).toEqual(makeProfile());
    },
  );

  it('import de uns 500 KB em JSON → 201', async () => {
    const padding = `# ${'x'.repeat(500_000)}\n`;

    await importYaml(padding + example).expect(201);
  });

  it('Host de fora → 403, sem dados do perfil', async () => {
    await http().put('/profile').send(makeProfile()).expect(200);

    const res = await http()
      .get('/profile')
      .set('Host', 'evil.example:3001')
      .expect(403);
    expect(res.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Host não permitido.' },
    });
  });

  it.each(['localhost:3001', '127.0.0.1:3001'])(
    'Host %s passa',
    async (host) => {
      await http().put('/profile').send(makeProfile()).expect(200);

      await http().get('/profile').set('Host', host).expect(200);
    },
  );

  it('GET /profile/export → YAML para download igual ao salvo', async () => {
    await http().put('/profile').send(makeProfile()).expect(200);

    const res = await http().get('/profile/export').expect(200);
    expect(res.headers['content-type']).toBe('text/yaml; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="profile.yaml"',
    );
    expect(res.text).toContain('Acme Fictícia');
    expect(parseProfileYaml(res.text)).toEqual(makeProfile());
  });

  it('o YAML exportado segue a ordem do schema', async () => {
    await http().put('/profile').send(makeProfile()).expect(200);

    const res = await http().get('/profile/export').expect(200);
    expect(res.text).toMatch(/^identity:/);
    expect(res.text).toMatch(/- id: acme-1\n\s+text:/);
  });

  it('GET /profile/export sem perfil → 404 em JSON, sem anexo', async () => {
    const res = await http().get('/profile/export').expect(404);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('GET /docs-json expõe as traduções de um bullet por idioma', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    const { experiences } = body.components.schemas.Profile.properties;
    const bullet = experiences.items.properties.bullets.items;
    const { translations } = bullet.properties;

    expect(Object.keys(translations.properties)).toEqual(TRANSLATION_LANGUAGES);
    expect(translations.properties.en.properties).toEqual({
      text: { type: 'string', minLength: 1 },
    });
    expect(bullet.required).not.toContain('translations');
    expect(translations.required).toBeUndefined();
  });

  it('GET /docs-json descreve o perfil e as rotas', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    const ref = { $ref: '#/components/schemas/Profile' };
    const json = (content: { content: Record<string, { schema: unknown }> }) =>
      content.content['application/json'].schema;

    expect(body.components.schemas.Profile.properties.identity).toBeDefined();
    const { get, put } = body.paths['/profile'];
    const post = body.paths['/profile/import'].post;
    expect(json(get.responses['200'])).toEqual(ref);
    expect(json(put.responses['200'])).toEqual(ref);
    expect(json(put.requestBody)).toEqual(ref);
    expect(json(post.responses['201'])).toEqual(ref);
    expect(json(post.requestBody)).toMatchObject({
      type: 'object',
      properties: { yaml: { type: 'string' } },
      required: ['yaml'],
    });
    expect(body.paths['/profile/export'].get.responses['200'].content).toEqual({
      'text/yaml': { schema: { type: 'string' } },
    });
  });

  it('GET /docs-json descreve o corpo dos erros', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    const schema = body.components.schemas.ApiError;
    const { error } = schema.properties;

    expect(schema.required).toEqual(['error']);
    expect(error.required).toEqual(['code', 'message']);
    expect(error.properties.code.enum).toEqual([
      'VALIDATION_ERROR',
      'YAML_PARSE_ERROR',
      'NOT_FOUND',
      'CONFLICT',
      'TRANSLATION_MISSING',
      'LLM_UNAVAILABLE',
      'LLM_LIMIT',
      'LLM_FAILED',
      'PDF_UNREADABLE',
      'CANCELED',
      'INTERNAL',
    ]);
    expect(error.properties.issues.items.required).toEqual(['path', 'message']);
  });

  it.each([
    ['get', '/profile', ['404', 'default']],
    ['put', '/profile', ['400', 'default']],
    ['post', '/profile/import', ['400', 'default']],
    ['get', '/profile/export', ['404', 'default']],
  ])(
    'GET /docs-json documenta os erros de %s %s',
    async (method, path, keys) => {
      const { body } = await http().get('/docs-json').expect(200);

      expectDocumentedErrors(body.paths[path][method].responses, keys);
    },
  );
});
