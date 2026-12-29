import type { TaskRecord, TaskSummary } from '@civictrack/shared';
import { api } from '../account/api';

export const tasksApi = api.injectEndpoints({
  endpoints: (build) => ({
    getTasks: build.query<TaskSummary[], 'active' | 'past'>({ query: (state) => `/assignments?state=${state}`, providesTags: ['Complaints'] }),
    getTask: build.query<TaskRecord, string>({ query: (id) => `/assignments/${encodeURIComponent(id)}`, providesTags: ['Complaints'] }),
    actOnTask: build.mutation<TaskRecord, { id: string; path: string; body: object | FormData }>({
      query: ({ id, path, body }) => ({ url: `/assignments/${id}/${path}`, method: 'POST', body }),
      // Also after a refusal, so a stale screen catches up.
      invalidatesTags: ['Complaints', 'Notifications'],
    }),
  }),
});

export const { useGetTasksQuery, useGetTaskQuery, useActOnTaskMutation } = tasksApi;
