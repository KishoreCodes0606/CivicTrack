import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/router';
import { reset, store } from '../../app/store';
import { ToastProvider } from '../../components/ui/Toast';
import { api, setAccessToken } from '../account/api';

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ok = (data: unknown, meta?: object) => reply(200, { success: true, data, meta });

const server = (role: string) => {
  const sent: { path: string; body: unknown }[] = [];
  const account = { id: '1', fullName: 'Root', email: 'root@example.test', phone: '', role, areaId: null, emailVerified: true };
  vi.stubGlobal('fetch', vi.fn(async (input: Request | string) => {
    const request = input instanceof Request ? input : new Request(input, { method: 'POST' });
    const path = new URL(request.url).pathname.replace('/api/v1', '');
    if (request.method !== 'GET' && !path.startsWith('/auth/refresh')) sent.push({ path, body: await request.json().catch(() => null) });
    if (path === '/auth/refresh') return ok({ accessToken: 't', user: account });
    if (path === '/me') return request.headers.get('Authorization') ? ok(account) : reply(401, { success: false, error: {} });
    if (path === '/admin/departments') return ok([{ id: 'd1', name: 'Water Supply', description: '', areaIds: [], headId: null, active: true }]);
    if (path === '/admin/areas') return ok([]);
    if (path === '/admin/users') return request.method === 'GET' ? ok([], { page: 1, limit: 20, total: 0 }) : ok({ id: '2' });
    return ok(null);
  }));
  return sent;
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
  cleanup();
  store.dispatch(reset());
  store.dispatch(api.util.resetApiState());
  setAccessToken(null);
  vi.unstubAllGlobals();
});

describe('administration screens', () => {
  it('turns away everyone but a super admin', async () => {
    server('field_staff');
    const router = open('/manage/users');
    await screen.findByRole('heading', { name: 'My account' });
    expect(router.state.location.pathname).toBe('/account');
  });

  it('checks an invite before sending it, then sends it', async () => {
    const sent = server('super_admin');
    open('/manage/users');
    await userEvent.click(await screen.findByRole('button', { name: 'Invite staff' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your full name.');
    expect(sent).toHaveLength(0);
    await userEvent.type(screen.getByLabelText('Full name'), 'Meera Das');
    await userEvent.type(screen.getByLabelText('Email'), 'meera@example.test');
    await userEvent.selectOptions(screen.getAllByLabelText('Department').at(-1)!, 'd1');
    await userEvent.click(screen.getByRole('button', { name: 'Send invite' }));
    await vi.waitFor(() => expect(sent).toEqual([{
      path: '/admin/users', body: { fullName: 'Meera Das', email: 'meera@example.test', role: 'field_staff', departmentId: 'd1', areaIds: [] },
    }]));
  });
});
