import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { hideAgain } from '../src/cv-import/hide.js';
import { renderResumeHtml } from '../src/resume/resume-html.js';
import { PdfService } from '../src/resume/pdf.service.js';
import { expectDocumentedErrors } from './docs.js';
import { makeProfile } from './fixtures/profile.js';

const MEGABYTE = 1024 * 1024;

// Real Chromium builds the PDF: the timeout covers a cold start.
describe('Importar CV (e2e)', { timeout: 60_000 }, () => {
  let app: INestApplication;
  let pdf: Buffer;

  beforeAll(async () => {
    const profile = makeProfile();
    profile.identity.phone = '(81) 90000-0000';
    profile.identity.links = [
      { label: 'GitHub', url: 'https://github.com/anaexemplo' },
    ];
    // The owner's city, written again in the body.
    profile.projects[0].description = 'Agenda de estudos em Recife-PE.';
    const printer = new PdfService();
    pdf = await printer.render(renderResumeHtml(profile, 'qa-pt'));
    await printer.onModuleDestroy();

    app = await createApp();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  const send = (body: Buffer, type = 'application/pdf') =>
    http()
      .post('/cv-import/pdf')
      .set('Content-Type', type)
      // Or superagent would serialize the bytes as JSON.
      .serialize((bytes) => bytes as string)
      .send(body as unknown as string);

  it('devolve o texto do CV sem os dados pessoais', async () => {
    const res = await send(pdf).expect(200);

    expect(res.body.lang).toBe('pt-BR');
    expect(res.body.text).toContain('Testei C# & .NET <API>.');
    expect(res.body.text).toContain('Publiquei o app.');
    expect(res.body.text).not.toMatch(
      /\bAna\b|Exemplo|example\.com|90000|github|Recife/i,
    );
    expect(res.body.identity).toEqual({
      name: 'Ana Exemplo',
      location: 'Recife-PE',
      email: 'ana@example.com',
      phone: '(81) 90000-0000',
      links: [{ label: 'GitHub', url: 'https://github.com/anaexemplo' }],
    });
    // What the owner confirms is what will be sent.
    expect(hideAgain(res.body.text, res.body.hidden)).toEqual({
      text: res.body.text,
      hidden: res.body.hidden,
    });
    expect(res.body.hidden).toContainEqual({
      placeholder: '[EMAIL_1]',
      value: 'ana@example.com',
      kind: 'EMAIL',
    });
  });

  it.each([
    [
      'maior que 5 MB',
      Buffer.alloc(5 * MEGABYTE + 1),
      413,
      'O PDF tem mais de 5 MB.',
    ],
    [
      'de 5 MB que não é PDF',
      Buffer.alloc(5 * MEGABYTE),
      422,
      'Este arquivo não é um PDF válido.',
    ],
    ['vazio', Buffer.alloc(0), 422, 'Este arquivo não é um PDF válido.'],
  ])('arquivo %s', async (_, body, status, message) => {
    const res = await send(body).expect(status);
    expect(res.body.error).toEqual({
      code: status === 413 ? 'VALIDATION_ERROR' : 'PDF_UNREADABLE',
      message,
    });
  });

  it.each(['text/plain', 'application/octet-stream', 'application/json'])(
    'corpo %s → 415',
    async (type) => {
      const res = await send(Buffer.from('{}'), type).expect(415);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    },
  );

  it('recusa multipart/form-data', async () => {
    const res = await http()
      .post('/cv-import/pdf')
      .attach('file', pdf, 'cv.pdf')
      .expect(415);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('o limite do JSON continua com o próprio 413', async () => {
    const res = await http()
      .post('/cv-import/pdf')
      .send({ text: 'a'.repeat(2 * MEGABYTE) })
      .expect(413);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).not.toContain('PDF');
  });

  it.each(['http://localhost:3000', 'http://127.0.0.1:3000'])(
    'aceita o preflight de %s',
    async (origin) => {
      const res = await preflight(origin).expect(204);
      expect(res.headers['access-control-allow-origin']).toBe(origin);
    },
  );

  it('nega o preflight de outra origem', async () => {
    const res = await preflight('https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  const preflight = (origin: string) =>
    http()
      .options('/cv-import/pdf')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type');

  it('documenta a rota, o corpo e o componente CvText', async () => {
    const res = await http().get('/docs-json').expect(200);
    const route = res.body.paths['/cv-import/pdf'].post;

    expect(route.requestBody.content).toEqual({
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
    });
    expect(route.responses['200'].content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/CvText',
    });
    expectDocumentedErrors(route.responses, ['413', '415', '422', 'default']);
    expect(res.body.components.schemas.CvText.required).toEqual([
      'lang',
      'text',
      'hidden',
      'identity',
    ]);
  });
});
