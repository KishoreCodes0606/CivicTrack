import type { AdminArea, AdminCategory, AdminDepartment, AdminOverview, AdminUser, ApiMeta, AuditEntry, InviteUserInput, Role, SystemSettingsValues, UpdateUserInput } from '@civictrack/shared';
import { api } from '../account/api';

export type Kind = 'departments' | 'categories' | 'areas';
export type AdminRecord = AdminDepartment | AdminCategory | AdminArea;
type Paged<T> = { items: T[]; meta: ApiMeta };

// One tag for all of it: an edit in one list can change what another shows.
export const manageApi = api.enhanceEndpoints({ addTagTypes: ['Admin'] }).injectEndpoints({
  endpoints: (build) => ({
    getOverview: build.query<AdminOverview, void>({ query: () => '/admin/overview', providesTags: ['Admin'] }),
    getRecords: build.query<AdminRecord[], Kind>({ query: (kind) => `/admin/${kind}`, providesTags: ['Admin'] }),
    saveRecord: build.mutation<AdminRecord, { kind: Kind; id?: string; body: object }>({
      query: ({ kind, id, body }) => ({ url: id ? `/admin/${kind}/${id}` : `/admin/${kind}`, method: id ? 'PATCH' : 'POST', body }),
      invalidatesTags: ['Admin'],
    }),
    getUsers: build.query<Paged<AdminUser>, { page: number; role?: Role; search?: string; limit?: number }>({
      query: (params) => ({ url: '/admin/users', params }), providesTags: ['Admin'],
    }),
    inviteUser: build.mutation<AdminUser, InviteUserInput>({ query: (body) => ({ url: '/admin/users', method: 'POST', body }), invalidatesTags: ['Admin'] }),
    updateUser: build.mutation<AdminUser, { id: string; body: UpdateUserInput }>({
      query: ({ id, body }) => ({ url: `/admin/users/${id}`, method: 'PATCH', body }), invalidatesTags: ['Admin'],
    }),
    resendInvite: build.mutation<null, string>({ query: (id) => ({ url: `/admin/users/${id}/invite`, method: 'POST' }), invalidatesTags: ['Admin'] }),
    getSettings: build.query<SystemSettingsValues, void>({ query: () => '/settings', providesTags: ['Admin'] }),
    saveSettings: build.mutation<SystemSettingsValues, SystemSettingsValues>({ query: (body) => ({ url: '/settings', method: 'PATCH', body }), invalidatesTags: ['Admin'] }),
    getAudit: build.query<Paged<AuditEntry>, number>({ query: (page) => ({ url: '/audit-logs', params: { page } }), providesTags: ['Admin'] }),
    acceptInvite: build.mutation<null, { token: string; password: string }>({ query: (body) => ({ url: '/auth/accept-invite', method: 'POST', body }) }),
  }),
});

export const {
  useGetOverviewQuery, useGetRecordsQuery, useSaveRecordMutation, useGetUsersQuery, useInviteUserMutation, useUpdateUserMutation,
  useResendInviteMutation, useGetSettingsQuery, useSaveSettingsMutation, useGetAuditQuery, useAcceptInviteMutation,
} = manageApi;
