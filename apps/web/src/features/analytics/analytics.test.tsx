import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { store } from '../../app/store';
import { api, setAccessToken } from '../account/api';
import { Analytics, duration } from './Analytics';
import { Escalations } from './Escalations';

const reply = (data: unknown, meta?: object) => new Response(JSON.stringify({ success: true, data, meta }), { headers: { 'Content-Type': 'application/json' } });
const show = (element: React.ReactNode) => render(<Provider store={store}><MemoryRouter>{element}</MemoryRouter></Provider>);
const paths: string[] = [];

const server = () => vi.stubGlobal('fetch', vi.fn(async (input: Request) => {
  const url = new URL(input.url);
  paths.push(url.pathname.replace('/api/v1', '') + url.search);
  if (url.pathname.endsWith('/overview')) return reply({ total: 7, open: 2, overdue: 1, resolved: 5, avgResolutionHours: null, onTimePercent: 80, avgRating: 4.5, reopened: 1, byStatus: [], weekly: [] });
  if (url.pathname.endsWith('/escalations')) return reply([{ id: 'e1', complaintId: 'CT-1', title: 'Leak', level: 2, reason: 'Needs a budget', open: true, at: '2026-12-28T00:00:00.000Z', resolvedAt: null }], { page: 1, limit: 20, total: 1 });
  return reply([]);
}));

afterEach(() => { cleanup(); store.dispatch(api.util.resetApiState()); setAccessToken(null); vi.unstubAllGlobals(); paths.length = 0; });

describe('analytics', () => {
  it('asks again for the chosen period', async () => {
    server();
    show(<Analytics />);
    expect(await screen.findByText('80%')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Period'), '30');
    await vi.waitFor(() => expect(paths).toContain('/analytics/overview?days=30'));
  });

  it('words durations for reading', () => {
    expect([duration(null), duration(10), duration(72)]).toEqual(['n/a', '10 h', '3 days']);
  });

  it('links each escalation to its complaint', async () => {
    server();
    show(<Escalations base="/office/complaints" />);
    expect(await screen.findByRole('link', { name: 'Leak' })).toHaveAttribute('href', '/office/complaints/CT-1');
    expect(screen.getByText('With Super Admin')).toBeInTheDocument();
  });
});
