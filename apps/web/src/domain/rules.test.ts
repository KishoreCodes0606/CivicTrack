import { describe, expect, it } from 'vitest';
import { act, canReopen, createComplaint, publicView, visibleTo } from './rules';
import { seed } from './seed';

const NOW = new Date('2026-01-15T10:00:00Z');
const setup = () => {
  const db = seed(NOW);
  const citizen = db.users.find((u) => u.role === 'citizen')!;
  const category = db.categories[0]!;
  const officer = db.users.find((u) => u.role === 'dept_admin' && u.departmentId === category.departmentId)!;
  const staff = db.users.find((u) => u.role === 'field_staff' && u.departmentId === category.departmentId)!;
  const id = createComplaint(db, citizen.id, { title: 'Broken road', description: 'Deep pothole near school gate.', categoryId: category.id, areaId: db.areas.find((a) => a.type === 'ward')!.id, address: 'School Road', lat: 20.312345, lng: 85.812345, photos: [], documents: [] }, NOW);
  const get = () => db.complaints.find((c) => c.id === id)!;
  return { db, citizen, officer, staff, id, get };
};

describe('complaint workflow', () => {
  it('runs from submission to closure with feedback', () => {
    const { db, citizen, officer, staff, id, get } = setup();
    expect(get().status).toBe('submitted');
    act(db, officer.id, id, { type: 'review' }, NOW);
    act(db, officer.id, id, { type: 'assign', employeeId: staff.id }, NOW);
    act(db, staff.id, id, { type: 'acceptTask' }, NOW);
    act(db, staff.id, id, { type: 'start' }, NOW);
    act(db, staff.id, id, { type: 'resolve', description: 'Patched the road.', photos: ['x'] }, NOW);
    act(db, citizen.id, id, { type: 'feedback', rating: 5, comment: 'Good' }, NOW);
    expect(get().status).toBe('closed');
    expect(get().history.map((h) => h.status)).toEqual(['submitted', 'under_review', 'assigned', 'in_progress', 'resolved', 'closed']);
  });
  it('refuses invalid transitions, missing evidence and wrong actors', () => {
    const { db, citizen, officer, staff, id } = setup();
    expect(() => act(db, staff.id, id, { type: 'start' }, NOW)).toThrow();
    expect(() => act(db, citizen.id, id, { type: 'review' }, NOW)).toThrow();
    act(db, officer.id, id, { type: 'review' }, NOW);
    act(db, officer.id, id, { type: 'assign', employeeId: staff.id }, NOW);
    act(db, staff.id, id, { type: 'acceptTask' }, NOW);
    act(db, staff.id, id, { type: 'start' }, NOW);
    expect(() => act(db, staff.id, id, { type: 'resolve', description: 'done', photos: [] }, NOW)).toThrow(/photo/);
  });
  it('limits reopening by window and count', () => {
    const { db, get } = setup();
    const c = { ...get(), status: 'resolved' as const, resolvedAt: NOW.toISOString() };
    expect(canReopen(c, db.settings, NOW)).toBe(true);
    expect(canReopen(c, db.settings, new Date(NOW.getTime() + 8 * 86_400_000))).toBe(false);
    expect(canReopen({ ...c, reopenCount: 2 }, db.settings, NOW)).toBe(false);
  });
  it('scopes visibility and hides private data from the public', () => {
    const { db, citizen, id, get } = setup();
    const other = db.users.find((u) => u.role === 'citizen' && u.id !== citizen.id)!;
    expect(visibleTo(db, other).some((c) => c.id === id)).toBe(false);
    const shown = JSON.stringify(publicView(db, get()));
    for (const secret of ['Deep pothole', 'School Road', citizen.name, '20.312345']) expect(shown).not.toContain(secret);
  });
});
