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
  PASSWORD_RESET_EXPIRES: z.string().min(1).default('1h'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  APP_URL: z.string().min(1).default('http://localhost:3000'),
  RESEND_API_KEY: z.string().optional().default(''),
  EMAIL_FROM: z.string().min(1).default('CMS <onboarding@resend.dev>'),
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

  const env = result.data;

  if (env.NODE_ENV === 'production' && !env.RESEND_API_KEY) {
    throw new Error(
      'Environment validation failed: RESEND_API_KEY is required in production',
    );
  }

  return env;
}
