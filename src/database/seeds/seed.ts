import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { config } from 'dotenv';
import { User } from '../../modules/users/entities/user.entity';
import { Tag } from '../../modules/tags/entities/tag.entity';
import { Task } from '../../modules/tasks/entities/task.entity';
import { Comment } from '../../modules/comments/entities/comment.entity';
import { AuditLog } from '../../modules/audit/entities/audit-log.entity';
import { UserRole, UserStatus, TaskStatus } from '../../common/enums';

config();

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

async function seed() {
  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: parseInt(process.env.DATABASE_PORT ?? '5432', 10),
    username: process.env.DATABASE_USER ?? 'cms',
    password: process.env.DATABASE_PASSWORD ?? 'cms',
    database: process.env.DATABASE_NAME ?? 'cms',
    entities: [User, Tag, Task, Comment, AuditLog],
    synchronize: true,
  });

  await dataSource.initialize();
  const userRepo = dataSource.getRepository(User);
  const tagRepo = dataSource.getRepository(Tag);
  const taskRepo = dataSource.getRepository(Task);

  for (const userData of SEED_USERS) {
    const existing = await userRepo.findOne({ where: { id: userData.id } });
    if (!existing) {
      await userRepo.save(userRepo.create(userData));
      console.log(`Created user: ${userData.email} (${userData.id})`);
    } else {
      console.log(`User already exists: ${userData.email}`);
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
  console.log('Seed completed.');
}

seed().catch((error) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
