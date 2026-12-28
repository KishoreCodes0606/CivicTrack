import type { Priority, SystemSettingsValues } from '@civictrack/shared';
import { Category } from '../../models/Category.js';
import { SystemSettings } from '../../models/SystemSettings.js';

export const DEFAULT_SETTINGS: SystemSettingsValues = {
  slaHours: { low: 168, medium: 120, high: 48, critical: 24 },
  level2AfterHours: 24, autoCloseDays: 7, reopenWindowDays: 7, maxReopens: 2,
};

export const getSettings = async (): Promise<SystemSettingsValues> =>
  ((await SystemSettings.findOne({ key: 'main' }).lean())?.values as SystemSettingsValues | undefined) ?? DEFAULT_SETTINGS;

/** The category's own hours for this priority, else the system setting. */
export const slaHoursFor = async (categoryId: unknown, priority: Priority): Promise<number> => {
  const category = await Category.findById(categoryId as string);
  return (category?.slaOverrides as Partial<Record<Priority, number>> | undefined)?.[priority] ?? (await getSettings()).slaHours[priority];
};
