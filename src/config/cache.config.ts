import { registerAs } from '@nestjs/config';
import { envSchema } from './env.validation';

export default registerAs('cache', () => {
  const env = envSchema.parse(process.env);
  return {
    ttl: env.CACHE_TTL * 1000,
  };
});
