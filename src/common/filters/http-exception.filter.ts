import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  ConflictException,
} from '@nestjs/common';
import { Response } from 'express';
import { isUniqueViolation } from '../utils/db-error.util';

interface ValidationErrorDetail {
  field: string;
  message: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    // Soft-delete + race on unique email must not leak as 500
    if (isUniqueViolation(exception)) {
      exception = new ConflictException('Email already exists');
    }

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let error = 'Internal Server Error';
    let details: ValidationErrorDetail[] | undefined;

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        error = HttpStatus[statusCode] ?? 'Error';
      } else if (typeof exceptionResponse === 'object') {
        const resp = exceptionResponse as Record<string, unknown>;
        message = (resp.message as string) ?? message;
        error = (resp.error as string) ?? HttpStatus[statusCode] ?? 'Error';

        if (Array.isArray(resp.message)) {
          message = 'Validation failed';
          details = resp.message.map((msg: string) => {
            const match = msg.match(/^(\S+)\s/);
            return {
              field: match?.[1] ?? 'unknown',
              message: msg,
            };
          });
        }
      }
    }

    response.status(statusCode).json({
      statusCode,
      message,
      error,
      ...(details ? { details } : {}),
    });
  }
}
