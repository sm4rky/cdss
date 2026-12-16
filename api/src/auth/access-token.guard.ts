import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import {
  FetchError,
  JwkValidationError,
  JwksValidationError,
  JwtBaseError,
} from 'aws-jwt-verify/error';
import type { AuthenticatedRequest } from '@/auth/authenticated-request';
import { CognitoService } from '@/auth/cognito.service';

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly cognito: CognitoService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const accessToken =
      request.headers.authorization?.match(/^Bearer +(\S+)$/i)?.[1];

    if (!accessToken) {
      throw new UnauthorizedException('A bearer access token is required.');
    }

    try {
      const { sub, exp } = await this.cognito.verifyAccessToken(accessToken);

      if (typeof sub !== 'string' || !sub) {
        throw new UnauthorizedException('The access token is invalid.');
      }

      // Attach the verified identity for the controller.
      request.auth = { sub, accessToken, expiresAt: exp * 1000 };
      return true;
    } catch (error) {
      // Check signing-key failures before the general JWT error.
      if (
        error instanceof FetchError ||
        error instanceof JwkValidationError ||
        error instanceof JwksValidationError
      ) {
        throw new ServiceUnavailableException(
          'Unable to verify the access token.',
        );
      }

      if (error instanceof JwtBaseError) {
        throw new UnauthorizedException('The access token is invalid.');
      }

      throw error;
    }
  }
}
