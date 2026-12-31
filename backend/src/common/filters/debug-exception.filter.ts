import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

@Catch()
export class DebugExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status === 500) {
      const errorLog = `
--- 500 Error at ${new Date().toISOString()} ---
Route: ${request.url}
Exception: ${exception instanceof Error ? exception.stack : JSON.stringify(exception)}
--------------------------------------------------
`;
      fs.appendFileSync(path.join(process.cwd(), 'scratch', 'error-log.txt'), errorLog);
      console.error(errorLog);
    }

    if (!response.headersSent) {
      response.status(status).json({
        statusCode: status,
        message: exception instanceof Error ? exception.message : 'Internal server error',
      });
    }
  }
}
