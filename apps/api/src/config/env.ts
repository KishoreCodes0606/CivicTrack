import { z } from 'zod';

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
}).refine((env) => env.NODE_ENV !== 'production' || env.CLOUDINARY_URL, {
  path: ['CLOUDINARY_URL'],
  message: 'is required in production',
}).refine((env) => env.NODE_ENV !== 'production', {
  path: ['NODE_ENV'],
  message: 'cannot be production yet: no email provider is configured',
});

export type Env = z.infer<typeof schema>;

/** Reports variable names and reasons only, never the values. */
export const parseEnv = (source: Record<string, string | undefined>): Env => {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const problems = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${problems.join('\n')}`);
};
