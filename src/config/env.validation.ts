import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_HOST: z.string().min(1).default('localhost'),
  DATABASE_PORT: z.coerce.number().int().positive().default(5432),
  DATABASE_USER: z.string().min(1).default('cms'),
  DATABASE_PASSWORD: z.string().min(1).default('cms'),
  DATABASE_NAME: z.string().min(1).default('cms'),
  CACHE_TTL: z.coerce.number().int().positive().default(60),
  JWT_SECRET: z.string().min(16).default('dev-jwt-secret-change-me'),
  JWT_ACCESS_EXPIRES: z.string().min(1).default('15m'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('dev-jwt-refresh-secret-change-me'),
  JWT_REFRESH_EXPIRES: z.string().min(1).default('7d'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Environment validation failed: ${details}`);
  }

  return result.data;
}
