import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';

export type TestDatabase = {
  container: StartedPostgreSqlContainer;
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
};

export async function startPostgres(): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer('postgres:16-alpine')
    .withDatabase('cms')
    .withUsername('cms')
    .withPassword('cms')
    .start();

  return {
    container,
    host: container.getHost(),
    port: container.getPort(),
    username: container.getUsername(),
    password: container.getPassword(),
    database: container.getDatabase(),
  };
}
