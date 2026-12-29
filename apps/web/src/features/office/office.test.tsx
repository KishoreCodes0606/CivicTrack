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

const complaint = {
  id: 'CT-2026-ABCDEF', title: 'Pipe leaking onto the street', status: 'under_review', priority: 'high', category: 'Water', ward: 'Ward 1',
  createdAt: '2026-12-28T00:00:00.000Z', dueDate: '2026-12-30T00:00:00.000Z', description: 'Water everywhere.', address: 'Lane 4', lat: 20, lng: 85,
  department: 'Water Supply', attachments: [], rejectionReason: null,
  official: { version: 3, citizenName: 'Asha', departmentId: 'd1', acceptedAt: null, duplicateOf: null, assignee: null, transferRequest: null, allowed: ['accept', 'reject'], work: { updates: [], resolutions: [] }, titleHidden: false, ratings: [] },
};

const server = (role: string, refusal?: string) => {
  const sent: { path: string; body: unknown }[] = [];
  const account = { id: '1', fullName: 'Officer', email: 'o@example.test', phone: '', role, areaId: null, departmentId: 'd1', emailVerified: true };
  vi.stubGlobal('fetch', vi.fn(async (input: Request | string) => {
    const request = input instanceof Request ? input : new Request(input, { method: 'POST' });
    const path = new URL(request.url).pathname.replace('/api/v1', '');
    if (path === '/auth/refresh') return ok({ accessToken: 't', user: account });
    if (path === '/me') return request.headers.get('Authorization') ? ok(account) : reply(401, { success: false, error: {} });
    if (request.method !== 'GET') {
      sent.push({ path, body: await request.json() });
      return refusal ? reply(409, { success: false, error: { code: 'STALE', message: refusal } }) : ok(complaint);
    }
    return ok(path.endsWith(complaint.id) ? complaint : []);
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

describe('department screens', () => {
  it('turns away a citizen', async () => {
    server('citizen');
    const router = open('/office');
    await screen.findByRole('heading', { name: 'My account' });
    expect(router.state.location.pathname).toBe('/account');
  });

  it('offers only the allowed steps and sends the version on screen', async () => {
    const sent = server('dept_admin', 'This complaint changed while you were looking at it.');
    open(`/office/complaints/${complaint.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    expect(screen.queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument();
    expect(sent).toEqual([{ path: `/complaints/${complaint.id}/accept`, body: { version: 3 } }]);
    expect(await screen.findByRole('alert')).toHaveTextContent('changed while you were looking');
  });

  it('asks for a reason before rejecting', async () => {
    const sent = server('dept_admin');
    open(`/office/complaints/${complaint.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Reject' }).at(-1)!);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });
});
