import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { emailSchema } from '@civictrack/shared';
import { connectDatabase } from './config/db.js';
import { parseEnv } from './config/env.js';
import { AdministrativeArea } from './models/AdministrativeArea.js';
import { User } from './models/User.js';
import { hashPassword } from './utils/crypto.js';

const wards = ['Ward 1, Riverside', 'Ward 2, Market', 'Ward 3, Temple Road', 'Ward 4, Tech Park', 'Ward 5, Lakeview'];

type Options = { adminEmail?: string; adminPassword?: string };

/** Safe to repeat: existing wards and accounts are left as they are. */
export const seed = async ({ adminEmail, adminPassword }: Options) => {
  for (const areaName of wards) {
    await AdministrativeArea.updateOne({ areaName }, { $setOnInsert: { areaName, areaType: 'ward' } }, { upsert: true });
  }
  if (!adminEmail || !adminPassword) return false;
  const { email } = emailSchema.parse({ email: adminEmail });
  if (adminPassword.length < 8) throw new Error('SEED_ADMIN_PASSWORD needs at least 8 characters.');
  if (!(await User.exists({ email }))) {
    await User.create({ email, fullName: 'Super Admin', role: 'super_admin', emailVerified: true, passwordHash: await hashPassword(adminPassword) });
  }
  return true;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    await connectDatabase(parseEnv(process.env).MONGODB_URI);
    const withAdmin = await seed({ adminEmail: process.env.SEED_ADMIN_EMAIL, adminPassword: process.env.SEED_ADMIN_PASSWORD });
    console.log(withAdmin ? 'Wards and Super Admin are ready.' : 'Wards are ready. Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create the Super Admin.');
  } catch (error) {
    console.error(`Seed failed: ${(error as Error).message.replace(/\/\/[^@\s/]+@/g, '//***@')}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
