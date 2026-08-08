import { DataSource } from 'typeorm';

const CONTENT_TABLES = [
  'task_tags',
  'comments',
  'tasks',
  'tags',
  'audit_logs',
  'refresh_tokens',
  'password_reset_tokens',
];

export async function cleanDb(dataSource: DataSource): Promise<void> {
  await dataSource.query(
    `TRUNCATE TABLE ${CONTENT_TABLES.join(', ')} RESTART IDENTITY CASCADE`,
  );
}
