import type { Priority } from '@civictrack/shared';
import { act, createComplaint, type Action } from './rules';
import type { Db, User } from './types';

export const CENTER: [number, number] = [20.2961, 85.8245];
const DAY = 86_400_000;

const departmentNames = [
  ['roads', 'Road and Infrastructure'], ['water', 'Water Supply'], ['waste', 'Sanitation and Waste Management'],
  ['drain', 'Drainage and Sewerage'], ['light', 'Streetlight Maintenance'], ['health', 'Public Health and Environment'],
] as const;

const categorySeed: [string, string, string, Priority, string[]][] = [
  ['pothole', 'Damaged road or pothole', 'roads', 'medium', ['Deep pothole near the bus stop', 'Road surface broken after rain', 'Cracked footpath outside the school']],
  ['leak', 'Water leakage or supply', 'water', 'high', ['Pipe leaking onto the street', 'No water supply since morning', 'Low water pressure in our lane']],
  ['garbage', 'Garbage and waste', 'waste', 'medium', ['Garbage pile at the market corner', 'Bins not emptied this week', 'Construction waste dumped on roadside']],
  ['drain', 'Drainage and sewage', 'drain', 'high', ['Blocked drain flooding the lane', 'Sewage overflow near houses', 'Open manhole without cover']],
  ['streetlight', 'Streetlight fault', 'light', 'low', ['Streetlight not working', 'Lights stay on all day', 'Damaged pole leaning over road']],
  ['sanitation', 'Public sanitation', 'health', 'medium', ['Stagnant water breeding mosquitoes', 'Public toilet in poor condition', 'Stray animal carcass on road']],
];

const names = ['Asha Rao', 'Vikram Sen', 'Meera Das', 'Imran Ali', 'Neha Patel', 'Ravi Kumar', 'Sunita Behera', 'Arjun Nair', 'Pooja Singh', 'Deepak Sahu', 'Kavya Iyer', 'Sanjay Mohanty', 'Farah Khan', 'Rohit Jena', 'Anita Roy', 'Manoj Pradhan'];
const wards = ['Ward 1, Riverside', 'Ward 2, Market', 'Ward 3, Temple Road', 'Ward 4, Tech Park', 'Ward 5, Lakeview'];

/** Deterministic demonstration data, dated relative to `now`. All people and places are invented. */
export const seed = (now = new Date()): Db => {
  let state = 7;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)]!;
  const created = new Date(now.getTime() - 200 * DAY).toISOString();
  let n = 0;
  const user = (role: User['role'], email: string, extra: Partial<User> = {}): User => ({
    id: `u${n}`, name: names[n++ % names.length]!, email, phone: `90000${String(10000 + n)}`, role, active: true, verified: true, createdAt: created, ...extra,
  });

  const users: User[] = [
    user('citizen', 'citizen@demo.test', { areaId: 'w1' }),
    user('super_admin', 'admin@demo.test'),
    ...departmentNames.map(([id], i) => user('dept_admin', i === 0 ? 'officer@demo.test' : `officer.${id}@demo.test`, { departmentId: id })),
    ...departmentNames.flatMap(([id], i) => [1, 2].map((k) => user('field_staff', i === 0 && k === 1 ? 'staff@demo.test' : `staff${k}.${id}@demo.test`, { departmentId: id }))),
    ...[2, 3, 4].map((k) => user('citizen', `citizen${k}@demo.test`, { areaId: `w${k}` })),
  ];

  const db: Db = {
    users,
    departments: departmentNames.map(([id, name]) => ({ id, name, description: `Handles ${name.toLowerCase()} complaints.`, areaIds: wards.map((_, i) => `w${i + 1}`), active: true })),
    categories: categorySeed.map(([id, name, departmentId, defaultPriority]) => ({ id, name, departmentId, defaultPriority, description: name, active: true })),
    areas: [
      { id: 'city', name: 'Sample City', type: 'region', active: true },
      ...wards.map((name, i) => ({ id: `w${i + 1}`, name, type: 'ward' as const, parentId: 'city', active: true })),
    ],
    complaints: [],
    notices: [],
    settings: { slaHours: { low: 168, medium: 120, high: 48, critical: 24 }, autoCloseDays: 7, reopenWindowDays: 7, maxReopens: 2 },
  };

  const citizens = users.filter((u) => u.role === 'citizen');
  const admin = users.find((u) => u.role === 'super_admin')!;
  const ages = Array.from({ length: 54 }, () => Math.floor(random() * random() * 150)).sort((a, b) => b - a);

  ages.forEach((age, index) => {
    const [categoryId, , departmentId, , titles] = categorySeed[index % categorySeed.length]!;
    const citizen = index % 3 === 0 ? citizens[0]! : pick(citizens);
    let clock = now.getTime() - age * DAY - Math.floor(random() * 0.8 * DAY) - 3_600_000;
    const tick = () => new Date((clock = Math.min(now.getTime(), clock + (2 + random() * 22) * 3_600_000)));
    const title = pick(titles);
    const id = createComplaint(db, citizen.id, {
      title, description: `${title}. It has been like this for a few days and affects people who pass by daily. Please inspect and fix it.`,
      categoryId, areaId: `w${1 + Math.floor(random() * wards.length)}`, address: `Lane ${1 + Math.floor(random() * 20)}, near the community hall`,
      lat: CENTER[0] + (random() - 0.5) * 0.07, lng: CENTER[1] + (random() - 0.5) * 0.08, photos: [], documents: [],
    }, new Date(clock));
    const officer = users.find((u) => u.role === 'dept_admin' && u.departmentId === departmentId)!;
    const team = users.filter((u) => u.role === 'field_staff' && u.departmentId === departmentId);
    const worker = index % 4 === 0 ? team[0]! : pick(team);
    const run = (actor: User, action: Action) => act(db, actor.id, id, action, tick());
    const stage = age > 20 ? 5 + Math.floor(random() * 2) : Math.floor(random() * 6);
    if (stage >= 1) run(officer, { type: 'review' });
    if (index % 17 === 5) { if (stage >= 1) run(officer, { type: 'reject', reason: 'Duplicate of an existing complaint.' }); return; }
    if (stage >= 2) run(officer, { type: 'assign', employeeId: worker.id });
    if (stage >= 3) { run(worker, { type: 'acceptTask' }); run(worker, { type: 'start' }); run(worker, { type: 'update', note: 'Inspected the site and arranged materials.', photos: [], internal: false }); }
    if (stage >= 4) run(worker, { type: 'resolve', description: 'Work completed and the area cleared.', photos: [afterPhoto] });
    if (stage >= 5) run(citizen, { type: 'feedback', rating: 3 + Math.floor(random() * 3), comment: 'Thank you for fixing it.' });
  });

  const overdue = db.complaints.filter((c) => Date.parse(c.dueAt) < now.getTime() && ['under_review', 'assigned', 'in_progress'].includes(c.status));
  overdue.slice(0, 5).forEach((c) => act(db, admin.id, c.id, { type: 'escalate' }, now));
  db.notices.forEach((notice, i) => { notice.read = i > 40; });
  return db;
};

/** A drawn placeholder, so demo records never carry a fake photograph. */
const afterPhoto = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260"><rect width="400" height="260" fill="#d7e5f5"/><text x="200" y="136" font-family="sans-serif" font-size="18" text-anchor="middle" fill="#12355b">Demo evidence image</text></svg>')}`;
