import {
  Injectable,
  Logger,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect } from 'amqp-connection-manager';
import type {
  AmqpConnectionManager,
  ChannelWrapper,
} from 'amqp-connection-manager';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { rabbitmqConfig } from '@/rabbitmq/rabbitmq.config';
import { randomUUID } from 'node:crypto';

@Injectable()
export class RabbitmqService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(RabbitmqService.name);
  private readonly settings;
  private connection?: AmqpConnectionManager;
  private wrapper?: ChannelWrapper;
  private channel?: ConfirmChannel;
  private closing = false;
  private recoveryTimer?: NodeJS.Timeout;

  constructor(config: ConfigService) {
    this.settings = rabbitmqConfig(config);
  }

  onModuleInit(): void {
    if (!this.settings.enabled) {
      this.logger.log('RabbitMQ disabled');
      return;
    }
    // Never await a connection during API startup.
    this.connection = connect([this.settings.url!], {
      heartbeatIntervalInSeconds: this.settings.heartbeat,
      reconnectTimeInSeconds: this.settings.reconnectDelay,
      connectionOptions: { timeout: this.settings.connectionTimeout * 1000 },
    });
    this.connection.on('connect', () =>
      this.logger.log('RabbitMQ connection established'),
    );
    this.connection.on('connectFailed', () => {
      this.logger.warn('RabbitMQ connection failed; retrying');
    });
    this.connection.on('disconnect', () => {
      this.channel = undefined;
      this.logger.warn('RabbitMQ connection lost; reconnecting');
    });
    this.wrapper = this.connection.createChannel({
      confirm: true,
      setup: async (channel: ConfirmChannel) => {
        channel.on('close', () => {
          if (this.channel === channel) this.channel = undefined;
          this.recoverChannel();
        });
        await channel.assertExchange(this.settings.exchange, 'topic', {
          durable: true,
        });
        this.channel = channel;
        this.logger.log('RabbitMQ exchange ready for publishing');
      },
    });
    this.wrapper.on('error', () => {
      this.channel = undefined;
      this.recoverChannel();
      this.logger.error(
        'RabbitMQ channel setup failed; check topology and permissions',
      );
    });
  }

  private recoverChannel(): void {
    if (this.closing || this.recoveryTimer) return;
    this.recoveryTimer = setTimeout(() => {
      this.recoveryTimer = undefined;
      if (!this.closing) this.connection?.reconnect();
    }, this.settings.reconnectDelay * 1000);
    this.recoveryTimer.unref();
  }

  isAvailable(): boolean {
    return !!this.channel && !!this.connection?.isConnected();
  }

  async ensureTrainingQueue(queue: string): Promise<void> {
    const channel = this.channel;
    if (!channel || !this.isAvailable())
      throw new Error('RabbitMQ unavailable');
    await channel.assertQueue(queue, {
      durable: true,
      arguments: {
        'x-dead-letter-exchange': this.settings.exchange,
        'x-dead-letter-routing-key': 'training.retry',
      },
    });
    await channel.bindQueue(queue, this.settings.exchange, 'training.run');
    await channel.assertQueue(`${queue}.retry`, {
      durable: true,
      arguments: {
        'x-message-ttl': 30000,
        'x-dead-letter-exchange': this.settings.exchange,
        'x-dead-letter-routing-key': 'training.run',
      },
    });
    await channel.bindQueue(
      `${queue}.retry`,
      this.settings.exchange,
      'training.retry',
    );
  }

  publish(message: object, routingKey: string): Promise<void> {
    const channel = this.channel;
    if (!channel || !this.isAvailable()) {
      return Promise.reject(new Error('RabbitMQ unavailable'));
    }
    const messageId = randomUUID();
    // Use the active confirm channel directly: never buffer offline publications.
    return new Promise((resolve, reject) => {
      let returned = false;
      const onReturn = (delivery: ConsumeMessage) => {
        if (delivery.properties.messageId === messageId) returned = true;
      };
      const finish = (error?: Error | null) => {
        clearTimeout(timer);
        channel.removeListener('return', onReturn);
        if (error || returned)
          reject(new Error('RabbitMQ publication failed or unconfirmed'));
        else resolve();
      };
      const timer = setTimeout(
        () => finish(new Error('Confirm timeout')),
        10000,
      );
      channel.on('return', onReturn);
      try {
        channel.publish(
          this.settings.exchange,
          routingKey,
          Buffer.from(JSON.stringify(message), 'utf8'),
          {
            persistent: true,
            mandatory: true,
            contentType: 'application/json',
            contentEncoding: 'utf-8',
            messageId: messageId,
          },
          finish,
        );
      } catch {
        finish(new Error('Publication failed'));
      }
    });
  }

  async onApplicationShutdown(): Promise<void> {
    this.closing = true;
    clearTimeout(this.recoveryTimer);
    this.channel = undefined;
    try {
      await this.wrapper?.close();
    } finally {
      await this.connection?.close();
    }
    this.logger.log('RabbitMQ resources closed');
  }
}
