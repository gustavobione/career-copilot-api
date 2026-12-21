import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'YAML_PARSE_ERROR'
  | 'NOT_FOUND'
  | 'TRANSLATION_MISSING'
  | 'INTERNAL';

export interface ApiErrorIssue {
  path: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    issues?: ApiErrorIssue[];
  };
}

export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly issues?: ApiErrorIssue[],
  ) {
    super(message, status);
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.issues && { issues: this.issues }),
      },
    };
  }
}

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.toResponse(exception);
    response.status(status).json(body);
  }

  private toResponse(exception: unknown): {
    status: number;
    body: ApiErrorBody;
  } {
    if (exception instanceof ApiError) {
      return { status: exception.getStatus(), body: exception.toBody() };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status < HttpStatus.INTERNAL_SERVER_ERROR) {
        const code =
          status === HttpStatus.NOT_FOUND ? 'NOT_FOUND' : 'VALIDATION_ERROR';
        return {
          status,
          body: { error: { code, message: exception.message } },
        };
      }
      this.logger.error(exception);
      return { status, body: internalBody() };
    }
    this.logger.error(exception);
    return { status: HttpStatus.INTERNAL_SERVER_ERROR, body: internalBody() };
  }
}

function internalBody(): ApiErrorBody {
  return {
    error: { code: 'INTERNAL', message: 'Erro interno do servidor.' },
  };
}
