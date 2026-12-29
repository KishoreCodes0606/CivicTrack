import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { store } from '../../app/store';
import { api, setAccessToken } from '../account/api';
import { AddressTools } from './AddressTools';

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const show = (props: Partial<Parameters<typeof AddressTools>[0]> = {}) =>
  render(<Provider store={store}><MemoryRouter><AddressTools point={null} onPick={() => {}} onAddress={() => {}} {...props} /></MemoryRouter></Provider>);

afterEach(() => {
  cleanup();
  store.dispatch(api.util.resetApiState());
  setAccessToken(null);
  vi.unstubAllGlobals();
});

describe('address tools', () => {
  it('searches only on request and moves the pin to the chosen place', async () => {
    const calls = vi.fn(async () => reply(200, { success: true, data: [{ label: 'Lane 4, Sample City', lat: 20.29, lng: 85.82 }] }));
    vi.stubGlobal('fetch', calls);
    const onPick = vi.fn();
    show({ onPick });
    await userEvent.type(screen.getByLabelText('Find a place'), 'Lane 4');
    expect(calls).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Lane 4, Sample City' }));
    expect(onPick).toHaveBeenCalledWith({ lat: 20.29, lng: 85.82 });
  });

  it('fills the address only when asked, and explains when search is off', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(503, { success: false, error: { code: 'GEOCODER_OFF', message: 'Address search is not set up on this server yet. Place the pin by hand.' } })));
    const onAddress = vi.fn();
    show({ point: { lat: 20, lng: 85 }, onAddress });
    await userEvent.click(screen.getByRole('button', { name: 'Fill address from pin' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not set up');
    expect(onAddress).not.toHaveBeenCalled();
  });
});
