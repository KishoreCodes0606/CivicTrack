import { cleanup, render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { store } from '../../app/store';
import { api } from '../account/api';
import { LiveUpdates } from './Live';

const socket = vi.hoisted(() => ({
  handlers: {} as Record<string, (arg?: unknown) => void>,
  on(name: string, handler: (arg?: unknown) => void) { this.handlers[name] = handler; },
  connect: vi.fn(),
  disconnect: vi.fn(),
}));
vi.mock('socket.io-client', () => ({ io: () => socket }));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('live updates', () => {
  it('refetches what a message is about, and closes with the screen', () => {
    const invalidate = vi.spyOn(api.util, 'invalidateTags');
    const view = render(<Provider store={store}><LiveUpdates /></Provider>);
    socket.handlers.notification!();
    socket.handlers.complaint!();
    expect(invalidate.mock.calls).toEqual([[['Notifications']], [['Complaints']]]);
    view.unmount();
    expect(socket.disconnect).toHaveBeenCalled();
    invalidate.mockRestore();
  });

  it('renews the session before reconnecting after the server closes it', async () => {
    vi.useFakeTimers();
    const fetched = vi.fn(async () => new Response(JSON.stringify({ success: true, data: { accessToken: 't' } })));
    vi.stubGlobal('fetch', fetched);
    render(<Provider store={store}><LiveUpdates /></Provider>);
    socket.handlers.disconnect!('io server disconnect');
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetched).toHaveBeenCalled();
    expect(socket.connect).toHaveBeenCalled();
  });
});
