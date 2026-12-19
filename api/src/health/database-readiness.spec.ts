import { ConfigService } from '@nestjs/config';
import { DatabaseReadiness } from './database-readiness';
import { Client } from 'pg';
jest.mock('pg', () => ({ Client: jest.fn() }));
describe('DatabaseReadiness', () => {
  const connect = jest.fn(),
    query = jest.fn(),
    end = jest.fn();
  beforeEach(() => {
    jest.useFakeTimers();
    connect.mockReset().mockResolvedValue(undefined);
    query.mockReset().mockResolvedValue({ rows: [] });
    end.mockReset().mockResolvedValue(undefined);
    (Client as unknown as jest.Mock).mockImplementation(() => ({
      connect,
      query,
      end,
      on: jest.fn(),
    }));
  });
  afterEach(() => jest.useRealTimers());
  const service = () =>
    new DatabaseReadiness(
      new ConfigService({ DATABASE_URL: 'postgresql://localhost/test' }),
    );
  it('shares a stalled query, closes it on timeout, then recovers', async () => {
    query.mockImplementationOnce(() => new Promise(() => {}));
    const db = service();
    const a = db.check(),
      b = db.check();
    expect(a).toBe(b);
    await jest.advanceTimersByTimeAsync(1800);
    expect(await a).toBe(false);
    expect(end).toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(1);
    expect(await db.check()).toBe(true);
    expect(query).toHaveBeenCalledTimes(2);
  });
  it('cleans up connection failures and permits retry', async () => {
    connect.mockRejectedValueOnce(new Error('secret'));
    const db = service();
    expect(await db.check()).toBe(false);
    expect(await db.check()).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });
  it('handles late query rejection after timeout', async () => {
    let reject!: (error: Error) => void;
    query.mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
    const pending = service().check();
    await jest.advanceTimersByTimeAsync(1800);
    expect(await pending).toBe(false);
    reject(new Error('late failure'));
    await Promise.resolve();
  });
});
