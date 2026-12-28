import type { ApiMeta, AppNotification, Category, ComplaintRecord, ComplaintStatus, ComplaintSummary, DashboardSummary, Priority, TimelineEntry } from '@civictrack/shared';
import { api } from '../account/api';

export const portalApi = api.injectEndpoints({
  endpoints: (build) => ({
    getCategories: build.query<Category[], void>({ query: () => '/categories' }),
    getSummary: build.query<DashboardSummary, void>({ query: () => '/dashboard/summary', providesTags: ['Complaints'] }),
    getComplaints: build.query<{ items: ComplaintSummary[]; meta: ApiMeta }, { page: number; status?: ComplaintStatus; priority?: Priority; search?: string; transfer?: 'pending' }>({
      query: (params) => ({ url: '/complaints', params }), providesTags: ['Complaints'],
    }),
    getComplaint: build.query<ComplaintRecord, string>({ query: (id) => `/complaints/${encodeURIComponent(id)}`, providesTags: ['Complaints'] }),
    getTimeline: build.query<TimelineEntry[], string>({ query: (id) => `/complaints/${encodeURIComponent(id)}/timeline`, providesTags: ['Complaints'] }),
    getAttachment: build.query<string, { complaintId: string; attachmentId: string }>({
      query: ({ complaintId, attachmentId }) => ({
        url: `/complaints/${encodeURIComponent(complaintId)}/attachments/${attachmentId}`,
        responseHandler: async (res: Response) => (res.ok ? URL.createObjectURL(await res.blob()) : res.json()),
      }),
      async onCacheEntryAdded(_, { cacheDataLoaded, cacheEntryRemoved }) {
        let url: string | undefined;
        try { url = (await cacheDataLoaded).data; } catch { return; }
        await cacheEntryRemoved;
        URL.revokeObjectURL(url);
      },
    }),
    createComplaint: build.mutation<ComplaintRecord, FormData>({
      query: (body) => ({ url: '/complaints', method: 'POST', body }), invalidatesTags: ['Complaints', 'Notifications'],
    }),
    getNotifications: build.query<AppNotification[], void>({ query: () => '/notifications', providesTags: ['Notifications'] }),
    readNotification: build.mutation<null, string>({ query: (id) => ({ url: `/notifications/${id}/read`, method: 'PATCH' }), invalidatesTags: ['Notifications'] }),
    readAllNotifications: build.mutation<null, void>({ query: () => ({ url: '/notifications/read-all', method: 'POST' }), invalidatesTags: ['Notifications'] }),
  }),
});

export const {
  useGetCategoriesQuery, useGetSummaryQuery, useGetComplaintsQuery, useGetComplaintQuery, useGetTimelineQuery, useGetAttachmentQuery,
  useCreateComplaintMutation, useGetNotificationsQuery, useReadNotificationMutation, useReadAllNotificationsMutation,
} = portalApi;
