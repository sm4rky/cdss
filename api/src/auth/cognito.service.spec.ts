import { ConfigService } from '@nestjs/config';
import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { CognitoService } from '@/auth/cognito.service';

describe('Cognito userInfo boundary', () => {
  const service = new CognitoService(
    new ConfigService({
      COGNITO_USER_POOL_ID: 'us-east-1_TestPool',
      COGNITO_APP_CLIENT_ID: 'testclient',
      COGNITO_DOMAIN: 'https://example.com',
    }),
  );
  afterEach(() => jest.restoreAllMocks());

  it('accepts only the verified subject and a provider name', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ sub: 'verified', name: 'User', role: 'CLINICIAN' }),
          { headers: { 'Content-Type': 'application/json' } },
        ),
      );
    expect(await service.getProfile('verified', 'synthetic-token')).toEqual({
      name: 'User',
    });
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual({
      Authorization: 'Bearer synthetic-token',
    });
  });
  it('rejects a different subject', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('{"sub":"other"}', {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      service.getProfile('verified', 'synthetic-token'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it.each([{}, { sub: 'verified', name: 42 }])(
    'treats malformed provider data as 503',
    async (body) => {
      jest.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify(body), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      await expect(
        service.getProfile('verified', 'synthetic-token'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    },
  );
  it('treats transport failure as 503', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Network failure'));
    await expect(
      service.getProfile('verified', 'synthetic-token'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
