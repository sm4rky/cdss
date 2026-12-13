import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';

// Internal failures must not log database exceptions, payloads or stack traces.
@Catch()
export class TrainingInternalFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<{
      status: (code: number) => { send: (body: unknown) => unknown };
    }>();
    if (error instanceof HttpException) {
      const body = error.getResponse();
      response
        .status(error.getStatus())
        .send(
          typeof body === 'string'
            ? { statusCode: error.getStatus(), message: body }
            : body,
        );
      return;
    }
    const unavailable = {
      statusCode: 503,
      code: 'TRAINING_TEMPORARILY_UNAVAILABLE',
      message: 'Training service temporarily unavailable.',
    };
    response.status(503).send(unavailable);
  }
}
