import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorBody } from './api-error.js';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);

/**
 * Refuses any other `Host`, against DNS rebinding: a web page can point its own
 * domain at 127.0.0.1, and with no login, being local is the only protection.
 */
export function localHostOnly(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const host = (req.headers.host ?? '').replace(/:\d+$/, '');
  if (LOCAL_HOSTS.has(host)) return next();
  const body: ApiErrorBody = {
    error: { code: 'VALIDATION_ERROR', message: 'Host não permitido.' },
  };
  res.status(403).json(body);
}
