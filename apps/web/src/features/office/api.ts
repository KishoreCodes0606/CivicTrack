import type { DepartmentOption, StaffLoad } from '@civictrack/shared';
import { api } from '../account/api';

export const officeApi = api.injectEndpoints({
  endpoints: (build) => ({
    getDepartmentOptions: build.query<DepartmentOption[], void>({ query: () => '/departments' }),
    getWorkload: build.query<StaffLoad[], string>({ query: (id) => `/departments/${id}/workload`, providesTags: ['Complaints'] }),
    actOnComplaint: build.mutation<unknown, { id: string; path: string; method?: 'PATCH'; body: object }>({
      query: ({ id, path, method = 'POST', body }) => ({ url: `/complaints/${encodeURIComponent(id)}/${path}`, method, body }),
      // Refetched after a refusal too, so a stale screen catches up.
      invalidatesTags: ['Complaints', 'Notifications'],
    }),
  }),
});

export const { useGetDepartmentOptionsQuery, useGetWorkloadQuery, useActOnComplaintMutation } = officeApi;
