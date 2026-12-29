import { z } from 'zod';

const optional = <T extends z.ZodType>(type: T) => z.preprocess((v) => v || undefined, type.optional());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  MONGODB_URI: z
    .string({ error: 'is required' })
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  // An empty line in .env counts as not set.
  JWT_SECRET: z.preprocess((v) => v || undefined, z.string().min(32, 'must be at least 32 characters').optional()),
  CLOUDINARY_URL: z.preprocess((v) => v || undefined, z.string().regex(/^cloudinary:\/\/[^:]+:[^@]+@[\w-]+$/, 'must look like cloudinary://KEY:SECRET@CLOUD_NAME').optional()),
  // Sent to the address service to say who is asking. Without it, address search stays off.
  GEOCODER_CONTACT: z.preprocess((v) => v || undefined, z.string().max(200).regex(/^[\x20-\x7e]+$/, 'use plain characters only').optional()),
  // Lets an outside scheduler run the overdue check. The route does not exist without it.
  SWEEP_SECRET: optional(z.string().min(32, 'must be at least 32 characters').max(200)),
  // Real email. Without these, messages are printed to the console.
  SMTP_HOST: optional(z.string().max(200)),
  SMTP_PORT: z.preprocess((v) => v || undefined, z.coerce.number().int().min(1).max(65535).default(587)),
  SMTP_USER: optional(z.string().max(200)),
  SMTP_PASS: optional(z.string().max(200)),
  MAIL_FROM: optional(z.string().max(200)),
}).refine((env) => !env.SMTP_HOST || env.MAIL_FROM, { path: ['MAIL_FROM'], message: 'is required with SMTP_HOST' })
  .refine((env) => Boolean(env.SMTP_USER) === Boolean(env.SMTP_PASS), { path: ['SMTP_PASS'], message: 'and SMTP_USER go together' })
  .refine((env) => env.NODE_ENV !== 'production' || env.CLOUDINARY_URL, { path: ['CLOUDINARY_URL'], message: 'is required in production' })
  .refine((env) => env.NODE_ENV !== 'production' || env.SMTP_HOST, { path: ['SMTP_HOST'], message: 'is required in production' });

export type Env = z.infer<typeof schema>;

/** Reports variable names and reasons only, never the values. */
export const parseEnv = (source: Record<string, string | undefined>): Env => {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
};
