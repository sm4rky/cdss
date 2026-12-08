import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { CognitoService } from '@/auth/cognito.service';
import { randomUUID } from 'node:crypto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly cognito: CognitoService,
  ) {}

  async ensureUser(sub: string, accessToken: string, requestId: string) {
    const { name } = await this.cognito.getProfile(sub, accessToken);
    const id = randomUUID();
    // PostgreSQL upsert uses the existing unique sub constraint, including concurrent logins.
    const user = await this.prisma.user.upsert({
      where: { sub },
      create: { id: id, sub, name: name ?? null, role: 'PUBLIC' },
      // Keep the update nonempty even if Cognito has no name, so Prisma can use a native upsert.
      update: { sub, name },
      select: { id: true, name: true, role: true },
    });
    if (user.id === id)
      this.logger.log({
        event: 'user_created',
        requestId,
        outcome: 'success',
        userId: user.id,
      });
    return user;
  }

  async getCurrentUser(sub: string) {
    // Find the IBCS account linked to the verified Cognito subject.
    const user = await this.prisma.user.findUnique({
      where: { sub },
      select: { id: true, name: true, role: true },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    return user;
  }
}
