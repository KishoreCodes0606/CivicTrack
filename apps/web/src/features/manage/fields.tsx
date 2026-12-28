import { PRIORITIES, AREA_TYPES, type Priority } from '@civictrack/shared';
import { Input, Select } from '../../components/ui/Field';
import { Badge } from '../../components/ui/Badge';
import type { AdminRecord, Kind } from './api';

export const words = (v: string) => (v[0]!.toUpperCase() + v.slice(1)).replace('_', ' ');
export const ActiveBadge = ({ active }: { active: boolean }) => <Badge tone={active ? 'success' : 'neutral'}>{active ? 'Active' : 'Inactive'}</Badge>;

export const Checks = ({ label, options, value, onChange }: { label: string; options: [string, string][]; value: string[]; onChange: (v: string[]) => void }) => (
  <fieldset className="flex flex-col gap-1">
    <legend className="text-sm font-medium">{label}</legend>
    <div className="max-h-40 overflow-y-auto rounded-control border border-line p-2">
      {options.length === 0 && <p className="text-sm text-muted">Nothing to choose yet.</p>}
      {options.map(([id, name]) => (
        <label key={id} className="flex min-h-9 items-center gap-2 text-sm">
          <input type="checkbox" checked={value.includes(id)} onChange={(e) => onChange(e.target.checked ? [...value, id] : value.filter((x) => x !== id))} />
          {name}
        </label>
      ))}
    </div>
  </fieldset>
);

export type Draft = Record<string, any>;
type Lists = { departments: [string, string][]; areas: [string, string][]; officers: [string, string][] };

export const blank: Record<Kind, Draft> = {
  departments: { name: '', description: '', areaIds: [], headId: null, active: true },
  categories: { name: '', departmentId: '', defaultPriority: 'medium', slaHours: {}, active: true },
  areas: { name: '', type: 'ward', parentId: null, active: true },
};

export const RecordFields = ({ kind, draft, set, lists }: { kind: Kind; draft: Draft; set: (change: Draft) => void; lists: Lists }) => {
  const options = (list: [string, string][]) => list.map(([id, name]) => <option key={id} value={id}>{name}</option>);
  return (
    <>
      <Input label="Name" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
      {kind === 'departments' && (
        <>
          <Input label="Responsibilities" value={draft.description} onChange={(e) => set({ description: e.target.value })} />
          <Checks label="Areas served" options={lists.areas} value={draft.areaIds} onChange={(areaIds) => set({ areaIds })} />
          {draft.id && (
            <Select label="Head officer" value={draft.headId ?? ''} onChange={(e) => set({ headId: e.target.value || null })}>
              <option value="">None</option>{options(lists.officers)}
            </Select>
          )}
        </>
      )}
      {kind === 'categories' && (
        <>
          <Select label="Department" value={draft.departmentId} onChange={(e) => set({ departmentId: e.target.value })}>
            <option value="">Choose a department</option>{options(lists.departments)}
          </Select>
          <Select label="Default priority" value={draft.defaultPriority} onChange={(e) => set({ defaultPriority: e.target.value as Priority })}>
            {PRIORITIES.map((p) => <option key={p} value={p}>{words(p)}</option>)}
          </Select>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="mb-1 text-sm font-medium">Deadline hours (blank uses the settings)</legend>
            {PRIORITIES.map((p) => (
              <Input key={p} label={words(p)} type="number" min={1} value={draft.slaHours[p] ?? ''} onChange={(e) => {
                const slaHours = { ...draft.slaHours, [p]: Number(e.target.value) };
                if (!e.target.value) delete slaHours[p];
                set({ slaHours });
              }} />
            ))}
          </fieldset>
        </>
      )}
      {kind === 'areas' && (
        <>
          <Select label="Type" value={draft.type} onChange={(e) => set({ type: e.target.value })}>{AREA_TYPES.map((t) => <option key={t} value={t}>{words(t)}</option>)}</Select>
          <Select label="Parent area" value={draft.parentId ?? ''} onChange={(e) => set({ parentId: e.target.value || null })}>
            <option value="">None</option>{options(lists.areas.filter(([id]) => id !== draft.id))}
          </Select>
        </>
      )}
    </>
  );
};

export type Row = AdminRecord & Draft;
