import { Module } from '@nestjs/common';
import { CognitoService } from './cognito.service';
import { AccessTokenGuard } from './access-token.guard';
import { AuthController } from './auth.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthService } from './auth.service';

@Module({
  imports: [PrismaModule],
  controllers: [AuthController],
  providers: [AuthService, CognitoService, AccessTokenGuard],
})
export class AuthModule {}
