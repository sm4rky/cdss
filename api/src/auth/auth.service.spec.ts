import { Test } from '@nestjs/testing';
import { AuthService } from '@/auth/auth.service';
import { CognitoService } from '@/auth/cognito.service';
import { PrismaService } from '@/prisma/prisma.service';
import type { Prisma } from '@/generated/prisma/client';

jest.mock('@/prisma/prisma.service', () => ({ PrismaService: class {} }));

describe('AuthService ensureUser', () => {
  const upsert = jest.fn<Promise<unknown>, [Prisma.UserUpsertArgs]>();
  const getProfile = jest.fn();
  let service: AuthService;
  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: { user: { upsert } } },
        { provide: CognitoService, useValue: { getProfile } },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  it('creates PUBLIC from the verified subject and provider name, without updating role', async () => {
    getProfile.mockResolvedValue({ name: 'Verified Name' });
    upsert.mockResolvedValue({
      id: 'existing-id',
      name: 'Verified Name',
      role: 'CLINICIAN',
    });
    expect(
      await service.ensureUser('verified-sub', 'synthetic-token', 'request-id'),
    ).toEqual({ id: 'existing-id', name: 'Verified Name', role: 'CLINICIAN' });
    expect(getProfile).toHaveBeenCalledWith('verified-sub', 'synthetic-token');
    const args = upsert.mock.calls[0][0];
    expect(args.where).toEqual({ sub: 'verified-sub' });
    expect(args.create).toMatchObject({
      sub: 'verified-sub',
      name: 'Verified Name',
      role: 'PUBLIC',
    });
    expect(args.update).toEqual({ sub: 'verified-sub', name: 'Verified Name' });
    expect(args.select).toEqual({ id: true, name: true, role: true });
  });
  it('preserves the current name when provider name is missing and keeps upsert atomic', async () => {
    getProfile.mockResolvedValue({});
    upsert.mockResolvedValue({
      id: 'existing',
      name: 'Existing',
      role: 'PUBLIC',
    });
    await service.ensureUser('verified-sub', 'synthetic-token', 'request-id');
    expect(upsert.mock.calls[0][0].update).toEqual({
      sub: 'verified-sub',
      name: undefined,
    });
    expect(upsert.mock.calls[0][0].create).toMatchObject({ name: null });
  });
  it('does not write a user when profile verification fails', async () => {
    getProfile.mockRejectedValue(new Error('Profile rejected'));
    await expect(
      service.ensureUser('verified-sub', 'synthetic-token', 'request-id'),
    ).rejects.toThrow('Profile rejected');
    expect(upsert).not.toHaveBeenCalled();
  });
});
