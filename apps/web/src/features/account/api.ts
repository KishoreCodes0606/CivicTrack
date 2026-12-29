import type { AccountUser, ApiResponse, ChangePasswordInput, LoginInput, ProfileInput, RegisterInput, SessionPayload, Ward } from '@civictrack/shared';
import { createApi, fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';

const baseUrl = `${window.location.origin}/api/v1`;

// The access token is kept in memory only, so injected scripts cannot read it from storage.
let accessToken: string | null = null;
export const setAccessToken = (token: string | null) => { accessToken = token; };
export const getAccessToken = () => accessToken;

const raw = fetchBaseQuery({
  baseUrl,
  credentials: 'include',
  prepareHeaders: (headers) => {
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    return headers;
  },
});

let refreshing: Promise<boolean> | null = null;

const requestRefresh = async (): Promise<boolean> => {
  try {
    const res = await fetch(`${baseUrl}/auth/refresh`, { method: 'POST', credentials: 'include' });
    if (!res.ok) return false;
    accessToken = ((await res.json()) as { data: SessionPayload }).data.accessToken;
    return true;
  } catch {
    return false;
  }
};

/**
 * The server ends a session when a used refresh token comes back, so only one refresh may run at a time:
 * the promise covers this tab, the browser lock covers the others.
 */
export const refresh = () => {
  refreshing ??= (navigator.locks ? navigator.locks.request('civictrack-refresh', requestRefresh) : requestRefresh())
    .finally(() => { refreshing = null; });
  return refreshing;
};

const baseQuery: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, context, extra) => {
  const url = typeof args === 'string' ? args : args.url;
  let result = await raw(args, context, extra);
  if (result.error?.status === 401 && !url.startsWith('/auth/') && (await refresh())) result = await raw(args, context, extra);
  // Attachments arrive as a local object URL, not as a JSON envelope.
  if (typeof result.data === 'string' && result.data.startsWith('blob:')) return { data: result.data };
  if (result.data) {
    const { data, meta } = result.data as Extract<ApiResponse<unknown>, { success: true }>;
    const token = (data as Partial<SessionPayload> | null)?.accessToken;
    if (token) accessToken = token;
    return { data: meta ? { items: data, meta } : data };
  }
  return result;
};

/** Anything cached belongs to whoever was signed in before, so a new sign-in starts empty. */
const startFresh = async (_: unknown, { dispatch, queryFulfilled }: { dispatch: (action: { type: string; payload: undefined }) => unknown; queryFulfilled: PromiseLike<unknown> }): Promise<void> => {
  try {
    await queryFulfilled;
    dispatch(api.util.resetApiState());
  } catch { /* the form shows the error */ }
};

const post = (url: string, body?: unknown): FetchArgs => ({ url, method: 'POST', body });

export const api = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: ['Me', 'Complaints', 'Notifications'],
  endpoints: (build) => ({
    getMe: build.query<AccountUser, void>({ query: () => '/me', providesTags: ['Me'] }),
    getWards: build.query<Ward[], void>({ query: () => '/areas' }),
    register: build.mutation<SessionPayload, RegisterInput>({ query: (body) => post('/auth/register', body), onQueryStarted: startFresh }),
    login: build.mutation<SessionPayload, LoginInput>({ query: (body) => post('/auth/login', body), onQueryStarted: startFresh }),
    logout: build.mutation<null, void>({
      query: () => post('/auth/logout'),
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        await queryFulfilled.then(() => { accessToken = null; dispatch(api.util.resetApiState()); }).catch(() => {});
      },
    }),
    verifyEmail: build.mutation<null, { token: string }>({ query: (body) => post('/auth/verify-email', body), invalidatesTags: ['Me'] }),
    resendVerification: build.mutation<null, { email: string }>({ query: (body) => post('/auth/resend-verification', body) }),
    forgotPassword: build.mutation<null, { email: string }>({ query: (body) => post('/auth/forgot-password', body) }),
    resetPassword: build.mutation<null, { token: string; password: string }>({ query: (body) => post('/auth/reset-password', body), invalidatesTags: ['Me'] }),
    updateProfile: build.mutation<AccountUser, ProfileInput>({ query: (body) => ({ url: '/me', method: 'PATCH', body }), invalidatesTags: ['Me'] }),
    changePassword: build.mutation<null, ChangePasswordInput>({ query: (body) => post('/me/change-password', body) }),
  }),
});

export const {
  useGetMeQuery, useGetWardsQuery, useRegisterMutation, useLoginMutation, useLogoutMutation, useVerifyEmailMutation,
  useResendVerificationMutation, useForgotPasswordMutation, useResetPasswordMutation, useUpdateProfileMutation, useChangePasswordMutation,
} = api;

/** The signed-in real account. A failed check counts as signed out, even if older data is cached. */
export const useAccount = () => {
  const { data, error, isFetching } = useGetMeQuery();
  const user = error ? null : (data ?? null);
  return { user, loading: !user && isFetching };
};

/** Where a real account starts after signing in. */
const home: Record<AccountUser['role'], string> = { citizen: '/my', super_admin: '/manage', dept_admin: '/office', field_staff: '/tasks' };
export const landing = (user: AccountUser) => home[user.role];

export const errorMessage = (error: unknown): string =>
  (error as { data?: { error?: { message?: string } } } | undefined)?.data?.error?.message
  ?? 'Cannot reach the server. Check that it is running and try again.';
