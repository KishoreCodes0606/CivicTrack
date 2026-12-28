import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import { emailSchema } from '@civictrack/shared';
import { connectDatabase } from './config/db.js';
import { parseEnv } from './config/env.js';
import { Category } from './models/Category.js';
import { Department } from './models/Department.js';
import { AdministrativeArea } from './models/AdministrativeArea.js';
import { User } from './models/User.js';
import { hashPassword } from './utils/crypto.js';

const wards = ['Ward 1, Riverside', 'Ward 2, Market', 'Ward 3, Temple Road', 'Ward 4, Tech Park', 'Ward 5, Lakeview'];

const departments = [
  { name: 'Road and Infrastructure', category: 'Damaged road or pothole', priority: 'medium' },
  { name: 'Water Supply', category: 'Water leakage or supply', priority: 'high' },
  { name: 'Sanitation and Waste Management', category: 'Garbage and waste', priority: 'medium' },
  { name: 'Drainage and Sewerage', category: 'Drainage and sewage', priority: 'high' },
  { name: 'Streetlight Maintenance', category: 'Streetlight fault', priority: 'low' },
  { name: 'Public Health and Environment', category: 'Public sanitation', priority: 'medium' },
] as const;

type Options = { adminEmail?: string; adminPassword?: string };

/** Safe to repeat: existing wards and accounts are left as they are. */
export const seed = async ({ adminEmail, adminPassword }: Options) => {
  for (const areaName of wards) {
    await AdministrativeArea.updateOne({ areaName }, { $setOnInsert: { areaName, areaType: 'ward' } }, { upsert: true });
  }
  for (const { name, category, priority } of departments) {
    const department = await Department.findOneAndUpdate(
      { departmentName: name }, { $setOnInsert: { departmentName: name } }, { upsert: true, returnDocument: 'after' },
    );
    await Category.updateOne(
      { categoryName: category },
      { $setOnInsert: { categoryName: category, departmentId: department._id, defaultPriority: priority } },
      { upsert: true },
    );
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
    console.log(withAdmin ? 'Wards, departments, categories and Super Admin are ready.' : 'Wards, departments and categories are ready. Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to create the Super Admin.');
  } catch (error) {
    console.error(`Seed failed: ${(error as Error).message.replace(/\/\/[^@\s/]+@/g, '//***@')}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
