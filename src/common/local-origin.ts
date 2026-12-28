import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorBody } from './api-error.js';

/** Methods that change nothing. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Where the web app answers. */
export function webOrigins(): string[] {
  const port = process.env.WEB_PORT || '3000';
  return [`http://localhost:${port}`, `http://127.0.0.1:${port}`];
}

/**
 * Refuses a change asked by another site. CORS only hides the answer: a page
 * can still send a form, or a POST with no body, without any preflight.
 * No `Origin` means no browser page: the web app's server or a local tool.
 */
export function localOriginOnly(allowed: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const { origin, host } = req.headers;
    if (
      SAFE_METHODS.has(req.method) ||
      origin === undefined ||
      // The API itself, whose `/docs` page calls it; `localHostOnly` vets `Host`.
      origin === `http://${host}` ||
      allowed.includes(origin)
    ) {
      return next();
    }
    const body: ApiErrorBody = {
      error: { code: 'VALIDATION_ERROR', message: 'Origem não permitida.' },
    };
    res.status(403).json(body);
  };
}
