import { trustedProxy } from '@/rate-limit/trusted-proxy';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from '@/app.module';
import { ConfigService } from '@nestjs/config';
import { corsConfig } from '@/cors.config';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      trustProxy: trustedProxy(process.env.API_TRUSTED_PROXY_CIDRS),
    }),
  );

  app.enableShutdownHooks();
  app.enableCors(corsConfig(app.get(ConfigService)));

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.listen(
    3001,
    app.get(ConfigService).get<string>('API_HOST', '127.0.0.1'),
  );
}

void bootstrap();
