import { registerAs } from '@nestjs/config';
import { envSchema } from './env.validation';

export default registerAs('database', () => {
  const env = envSchema.parse(process.env);
  return {
    host: env.DATABASE_HOST,
    port: env.DATABASE_PORT,
    username: env.DATABASE_USER,
    password: env.DATABASE_PASSWORD,
    name: env.DATABASE_NAME,
  };
});
