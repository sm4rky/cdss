import type { FastifyRequest } from 'fastify';

export type AuthenticatedRequest = FastifyRequest & {
  auth: {
    sub: string;
    accessToken: string;
    expiresAt?: number;
  };
};
