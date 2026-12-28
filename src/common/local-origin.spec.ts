import type { Request, Response } from 'express';
import { localOriginOnly, webOrigins } from './local-origin.js';

function run(method: string, origin?: string) {
  const next = vi.fn();
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  localOriginOnly(['http://localhost:3000'])(
    { method, headers: { host: 'localhost:3001', origin } } as Request,
    res as unknown as Response,
    next,
  );
  return { next, res };
}

describe('webOrigins', () => {
  it('usa a porta 3000 sem WEB_PORT', () => {
    vi.stubEnv('WEB_PORT', '');
    expect(webOrigins()).toEqual([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
    vi.unstubAllEnvs();
  });

  it('usa a porta de WEB_PORT', () => {
    vi.stubEnv('WEB_PORT', '3777');
    expect(webOrigins()).toEqual([
      'http://localhost:3777',
      'http://127.0.0.1:3777',
    ]);
    vi.unstubAllEnvs();
  });
});

describe('localOriginOnly', () => {
  it.each([undefined, 'http://localhost:3000', 'http://localhost:3001'])(
    'deixa passar POST com Origin %s',
    (origin) => {
      expect(run('POST', origin).next).toHaveBeenCalledOnce();
    },
  );

  it.each(['GET', 'HEAD', 'OPTIONS'])('não olha a origem de %s', (method) => {
    expect(run(method, 'http://evil.example').next).toHaveBeenCalledOnce();
  });

  it.each([
    ['POST', 'http://evil.example'],
    ['POST', 'null'],
    ['POST', ''],
    ['PUT', 'http://localhost:5000'],
    ['PATCH', 'https://localhost:3001'],
    ['DELETE', 'http://localhost.evil.example:3000'],
  ])('recusa %s com Origin "%s"', (method, origin) => {
    const { next, res } = run(method, origin);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({
      error: { code: 'VALIDATION_ERROR', message: 'Origem não permitida.' },
    });
  });
});
