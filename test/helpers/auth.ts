import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import request from 'supertest';
import { App } from 'supertest/types';
import { hashPassword } from '../../src/modules/auth/auth.utils';
import { User } from '../../src/modules/users/entities/user.entity';
import { UserRole, UserStatus } from '../../src/common/enums';

export const E2E_AUTHOR_EMAIL = 'author-e2e@test.local';
export const E2E_AUTHOR_PASSWORD = 'Password123!';

export async function createAuthorUser(app: INestApplication): Promise<User> {
  const usersRepo = app.get<Repository<User>>(getRepositoryToken(User));
  const passwordHash = await hashPassword(E2E_AUTHOR_PASSWORD);

  const user = usersRepo.create({
    name: 'E2E Author',
    email: E2E_AUTHOR_EMAIL,
    passwordHash,
    role: UserRole.AUTHOR,
    status: UserStatus.ACTIVE,
  });

  return usersRepo.save(user);
}

export async function signinAsAuthor(
  app: INestApplication<App>,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post('/auth/signin')
    .send({
      email: E2E_AUTHOR_EMAIL,
      password: E2E_AUTHOR_PASSWORD,
    })
    .expect(200);

  return response.body.accessToken as string;
}
