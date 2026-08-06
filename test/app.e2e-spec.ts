import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('App (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('requires Bearer access token', () => {
    return request(app.getHttpServer()).get('/tasks').expect(401);
  });

  it('allows public signup route without token', () => {
    return request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        name: 'E2E User',
        email: `e2e-${Date.now()}@example.com`,
        password: 'Password123!',
      })
      .expect(201);
  });
});
