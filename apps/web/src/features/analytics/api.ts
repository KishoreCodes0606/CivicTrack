import type { AnalyticsOverview, ApiMeta, EmployeeFigures, EscalationRecord, GroupFigures, Period, ReportType } from '@civictrack/shared';
import { api } from '../account/api';

export const analyticsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getFigures: build.query<AnalyticsOverview, Period>({ query: (days) => `/analytics/overview?days=${days}`, providesTags: ['Complaints'] }),
    getGroups: build.query<GroupFigures[], Period>({ query: (days) => `/analytics/departments?days=${days}`, providesTags: ['Complaints'] }),
    getEmployees: build.query<EmployeeFigures[], Period>({ query: (days) => `/analytics/employees?days=${days}`, providesTags: ['Complaints'] }),
    getEscalations: build.query<{ items: EscalationRecord[]; meta: ApiMeta }, { state: 'open' | 'all'; page: number }>({
      query: (params) => ({ url: '/escalations', params }), providesTags: ['Complaints'],
    }),
    // Fetched with the access token, then handed to the browser as a local file.
    getReport: build.query<string, { type: ReportType; days: Period }>({
      query: ({ type, days }) => ({
        url: `/reports/${type}?days=${days}`,
        responseHandler: async (res: Response) => (res.ok ? URL.createObjectURL(await res.blob()) : res.json()),
      }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useGetFiguresQuery, useGetGroupsQuery, useGetEmployeesQuery, useGetEscalationsQuery, useLazyGetReportQuery } = analyticsApi;
