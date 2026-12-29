import type { ComplaintStatus, MapResult, Place } from '@civictrack/shared';
import type { Bounds } from '../../components/shared/MapView';
import { api } from '../account/api';

export type MapFilters = Bounds & { status?: ComplaintStatus; category?: string; department?: string };

export const mapsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getMap: build.query<MapResult, MapFilters>({ query: (params) => ({ url: '/map/complaints', params }), providesTags: ['Complaints'] }),
    searchPlaces: build.query<Place[], string>({ query: (q) => ({ url: '/geo/search', params: { q } }) }),
    reversePlace: build.query<Place | null, { lat: number; lng: number }>({ query: (params) => ({ url: '/geo/reverse', params }) }),
  }),
});

export const { useGetMapQuery, useLazySearchPlacesQuery, useLazyReversePlaceQuery } = mapsApi;
