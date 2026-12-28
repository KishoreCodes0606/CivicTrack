import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/router';
import { reset, store } from '../../app/store';
import { ToastProvider } from '../../components/ui/Toast';
import { api, setAccessToken } from './api';

const user = { id: '1', fullName: 'Asha Rao', email: 'asha@example.test', phone: '9000010001', role: 'citizen', areaId: 'w1', emailVerified: false };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ok = (data: unknown) => reply(200, { success: true, data });
const denied = (message = 'Please log in to continue.') => reply(401, { success: false, error: { code: 'UNAUTHENTICATED', message } });

/** A tiny stand-in for the API: signed in once "session" is true. */
const server = (session: boolean) => {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: Request | string) => {
    const request = input instanceof Request ? input : null;
    const path = new URL(request?.url ?? (input as string)).pathname.replace('/api/v1', '');
    calls.push(path);
    if (path === '/areas') return ok([{ id: 'w1', name: 'Ward 1' }]);
    if (path === '/auth/login') { session = true; return ok({ accessToken: 't', user }); }
    if (path === '/auth/refresh') return session ? ok({ accessToken: 't', user }) : denied();
    if (path === '/dashboard/summary') return ok({ total: 0, waiting: 0, inProgress: 0, resolved: 0, recent: [] });
    if (path === '/notifications') return ok([]);
    if (path === '/categories') return ok([{ id: 'c1', name: 'Water' }]);
    if (path === '/me') return session && request?.headers.get('Authorization') ? ok(user) : denied();
    return ok(null);
  }));
  return calls;
};

const open = (path: string) => {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<Provider store={store}><ToastProvider><RouterProvider router={router} /></ToastProvider></Provider>);
  return router;
};

beforeAll(() => {
  window.scrollTo = () => {};
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup(); // unmount first, so resetting does not refetch
  store.dispatch(reset());
  store.dispatch(api.util.resetApiState());
  setAccessToken(null);
  vi.unstubAllGlobals();
});

describe('account screens', () => {
  it('sends a signed-out visitor from the account page to log in', async () => {
    server(false);
    const router = open('/account');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('logs in through the server and lands on the citizen portal', async () => {
    server(false);
    open('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'first-password');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'My reports' })).toBeInTheDocument();
  });

  it('restores a session with a single refresh', async () => {
    const calls = server(true);
    open('/account');
    expect(await screen.findByRole('heading', { name: 'My account' })).toBeInTheDocument();
    expect(calls.filter((c) => c === '/auth/refresh')).toHaveLength(1);
  });

  it('keeps demo portals closed to a real session', async () => {
    server(true);
    server(true);
    const router = open('/citizen');
    await screen.findByRole('heading', { name: 'My reports' });
    expect(router.state.location.pathname).toBe('/my');
  });

  it('keeps the demo working when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    const router = open('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'first-password');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the server');
    await userEvent.click(screen.getByRole('button', { name: /citizen/i }));
    expect(router.state.location.pathname).toBe('/citizen');
  });

  it('forgets the previous account data at the next log in', async () => {
    server(false);
    store.dispatch(api.util.upsertQueryData('getNotifications' as never, undefined as never, [{ id: 'old' }] as never));
    await new Promise((r) => setTimeout(r, 0));
    expect(Object.keys(store.getState().api.queries)).toContain('getNotifications(undefined)');
    open('/login');
    await userEvent.type(screen.getByLabelText('Email'), 'asha@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'first-password');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));
    await screen.findByText('Nothing yet.');
    expect(JSON.stringify(store.getState().api.queries)).not.toContain('"old"');
  });

  it('asks an unverified citizen to verify before reporting', async () => {
    server(true);
    open('/my/report');
    expect(await screen.findByText('Verify your email first')).toBeInTheDocument();
  });

  it('keeps a signed-out visitor out of the portal', async () => {
    server(false);
    const router = open('/my/complaints');
    await screen.findByRole('heading', { name: 'Log in' });
    expect(router.state.location.pathname).toBe('/login');
  });
});
