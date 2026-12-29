import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app/router';
import { reset, store } from '../../app/store';
import { ToastProvider } from '../../components/ui/Toast';
import { api, setAccessToken } from '../account/api';

vi.mock('../../components/shared/MapView', () => ({ MapView: () => null, LocationPicker: () => null }));

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ok = (data: unknown) => reply(200, { success: true, data });

const task = (allowed: string[]) => ({
  id: 'a1', state: 'accepted', version: 4, allowed, work: { updates: [], resolutions: [] }, reopenReason: null,
  complaint: {
    id: 'CT-2026-ABCDEF', title: 'Pipe leaking onto the street', status: 'in_progress', priority: 'high', category: 'Water', ward: 'Ward 1',
    createdAt: '2026-12-28T00:00:00.000Z', dueDate: '2026-12-30T00:00:00.000Z', description: 'Water everywhere.', address: 'Lane 4', lat: 20, lng: 85, attachments: [],
  },
});

const server = (role: string, allowed: string[] = []) => {
  const sent: string[] = [];
  const account = { id: '1', fullName: 'Meera', email: 'm@example.test', phone: '', role, areaId: null, departmentId: 'd1', emailVerified: true };
  vi.stubGlobal('fetch', vi.fn(async (input: Request | string) => {
    const request = input instanceof Request ? input : new Request(input, { method: 'POST' });
    const path = new URL(request.url).pathname.replace('/api/v1', '');
    if (path === '/auth/refresh') return ok({ accessToken: 't', user: account });
    if (path === '/me') return request.headers.get('Authorization') ? ok(account) : reply(401, { success: false, error: {} });
    if (request.method !== 'GET') sent.push(path);
    return ok(path.startsWith('/assignments/') ? task(allowed) : []);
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

describe('field staff screens', () => {
  it('turns away a citizen', async () => {
    server('citizen');
    const router = open('/tasks');
    await screen.findByRole('heading', { name: 'My account' });
    expect(router.state.location.pathname).toBe('/account');
  });

  it('will not resolve without a description and a photo', async () => {
    const sent = server('field_staff', ['update', 'resolve']);
    open('/tasks/a1');
    await userEvent.click(await screen.findByRole('button', { name: 'Mark resolved' }));
    await userEvent.click(screen.getByRole('button', { name: 'Resolve complaint' }));
    expect(screen.getByRole('alert')).toHaveTextContent('at least 10 characters');
    await userEvent.type(screen.getByLabelText('What did you fix?'), 'Replaced the joint.');
    await userEvent.click(screen.getByRole('button', { name: 'Resolve complaint' }));
    expect(screen.getByRole('alert')).toHaveTextContent('"after" photo');
    expect(sent).toHaveLength(0);
  });
});
