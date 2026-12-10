import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import type { AuthenticatedRequest } from '@/auth/authenticated-request';
@Injectable()
export class OptionalAccessTokenGuard implements CanActivate {
  constructor(private readonly access: AccessTokenGuard) {}
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.headers.authorization === undefined
      ? true
      : this.access.canActivate(context);
  }
}
