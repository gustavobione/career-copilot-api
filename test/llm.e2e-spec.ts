import { fileURLToPath } from 'node:url';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { expectDocumentedErrors } from './docs.js';

const fake = fileURLToPath(
  new URL('./fixtures/fake-claude.mjs', import.meta.url),
);

describe('LLM (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp();
    await app.init();
  });

  beforeEach(() => {
    // Never the real program.
    vi.stubEnv('CLAUDE_PATH', fake);
    vi.stubEnv('FAKE_LLM_LOG', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it.each([
    ['plan', { connected: true, message: 'Claude conectado pelo seu plano.' }],
    [
      'logged_out',
      {
        connected: false,
        reason: 'LOGGED_OUT',
        message:
          'O Claude Code está sem login. Entre com a sua conta pela extensão do VS Code.',
      },
    ],
    [
      'console',
      {
        connected: false,
        reason: 'NOT_A_PLAN',
        message:
          'O Claude Code está com um login que cobra por uso. Entre com a conta do seu plano.',
      },
    ],
  ])('GET /llm/status com login %s', async (auth, body) => {
    vi.stubEnv('FAKE_LLM_AUTH', auth);
    const res = await http().get('/llm/status').expect(200);
    expect(res.body).toEqual(body);
  });

  it('GET /llm/status sem o programa', async () => {
    vi.stubEnv('CLAUDE_PATH', `${fake}.nao-existe`);
    const res = await http().get('/llm/status').expect(200);
    expect(res.body).toEqual({
      connected: false,
      reason: 'NOT_INSTALLED',
      message: 'Não achei o Claude Code neste computador.',
    });
  });

  it('documenta a rota e o componente LlmStatus', async () => {
    const res = await http().get('/docs-json').expect(200);
    const { responses } = res.body.paths['/llm/status'].get;
    expect(responses['200'].content['application/json'].schema).toEqual({
      $ref: '#/components/schemas/LlmStatus',
    });
    expectDocumentedErrors(responses, ['default']);
    expect(res.body.components.schemas.LlmStatus.required).toEqual([
      'connected',
      'message',
    ]);
  });
});
