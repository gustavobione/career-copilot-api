import { readFileSync } from 'node:fs';
import { type INestApplication, Logger } from '@nestjs/common';
import { chromium } from 'playwright';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { LANGUAGES } from '../src/profile/languages.js';
import { parseProfileYaml } from '../src/profile/profile.yaml.js';
import { PdfService } from '../src/resume/pdf.service.js';
import { resetDb } from './db.js';
import { expectDocumentedErrors } from './docs.js';

const example = readFileSync(
  new URL('../examples/profile.example.yaml', import.meta.url),
  'utf8',
);

// A PDF request may have to start Chromium first.
describe('Resume (e2e)', { timeout: 60_000 }, () => {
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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const importExample = () =>
    http().post('/profile/import').send({ yaml: example }).expect(201);

  it('lista as variantes do exemplo', async () => {
    await importExample();

    const res = await http().get('/resumes/variants').expect(200);
    expect(res.body).toEqual([
      { id: 'qa-pt', name: 'QA PT', lang: 'pt-BR' },
      { id: 'front-en', name: 'Front-end EN', lang: 'en' },
    ]);
  });

  it('sem perfil, a lista é vazia', async () => {
    const res = await http().get('/resumes/variants').expect(200);
    expect(res.body).toEqual([]);
  });

  it('perfil salvo que não passa no schema → a lista é 500, não vazia', async () => {
    await prisma.profile.create({ data: { id: 1, data: { identity: {} } } });
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

    const res = await http().get('/resumes/variants').expect(500);
    expect(res.body.error.code).toBe('INTERNAL');
  });

  it('HTML de qa-pt → 200, text/html e o conteúdo da variante', async () => {
    await importExample();

    const res = await http().get('/resumes/variants/qa-pt/html').expect(200);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(res.text).toMatch(/^<!DOCTYPE html>\n<html lang="pt-BR">/);
    expect(res.text).toContain('<h1>Ana Exemplo</h1>');
    expect(res.text).toContain('Analista de QA');
  });

  it('PDF de qa-pt → 200, application/pdf e corpo começa com %PDF', async () => {
    await importExample();

    const res = await http().get('/resumes/variants/qa-pt/pdf').expect(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe(
      'inline; filename="cv-qa-pt.pdf"',
    );
    expect(res.body.subarray(0, 4).toString()).toBe('%PDF');
  });

  describe.each(['html', 'pdf'])('rota %s com erro', (format) => {
    const expectJsonError = async (id: string, status: number) => {
      const res = await http()
        .get(`/resumes/variants/${id}/${format}`)
        .expect(status);
      expect(res.headers['content-type']).toMatch(/^application\/json/);
      expect(res.headers['content-disposition']).toBeUndefined();
      return res.body.error;
    };

    it('variante inexistente → 404 NOT_FOUND', async () => {
      await importExample();

      const error = await expectJsonError('nao-existe', 404);
      expect(error.code).toBe('NOT_FOUND');
    });

    it('sem perfil → 404 NOT_FOUND', async () => {
      const error = await expectJsonError('qa-pt', 404);
      expect(error.code).toBe('NOT_FOUND');
    });

    it('variante en sem tradução → 422 TRANSLATION_MISSING', async () => {
      const profile = parseProfileYaml(example);
      const bullet = profile.experiences[1].bullets[0];
      delete bullet.translations?.en?.text;
      await http().put('/profile').send(profile).expect(200);

      const error = await expectJsonError('front-en', 422);
      expect(error.code).toBe('TRANSLATION_MISSING');
      expect(error.issues).toEqual([
        { path: bullet.id, message: expect.stringContaining('"en"') },
      ]);
    });
  });

  it('sem o Chromium instalado → 500 INTERNAL com o comando de instalação', async () => {
    await importExample();
    // Drops the browser a previous test may have left running.
    await app.get(PdfService).onModuleDestroy();
    vi.spyOn(chromium, 'launch').mockRejectedValue(
      new Error("browserType.launch: Executable doesn't exist at chrome.exe"),
    );
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

    const res = await http().get('/resumes/variants/qa-pt/pdf').expect(500);
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(res.body.error.code).toBe('INTERNAL');
    expect(res.body.error.message).toContain('npx playwright install chromium');
  });

  it('GET /docs-json descreve as rotas de currículo', async () => {
    const { body } = await http().get('/docs-json').expect(200);
    const content = (path: string) =>
      body.paths[path].get.responses['200'].content;

    const list = content('/resumes/variants')['application/json'].schema;
    expect(list.type).toBe('array');
    expect(list.items.required).toEqual(['id', 'name', 'lang']);
    expect(list.items.properties).toEqual({
      id: { type: 'string' },
      name: { type: 'string' },
      lang: { type: 'string', enum: [...LANGUAGES] },
    });
    expect(content('/resumes/variants/{id}/html')).toEqual({
      'text/html': { schema: { type: 'string' } },
    });
    expect(content('/resumes/variants/{id}/pdf')).toEqual({
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
    });
  });

  it.each([
    ['/resumes/variants', ['default']],
    ['/resumes/variants/{id}/html', ['404', '422', 'default']],
    ['/resumes/variants/{id}/pdf', ['404', '422', 'default']],
  ])('GET /docs-json documenta os erros de %s', async (path, keys) => {
    const { body } = await http().get('/docs-json').expect(200);

    expectDocumentedErrors(body.paths[path].get.responses, keys);
  });
});
