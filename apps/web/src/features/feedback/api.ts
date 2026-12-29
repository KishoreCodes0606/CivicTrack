import type { ComplaintRecord, MyFeedback } from '@civictrack/shared';
import { api } from '../account/api';

export const feedbackApi = api.injectEndpoints({
  endpoints: (build) => ({
    rate: build.mutation<ComplaintRecord, { id: string; body: { rating: number; comment?: string } }>({
      query: ({ id, body }) => ({ url: `/complaints/${id}/feedback`, method: 'POST', body }), invalidatesTags: ['Complaints', 'Notifications'],
    }),
    reopen: build.mutation<ComplaintRecord, { id: string; body: { reason: string } }>({
      query: ({ id, body }) => ({ url: `/complaints/${id}/reopen`, method: 'POST', body }), invalidatesTags: ['Complaints', 'Notifications'],
    }),
    getMyFeedback: build.query<MyFeedback[], void>({ query: () => '/feedback/mine', providesTags: ['Complaints'] }),
  }),
});

export const { useRateMutation, useReopenMutation, useGetMyFeedbackQuery } = feedbackApi;
