import type { FieldWork, WorkEntry } from '@civictrack/shared';
import { dateTime } from '../../lib/format';
import { AttachmentView } from '../portal/Portal';

const Entry = ({ entry, label, base }: { entry: WorkEntry; label: string; base: string }) => (
  <li className="flex flex-col gap-2">
    <p className="text-sm"><strong>{label}</strong> by {entry.author}: {entry.note}</p>
    <p className="text-xs text-muted">{dateTime(entry.at)}</p>
    {entry.photos.length > 0 && <div className="flex flex-wrap gap-2">{entry.photos.map((p) => <AttachmentView key={p.id} base={base} file={p} />)}</div>}
  </li>
);

export const WorkList = ({ work, base }: { work: FieldWork; base: string }) =>
  work.updates.length + work.resolutions.length === 0 ? <p className="text-sm text-muted">Nothing recorded yet.</p> : (
    <ul className="flex flex-col gap-4">
      {work.updates.map((u) => <Entry key={u.id} entry={u} label="Update" base={base} />)}
      {work.resolutions.map((r) => <Entry key={r.id} entry={r} label="Resolved" base={base} />)}
    </ul>
  );
