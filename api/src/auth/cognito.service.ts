import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CognitoJwtVerifier } from 'aws-jwt-verify';

@Injectable()
export class CognitoService {
  private readonly verifier;
  private readonly domain: string;

  constructor(config: ConfigService) {
    const domain = new URL(config.getOrThrow<string>('COGNITO_DOMAIN'));
    if (
      domain.protocol !== 'https:' ||
      domain.pathname !== '/' ||
      domain.search ||
      domain.hash ||
      domain.username ||
      domain.password
    ) {
      throw new Error('COGNITO_DOMAIN must be an HTTPS origin.');
    }
    this.domain = domain.origin;
    // Create one verifier and reuse it for incoming requests.
    this.verifier = CognitoJwtVerifier.create({
      userPoolId: config.getOrThrow<string>('COGNITO_USER_POOL_ID'),
      clientId: config.getOrThrow<string>('COGNITO_APP_CLIENT_ID'),
      tokenUse: 'access',
    });
  }

  verifyAccessToken(token: string) {
    return this.verifier.verify(token);
  }

  async getProfile(sub: string, accessToken: string) {
    let response: Response;
    let profile: unknown;
    try {
      response = await fetch(`${this.domain}/oauth2/userInfo`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const contentType = response.headers
          .get('content-type')
          ?.split(';')[0]
          .trim()
          .toLowerCase();
        if (
          contentType !== 'application/json' &&
          !contentType?.endsWith('+json')
        )
          throw new Error('Invalid profile content type');
        profile = await response.json();
      }
    } catch {
      throw new ServiceUnavailableException('Cognito userInfo is unavailable.');
    }
    if (response.status === 401 || response.status === 403)
      throw new UnauthorizedException('Cognito rejected the access token.');
    if (!response.ok)
      throw new ServiceUnavailableException('Cognito userInfo is unavailable.');
    if (
      !profile ||
      typeof profile !== 'object' ||
      !('sub' in profile) ||
      typeof profile.sub !== 'string' ||
      !profile.sub ||
      ('name' in profile && typeof profile.name !== 'string')
    ) {
      throw new ServiceUnavailableException(
        'Cognito returned an invalid profile.',
      );
    }
    if (profile.sub !== sub)
      throw new UnauthorizedException(
        'Cognito subject does not match the access token.',
      );
    return {
      name:
        'name' in profile && typeof profile.name === 'string'
          ? profile.name
          : undefined,
    };
  }
}
