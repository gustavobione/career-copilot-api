import {
  Logger,
  MethodNotAllowedException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApiError, ApiErrorFilter } from './api-error.js';

function run(exception: unknown) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({ getResponse: () => ({ status }) }),
  };
  new ApiErrorFilter().catch(exception, host as never);
  return { status: status.mock.calls[0][0], body: json.mock.calls[0][0] };
}

describe('ApiErrorFilter', () => {
  it('serializes ApiError with issues', () => {
    const issues = [{ path: 'identity.email', message: 'Invalid email' }];
    const { status, body } = run(
      new ApiError(400, 'VALIDATION_ERROR', 'Perfil inválido', issues),
    );
    expect(status).toBe(400);
    expect(body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Perfil inválido', issues },
    });
  });

  it('omits issues when there are none', () => {
    const { body } = run(new ApiError(404, 'NOT_FOUND', 'Sem perfil'));
    expect(body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Sem perfil' },
    });
  });

  it('turns unknown errors into a generic 500 INTERNAL without leaking details', () => {
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const { status, body } = run(new Error('secret db password'));
    expect(logError).toHaveBeenCalledOnce();
    logError.mockRestore();
    expect(status).toBe(500);
    expect(body.error.code).toBe('INTERNAL');
    expect(JSON.stringify(body)).not.toContain('secret');
  });

  it.each([
    ['413', new PayloadTooLargeException('Arquivo grande demais'), 413],
    ['405', new MethodNotAllowedException('Método não permitido'), 405],
    ['422', new UnprocessableEntityException('Entidade inválida'), 422],
  ])('keeps status of %s HttpException as VALIDATION_ERROR', (_n, ex, code) => {
    const { status, body } = run(ex);
    expect(status).toBe(code);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.message).toBe(ex.message);
  });

  it('keeps 5xx HttpException status as INTERNAL without leaking its message', () => {
    const logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const { status, body } = run(
      new ServiceUnavailableException('db host 10.0.0.5 down'),
    );
    expect(logError).toHaveBeenCalledOnce();
    logError.mockRestore();
    expect(status).toBe(503);
    expect(body.error.code).toBe('INTERNAL');
    expect(JSON.stringify(body)).not.toContain('10.0.0.5');
  });
});
