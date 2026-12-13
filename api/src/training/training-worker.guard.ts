import { createHash, timingSafeEqual } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class TrainingWorkerGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('TRAINING_WORKER_TOKEN');
    const request = context
      .switchToHttp()
      .getRequest<{ headers: { authorization?: string } }>();
    const supplied =
      request.headers.authorization?.match(/^Bearer +(\S+)$/i)?.[1];
    const digest = (value: string) =>
      createHash('sha256').update(value).digest();
    if (
      !expected ||
      !/^\S+$/.test(expected) ||
      !supplied ||
      !timingSafeEqual(digest(expected), digest(supplied))
    )
      throw new UnauthorizedException('Worker authentication required.');
    return true;
  }
}
