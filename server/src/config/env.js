import { z } from 'zod';

export const demoFanEmail = 'fan@krikbuzz.live';

const optional = z.preprocess(value => value || undefined, z.string().optional());
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  DATABASE_URL: z.string().url(),
  REDIS_URL: optional,
  JWT_SECRET: z.string().min(32),
  ADMIN_EMAIL: z.email().default('admin@krikbuzz.local'),
  ADMIN_PASSWORD: z.preprocess(value => value || undefined,
    z.string().min(6).refine(value => Buffer.byteLength(value) <= 72).optional()),
  DEMO_LOGIN_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  PUBLIC_ORIGIN: optional.pipe(z.url({ protocol: /^https?$/ }).optional()).transform(value => value ? new URL(value).origin : undefined),
  GEMINI_API_KEY: optional,
  GROQ_API_KEY: optional,
  LOG_LEVEL: z.string().default('info'),
  SIMULATOR_ENABLED: z.enum(['true', 'false']).default('true').transform(value => value === 'true'),
});

export function readEnv(source = process.env) {
  return schema.parse(source);
}
