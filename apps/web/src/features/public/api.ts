import type { ApiMeta, PublicComplaint, PublicOptions, PublicStats } from '@civictrack/shared';
import { api } from '../account/api';

export type PublicFilters = { page: number; status?: 'open' | 'resolved'; category?: string; area?: string; search?: string };

export const publicApi = api.injectEndpoints({
  endpoints: (build) => ({
    getPublicList: build.query<{ items: PublicComplaint[]; meta: ApiMeta }, PublicFilters>({ query: (params) => ({ url: '/public/complaints', params }) }),
    getPublicOne: build.query<PublicComplaint, string>({ query: (id) => `/public/complaints/${encodeURIComponent(id)}` }),
    getPublicMap: build.query<PublicComplaint[], void>({ query: () => '/public/map' }),
    getPublicStats: build.query<PublicStats, void>({ query: () => '/public/stats' }),
    getPublicOptions: build.query<PublicOptions, void>({ query: () => '/public/options' }),
  }),
});

export const { useGetPublicListQuery, useGetPublicOneQuery, useGetPublicMapQuery, useGetPublicStatsQuery, useGetPublicOptionsQuery } = publicApi;


export const toPins = (items: PublicComplaint[]) => items.map((c) => ({ id: c.id, title: c.title, status: c.status, lat: c.lat, lng: c.lng, to: `/track?id=${c.id}` }));
