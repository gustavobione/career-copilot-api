import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/app.factory.js';
import { HiddenTermsService } from '../src/hidden-terms/hidden-terms.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { resetDb } from './db.js';
import { expectDocumentedErrors } from './docs.js';

describe('Termos ocultos (e2e)', () => {
  let app: INestApplication;
  let terms: HiddenTermsService;

  beforeAll(async () => {
    app = await createApp();
    await app.init();
    terms = app.get(HiddenTermsService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDb(app.get(PrismaService));
  });

  const http = () => request(app.getHttpServer());

  const listed = async (): Promise<{ id: number; value: string }[]> =>
    (await http().get('/hidden-terms').expect(200)).body.terms;

  const values = async () => (await listed()).map(({ value }) => value);

  it('começa vazio', async () => {
    const res = await http().get('/hidden-terms').expect(200);
    expect(res.body).toEqual({ terms: [] });
  });

  it('lista na ordem em que entraram, sem repetir grafias', async () => {
    await terms.add(['Zeta Secreta', 'Projeto Lua']);
    await terms.add(['zeta  secretá', 'Acme', 'ACME']);

    const list = await listed();

    expect(list).toEqual(
      ['Zeta Secreta', 'Projeto Lua', 'Acme'].map((value) => ({
        id: expect.any(Number),
        value,
      })),
    );
  });

  it('duas gravações juntas não perdem termo', async () => {
    await Promise.all([terms.add(['Um', 'Dois']), terms.add(['dois', 'Três'])]);

    expect((await values()).map((v) => v.toLowerCase()).sort()).toEqual([
      'dois',
      'três',
      'um',
    ]);
  });

  it('DELETE tira só o termo pedido, e repetir não é erro', async () => {
    await terms.add(['Um', 'Dois', 'Três']);
    const [, second] = await listed();

    await http().delete(`/hidden-terms/${second.id}`).expect(204);
    await http().delete(`/hidden-terms/${second.id}`).expect(204);
    await http().delete('/hidden-terms/2147483647').expect(204);

    expect(await values()).toEqual(['Um', 'Três']);
  });

  it.each(['abc', '0', '-1', '1.5', '1e3', '%20', '99999999999'])(
    'DELETE /hidden-terms/%s → 400',
    async (id) => {
      const res = await http().delete(`/hidden-terms/${id}`).expect(400);

      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toBe('Identificador inválido.');
    },
  );

  it('documenta as rotas e o componente HiddenTerms', async () => {
    const res = await http().get('/docs-json').expect(200);
    const list = res.body.paths['/hidden-terms'];
    const item = res.body.paths['/hidden-terms/{id}'];

    expect(Object.keys(list)).toEqual(['get']);
    expect(Object.keys(item)).toEqual(['delete']);
    expect(
      list.get.responses['200'].content['application/json'].schema,
    ).toEqual({ $ref: '#/components/schemas/HiddenTerms' });
    expectDocumentedErrors(list.get.responses, ['default']);
    expect(item.delete.responses).toHaveProperty('204');
    expectDocumentedErrors(item.delete.responses, ['400', 'default']);
    const schema = res.body.components.schemas.HiddenTerms;
    expect(schema.required).toEqual(['terms']);
    expect(schema.properties.terms.items.required).toEqual(['id', 'value']);
  });
});
