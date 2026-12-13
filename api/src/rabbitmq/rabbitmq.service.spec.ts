import { ConfigService } from '@nestjs/config';
import { RabbitmqService } from '@/rabbitmq/rabbitmq.service';
const messageBody = () => ({ value: 1 });
import { connect } from 'amqp-connection-manager';
import { EventEmitter } from 'node:events';
import type { ConfirmChannel } from 'amqplib';

jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

describe('RabbitMQ infrastructure availability', () => {
  async function readyPublisher() {
    const wrapper = Object.assign(new EventEmitter(), {
      close: jest.fn().mockResolvedValue(undefined),
    });
    const channel = Object.assign(new EventEmitter(), {
      assertExchange: jest.fn().mockResolvedValue(undefined),
      publish: jest
        .fn<boolean, Parameters<ConfirmChannel['publish']>>()
        .mockReturnValue(true),
      assertQueue: jest.fn(),
      bindQueue: jest.fn(),
      consume: jest.fn(),
    });
    const connection = Object.assign(new EventEmitter(), {
      createChannel: jest
        .fn<
          typeof wrapper,
          [{ setup: (channel: ConfirmChannel) => Promise<void> }]
        >()
        .mockReturnValue(wrapper),
      isConnected: jest.fn().mockReturnValue(true),
      reconnect: jest.fn(),
      close: jest.fn().mockResolvedValue(undefined),
    });
    jest
      .mocked(connect)
      .mockReturnValue(connection as unknown as ReturnType<typeof connect>);
    const service = new RabbitmqService(
      new ConfigService({
        RABBITMQ_ENABLED: 'true',
        RABBITMQ_URL: 'amqp://localhost',
      }),
    );
    service.onModuleInit();
    await connection.createChannel.mock.calls[0][0].setup(
      channel as unknown as ConfirmChannel,
    );
    return { service, channel, connection };
  }

  it('declares only the exchange and waits for confirmation before reporting success', async () => {
    const { service, channel, connection } = await readyPublisher();
    expect(service.isAvailable()).toBe(true);
    expect(channel.assertQueue).not.toHaveBeenCalled();
    expect(channel.bindQueue).not.toHaveBeenCalled();
    expect(channel.consume).not.toHaveBeenCalled();
    const completed = jest.fn();
    const result = service.publish(messageBody(), 'test.event').then(completed);
    await Promise.resolve();
    expect(completed).not.toHaveBeenCalled();
    const args = channel.publish.mock.calls[0];
    expect(args[3]).toMatchObject({
      mandatory: true,
      persistent: true,
      contentType: 'application/json',
    });
    args[4]!(null, {});
    await result;
    expect(completed).toHaveBeenCalledTimes(1);
    connection.emit('disconnect');
    expect(service.isAvailable()).toBe(false);
    await service.onApplicationShutdown();
  });

  it.each(['nack', 'returned'] as const)(
    'rejects %s publication and removes listeners',
    async (failure) => {
      const { service, channel } = await readyPublisher();
      const message = messageBody();
      const result = service.publish(message, 'test.event');
      if (failure === 'returned')
        channel.emit('return', {
          properties: {
            messageId: channel.publish.mock.calls[0][3]?.messageId,
          },
        });
      channel.publish.mock.calls[0][4]!(
        failure === 'nack' ? new Error('broker nack') : null,
        {},
      );
      await expect(result).rejects.toThrow('failed or unconfirmed');
      expect(channel.listenerCount('return')).toBe(0);
      await service.onApplicationShutdown();
    },
  );

  it('stays disabled by default', async () => {
    const service = new RabbitmqService(new ConfigService({}));
    service.onModuleInit();
    expect(service.isAvailable()).toBe(false);
    await expect(service.publish(messageBody(), 'test.event')).rejects.toThrow(
      'unavailable',
    );
    await service.onApplicationShutdown();
  });

  it('does not await broker availability at startup and closes resources', async () => {
    const wrapper = Object.assign(new EventEmitter(), {
      close: jest.fn().mockResolvedValue(undefined),
    });
    const connection = Object.assign(new EventEmitter(), {
      createChannel: jest.fn().mockReturnValue(wrapper),
      isConnected: jest.fn().mockReturnValue(false),
      close: jest.fn().mockResolvedValue(undefined),
    });
    jest
      .mocked(connect)
      .mockReturnValue(connection as unknown as ReturnType<typeof connect>);
    const service = new RabbitmqService(
      new ConfigService({
        RABBITMQ_ENABLED: 'true',
        RABBITMQ_URL: 'amqp://localhost',
      }),
    );
    expect(service.onModuleInit()).toBeUndefined();
    connection.emit('connectFailed', { err: new Error('unavailable') });
    expect(service.isAvailable()).toBe(false);
    await expect(service.publish(messageBody(), 'test.event')).rejects.toThrow(
      'unavailable',
    );
    await service.onApplicationShutdown();
    expect(wrapper.close).toHaveBeenCalled();
    expect(connection.close).toHaveBeenCalled();
  });
});
