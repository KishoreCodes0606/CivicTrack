import type { ComplaintStatus } from '@civictrack/shared';

/** Index of the lifecycle step currently in progress; 7 means all done. */
export const stageOf = (s: ComplaintStatus) => ({ submitted: 2, under_review: 2, rejected: 2, reopened: 3, assigned: 4, in_progress: 4, resolved: 5, closed: 7 })[s];
