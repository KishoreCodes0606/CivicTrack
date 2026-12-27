import type { Role } from '@civictrack/shared';

export const date = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const dateTime = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const home: Record<Role, string> = { citizen: '/citizen', super_admin: '/admin', dept_admin: '/department', field_staff: '/staff' };
export const roleName: Record<Role, string> = { citizen: 'Citizen', super_admin: 'Super Admin', dept_admin: 'Department Officer', field_staff: 'Field Staff' };

export const downloadCsv = (name: string, rows: (string | number)[][]) => {
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const cell = (v: string | number) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` }).click();
  URL.revokeObjectURL(url);
};

/** Accepts JPEG, PNG or WebP up to 5 MB and shrinks it so it fits in demo storage. */
export const readImage = async (file: File): Promise<string> => {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error(`${file.name} is not a JPEG, PNG or WebP image.`);
  if (file.size > 5 * 1024 * 1024) throw new Error(`${file.name} is larger than 5 MB.`);
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
};
