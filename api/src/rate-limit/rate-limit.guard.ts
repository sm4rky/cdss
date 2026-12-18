import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { createHash } from 'node:crypto';
import type { FastifyReply } from 'fastify';
import type { AuthenticatedRequest } from '@/auth/authenticated-request';
import { RateLimitStorage } from '@/rate-limit/rate-limit.storage';
import {
  rateLimitPolicy,
  RATE_LIMIT_EXCLUDED_CONTROLLERS,
} from '@/rate-limit/rate-limit.constants';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly storage: RateLimitStorage) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (
      !this.storage.enabled ||
      RATE_LIMIT_EXCLUDED_CONTROLLERS.has(context.getClass().name)
    )
      return true;
    const endpoint = context.getClass().name + '.' + context.getHandler().name;
    const policy = rateLimitPolicy(endpoint);
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const response = context.switchToHttp().getResponse<FastifyReply>();
    const identity = policy.identity === 'ip' ? request.ip : request.auth?.sub;
    if (!identity)
      throw new UnauthorizedException(
        'A verified request identity is required.',
      );
    const hash = createHash('sha256')
      .update(policy.identity + ':' + identity)
      .digest('hex');
    const key = 'cdss:rate-limit:v1:' + policy.name + ':' + hash;
    let record: Awaited<ReturnType<RateLimitStorage['increment']>>;
    try {
      record = await this.storage.increment(key, policy);
    } catch {
      this.storage.warning(
        policy.failClosed
          ? 'Rate-limit storage failure; training creation fails closed'
          : 'Rate-limit storage failure; request fails open',
      );
      if (policy.failClosed)
        throw new ServiceUnavailableException(
          'Training creation is temporarily unavailable. Please retry later.',
        );
      return true;
    }
    response.header('X-RateLimit-Limit', policy.limit);
    response.header(
      'X-RateLimit-Remaining',
      Math.max(0, policy.limit - record.totalHits),
    );
    response.header('X-RateLimit-Reset', record.timeToExpire);
    if (record.isBlocked) {
      response.header('Retry-After', record.timeToBlockExpire);
      throw new ThrottlerException('Too many requests. Please retry later.');
    }
    return true;
  }
}
