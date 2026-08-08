import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { TestDatabase } from './postgres';

const noopCache = {
  get: async () => undefined,
  set: async () => undefined,
  del: async () => undefined,
  reset: async () => undefined,
  clear: async () => undefined,
  wrap: async <T>(_key: string, fn: () => Promise<T>) => fn(),
  stores: [],
  store: {
    get: async () => undefined,
    set: async () => undefined,
    del: async () => undefined,
    reset: async () => undefined,
    clear: async () => undefined,
    mget: async () => [],
    mset: async () => undefined,
    mdel: async () => undefined,
    keys: async () => [],
    ttl: async () => 0,
  },
};

export function applyDatabaseEnv(db: TestDatabase): void {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_HOST = db.host;
  process.env.DATABASE_PORT = String(db.port);
  process.env.DATABASE_USER = db.username;
  process.env.DATABASE_PASSWORD = db.password;
  process.env.DATABASE_NAME = db.database;
}

export async function createTestApp(): Promise<INestApplication<App>> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(CACHE_MANAGER)
    .useValue(noopCache)
    .compile();

  const app = moduleFixture.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  return app;
}
