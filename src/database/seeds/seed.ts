import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { config } from 'dotenv';
import { User } from '../../modules/users/entities/user.entity';
import { Tag } from '../../modules/tags/entities/tag.entity';
import { Task } from '../../modules/tasks/entities/task.entity';
import { Comment } from '../../modules/comments/entities/comment.entity';
import { AuditLog } from '../../modules/audit/entities/audit-log.entity';
import { RefreshToken } from '../../modules/auth/entities/refresh-token.entity';
import { PasswordResetToken } from '../../modules/auth/entities/password-reset-token.entity';
import { UserRole, UserStatus, TaskStatus } from '../../common/enums';
import { envSchema } from '../../config/env.validation';
import { hashPassword } from '../../modules/auth/auth.utils';

config();
const env = envSchema.parse(process.env);

const SEED_PASSWORD = 'Password123!';

const SEED_USERS = [
  {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Admin User',
    email: 'admin@cms.local',
    role: UserRole.ADMIN,
    status: UserStatus.ACTIVE,
  },
  {
    id: '00000000-0000-0000-0000-000000000002',
    name: 'Author User',
    email: 'author@cms.local',
    role: UserRole.AUTHOR,
    status: UserStatus.ACTIVE,
  },
  {
    id: '00000000-0000-0000-0000-000000000003',
    name: 'Regular User',
    email: 'user@cms.local',
    role: UserRole.USER,
    status: UserStatus.ACTIVE,
  },
];

async function ensureIndexes(dataSource: DataSource) {
  // Drop legacy global UNIQUE on email (conflicts with soft-delete re-register)
  await dataSource.query(`
    DO $$
    DECLARE r record;
    BEGIN
      FOR r IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.conrelid = 'users'::regclass
          AND c.contype = 'u'
          AND a.attname = 'email'
      LOOP
        EXECUTE format('ALTER TABLE users DROP CONSTRAINT %I', r.conname);
      END LOOP;
    END $$;
  `);

  await dataSource.query(`
    DROP INDEX IF EXISTS "UQ_97672ac88f789774dd47f7c8be3";
  `);

  await dataSource.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS "UQ_users_email_active"
      ON users (email) WHERE "deletedAt" IS NULL;
  `);

  // Deduplicate before unique tokenHash indexes (from older non-unique schema)
  await dataSource.query(`
    DELETE FROM refresh_tokens a
    USING refresh_tokens b
    WHERE a."tokenHash" = b."tokenHash" AND a.id < b.id;
  `);
  await dataSource.query(`
    DELETE FROM password_reset_tokens a
    USING password_reset_tokens b
    WHERE a."tokenHash" = b."tokenHash" AND a.id < b.id;
  `);

  await dataSource.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS "UQ_refresh_tokens_token_hash"
      ON refresh_tokens ("tokenHash");
  `);
  await dataSource.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS "UQ_password_reset_tokens_token_hash"
      ON password_reset_tokens ("tokenHash");
  `);
}

async function seed() {
  const dataSource = new DataSource({
    type: 'postgres',
    host: env.DATABASE_HOST,
    port: env.DATABASE_PORT,
    username: env.DATABASE_USER,
    password: env.DATABASE_PASSWORD,
    database: env.DATABASE_NAME,
    entities: [
      User,
      Tag,
      Task,
      Comment,
      AuditLog,
      RefreshToken,
      PasswordResetToken,
    ],
    synchronize: true,
  });

  await dataSource.initialize();
  await ensureIndexes(dataSource);

  const userRepo = dataSource.getRepository(User);
  const tagRepo = dataSource.getRepository(Tag);
  const taskRepo = dataSource.getRepository(Task);
  const passwordHash = await hashPassword(SEED_PASSWORD);

  for (const userData of SEED_USERS) {
    const existing = await userRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id: userData.id })
      .getOne();

    if (!existing) {
      await userRepo.save(
        userRepo.create({
          ...userData,
          passwordHash,
        }),
      );
      console.log(`Created user: ${userData.email} (${userData.id})`);
    } else {
      existing.passwordHash = passwordHash;
      existing.name = userData.name;
      existing.email = userData.email;
      existing.role = userData.role;
      existing.status = userData.status;
      await userRepo.save(existing);
      console.log(`Updated user: ${userData.email}`);
    }
  }

  let tag = await tagRepo.findOne({ where: { name: 'nestjs' } });
  if (!tag) {
    tag = await tagRepo.save(tagRepo.create({ name: 'nestjs' }));
    console.log('Created tag: nestjs');
  }

  const authorId = SEED_USERS[1].id;
  let task = await taskRepo.findOne({
    where: { title: 'Welcome to CMS' },
  });

  if (!task) {
    task = await taskRepo.save(
      taskRepo.create({
        title: 'Welcome to CMS',
        content: '# Hello\n\nThis is a sample **markdown** task.',
        status: TaskStatus.PUBLISHED,
        authorId,
        tags: [tag],
      }),
    );
    console.log('Created sample task: Welcome to CMS');
  }

  await dataSource.destroy();
  console.log(`Seed completed. Default password for seed users: ${SEED_PASSWORD}`);
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
