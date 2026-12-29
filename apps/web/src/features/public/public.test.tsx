import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { store } from '../../app/store';
import { api } from '../account/api';
import { FollowUpPanel } from '../feedback/Feedback';
import { Track } from './Pages';

vi.mock('../../components/shared/MapView', () => ({ MapView: () => null, LocationPicker: () => null }));

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const show = (element: React.ReactNode, path = '/') => render(<Provider store={store}><MemoryRouter initialEntries={[path]}>{element}</MemoryRouter></Provider>);
const one = { id: 'CT-2026-ABCDEF', title: 'Leak', category: 'Water', status: 'closed', ward: 'Ward 1', reported: '2026-12-01', resolved: '2026-12-03', lat: 20, lng: 85 };

afterEach(() => { cleanup(); store.dispatch(api.util.resetApiState()); vi.unstubAllGlobals(); });

describe('public tracking', () => {
  it('looks a complaint up on the server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(200, { success: true, data: one })));
    show(<Track />, '/track?id=CT-2026-ABCDEF');
    expect(await screen.findByRole('heading', { name: 'Leak' })).toBeInTheDocument();
  });

  it('says when there is no such complaint', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(404, { success: false, error: { code: 'NOT_FOUND', message: 'No complaint with that ID.' } })));
    show(<Track />, '/track?id=CT-2026-ZZZZZZ');
    expect(await screen.findByText('No complaint with that ID')).toBeInTheDocument();
  });
});

describe('follow-up', () => {
  const complaint = (followUp: object) => ({ id: 'CT-1', status: 'resolved', followUp: { canRate: true, canReopen: true, reopenUntil: null, ratings: [], ...followUp } }) as never;

  it('needs a rating, and a reason to reopen', async () => {
    const sent = vi.fn();
    vi.stubGlobal('fetch', sent);
    show(<FollowUpPanel complaint={complaint({})} />);
    await userEvent.click(screen.getByRole('button', { name: 'Send rating' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a rating.');
    await userEvent.click(screen.getByRole('button', { name: /Reopen: it is not fixed/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Reopen complaint' }));
    expect(screen.getByRole('alert')).toHaveTextContent('at least 10');
    expect(sent).not.toHaveBeenCalled();
  });

  it('shows nothing when there is nothing to do', () => {
    const view = show(<FollowUpPanel complaint={complaint({ canRate: false, canReopen: false })} />);
    expect(view.container).toBeEmptyDOMElement();
  });
});
