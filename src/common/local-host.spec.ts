import type { Request, Response } from 'express';
import { localHostOnly } from './local-host.js';

function run(host: string | undefined) {
  const next = vi.fn();
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  localHostOnly(
    { headers: { host } } as Request,
    res as unknown as Response,
    next,
  );
  return { next, res };
}

describe('localHostOnly', () => {
  it.each(['localhost', 'localhost:3001', '127.0.0.1', '127.0.0.1:3901'])(
    'deixa passar %s',
    (host) => {
      expect(run(host).next).toHaveBeenCalledOnce();
    },
  );

  it.each([undefined, '', 'evil.example:3001', 'localhost.evil.example'])(
    'recusa %s',
    (host) => {
      const { next, res } = run(host);
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith({
        error: { code: 'VALIDATION_ERROR', message: 'Host não permitido.' },
      });
    },
  );
});
