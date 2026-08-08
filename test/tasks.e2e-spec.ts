import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { applyDatabaseEnv, createTestApp } from './helpers/app';
import { createAuthorUser, signinAsAuthor } from './helpers/auth';
import { cleanDb } from './helpers/db';
import { startPostgres, TestDatabase } from './helpers/postgres';

jest.setTimeout(120_000);

const MISSING_TASK_ID = '00000000-0000-4000-8000-000000000099';

describe('Tasks (e2e)', () => {
  let db: TestDatabase;
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let accessToken: string;

  beforeAll(async () => {
    db = await startPostgres();
    applyDatabaseEnv(db);
    app = await createTestApp();
    dataSource = app.get(DataSource);
    await createAuthorUser(app);
    accessToken = await signinAsAuthor(app);
  });

  afterAll(async () => {
    await app?.close();
    await db?.container.stop();
  });

  beforeEach(async () => {
    await cleanDb(dataSource);
  });

  function auth() {
    return { Authorization: `Bearer ${accessToken}` };
  }

  it('POST /tasks creates a task', async () => {
    const response = await request(app.getHttpServer())
      .post('/tasks')
      .set(auth())
      .send({
        title: 'E2E Task',
        content: 'Task content',
        status: 'published',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      id: expect.any(String),
      title: 'E2E Task',
      content: 'Task content',
      status: 'published',
    });
  });

  it('GET /tasks returns list with pagination meta', async () => {
    const created = await request(app.getHttpServer())
      .post('/tasks')
      .set(auth())
      .send({ title: 'Listed Task', content: 'Content', status: 'published' })
      .expect(201);

    const response = await request(app.getHttpServer())
      .get('/tasks')
      .set(auth())
      .expect(200);

    expect(response.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: created.body.id, title: 'Listed Task' }),
      ]),
    );
    expect(response.body.meta).toEqual(
      expect.objectContaining({
        page: expect.any(Number),
        limit: expect.any(Number),
        total: expect.any(Number),
        totalPages: expect.any(Number),
      }),
    );
    expect(response.body.meta.total).toBeGreaterThanOrEqual(1);
  });

  it('GET /tasks/:id returns a single task', async () => {
    const created = await request(app.getHttpServer())
      .post('/tasks')
      .set(auth())
      .send({ title: 'One Task', content: 'Content', status: 'published' })
      .expect(201);

    const response = await request(app.getHttpServer())
      .get(`/tasks/${created.body.id}`)
      .set(auth())
      .expect(200);

    expect(response.body).toMatchObject({
      id: created.body.id,
      title: 'One Task',
      content: 'Content',
    });
  });

  it('PATCH /tasks/:id updates a field', async () => {
    const created = await request(app.getHttpServer())
      .post('/tasks')
      .set(auth())
      .send({ title: 'Before', content: 'Content', status: 'draft' })
      .expect(201);

    const response = await request(app.getHttpServer())
      .patch(`/tasks/${created.body.id}`)
      .set(auth())
      .send({ title: 'After' })
      .expect(200);

    expect(response.body.title).toBe('After');
    expect(response.body.content).toBe('Content');
  });

  it('DELETE /tasks/:id soft-deletes and GET returns 404', async () => {
    const created = await request(app.getHttpServer())
      .post('/tasks')
      .set(auth())
      .send({ title: 'To Delete', content: 'Content', status: 'draft' })
      .expect(201);

    await request(app.getHttpServer())
      .delete(`/tasks/${created.body.id}`)
      .set(auth())
      .expect(204);

    await request(app.getHttpServer())
      .get(`/tasks/${created.body.id}`)
      .set(auth())
      .expect(404);
  });

  it('POST /tasks with invalid body returns 400', async () => {
    await request(app.getHttpServer())
      .post('/tasks')
      .set(auth())
      .send({ content: 'Missing title' })
      .expect(400);
  });

  it('GET /tasks/:id with missing id returns 404', async () => {
    await request(app.getHttpServer())
      .get(`/tasks/${MISSING_TASK_ID}`)
      .set(auth())
      .expect(404);
  });

  it('PATCH and DELETE missing id return 404', async () => {
    await request(app.getHttpServer())
      .patch(`/tasks/${MISSING_TASK_ID}`)
      .set(auth())
      .send({ title: 'Nope' })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/tasks/${MISSING_TASK_ID}`)
      .set(auth())
      .expect(404);
  });

  it('GET /tasks supports pagination meta', async () => {
    for (let i = 1; i <= 3; i += 1) {
      await request(app.getHttpServer())
        .post('/tasks')
        .set(auth())
        .send({
          title: `Page Task ${i}`,
          content: `Content ${i}`,
          status: 'published',
        })
        .expect(201);
    }

    const response = await request(app.getHttpServer())
      .get('/tasks')
      .query({ page: 1, limit: 2 })
      .set(auth())
      .expect(200);

    expect(response.body.data.length).toBeLessThanOrEqual(2);
    expect(response.body.meta).toMatchObject({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
  });
});
