import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'pg';

@Injectable()
export class DatabaseReadiness {
  private pending?: Promise<boolean>;
  constructor(private readonly config: ConfigService) {}

  check(): Promise<boolean> {
    return (this.pending ??= this.probe().finally(() => {
      this.pending = undefined;
    }));
  }

  private async probe(): Promise<boolean> {
    // Isolate probe timeouts from application queries and pool configuration.
    const client = new Client({
      connectionString: this.config.getOrThrow<string>('DATABASE_URL'),
      connectionTimeoutMillis: 1500,
    });
    client.on('error', () => {}); // Connection errors are represented by readiness, never logged.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        client
          .connect()
          .then(() => client.query('SELECT 1'))
          .then(
            () => true,
            () => false,
          ),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => {
            // pg Client.end destroys the socket while a query is active or connecting.
            void client.end().catch(() => {});
            resolve(false);
          }, 1800);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      await client.end().catch(() => {});
    }
  }
}
