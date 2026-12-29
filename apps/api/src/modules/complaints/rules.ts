import type { ComplaintAction, ComplaintStatus, Role } from '@civictrack/shared';

type State = { status: ComplaintStatus; acceptedAt?: Date | null; transferRequest?: unknown; escalationLevel?: number };

const OPEN: ComplaintStatus[] = ['submitted', 'under_review', 'assigned', 'in_progress', 'reopened'];
const MOVABLE: ComplaintStatus[] = ['submitted', 'under_review', 'assigned'];

/** The one statement of what may happen next. The screens show exactly this list. */
export const allowedActions = ({ status, acceptedAt, transferRequest, escalationLevel = 0 }: State, role: Role): ComplaintAction[] => {
  const admin = role === 'super_admin';
  if (!admin && role !== 'dept_admin') return [];
  const rules: [ComplaintAction, boolean][] = [
    ['review', status === 'submitted'],
    ['accept', status === 'under_review' && !acceptedAt],
    ['reject', status === 'under_review'],
    ['assign', (status === 'under_review' && Boolean(acceptedAt)) || status === 'assigned' || status === 'in_progress' || status === 'reopened'],
    ['priority', OPEN.includes(status)],
    ['deadline', OPEN.includes(status)],
    ['requestTransfer', !admin && MOVABLE.includes(status) && !transferRequest],
    ['transfer', admin && MOVABLE.includes(status)],
    ['declineTransfer', admin && Boolean(transferRequest)],
    ['close', status === 'resolved'],
    ['escalate', !admin && OPEN.includes(status) && escalationLevel < 2],
  ];
  return rules.filter(([, ok]) => ok).map(([action]) => action);
};
