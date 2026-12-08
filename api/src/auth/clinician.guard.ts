import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import type { AuthenticatedRequest } from '@/auth/authenticated-request';

export type ClinicianRequest = AuthenticatedRequest & { actorId: string };
@Injectable()
export class ClinicianGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ClinicianRequest>();
    const user = await this.prisma.user.findUnique({
      where: { sub: request.auth.sub },
    });
    if (user?.role !== 'CLINICIAN')
      throw new ForbiddenException('A CLINICIAN account is required.');
    request.actorId = user.id;
    return true;
  }
}
