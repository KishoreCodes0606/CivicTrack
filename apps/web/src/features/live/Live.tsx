import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { useAppDispatch } from '../../app/store';
import { api, getAccessToken, refresh } from '../account/api';
import { useGetNotificationsQuery } from '../portal/api';

const RETRY_MS = 5000;

/**
 * One live connection while signed in. Messages only say that something changed; the data is then fetched
 * through the normal requests, so the server's access checks always apply.
 */
export const LiveUpdates = () => {
  const dispatch = useAppDispatch();
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const socket = io({ path: '/api/v1/socket', auth: (send) => send({ token: getAccessToken() }) });

    // The server closed or refused the connection, usually because the token ran out: renew it and try again.
    const renew = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (stopped) return;
        if (await refresh()) socket.connect();
        else dispatch(api.util.invalidateTags(['Me']));
      }, RETRY_MS);
    };
    // Also on the first connection and after a dropout, in case something changed in between.
    socket.on('connect', () => dispatch(api.util.invalidateTags(['Notifications', 'Complaints'])));
    socket.on('notification', () => dispatch(api.util.invalidateTags(['Notifications'])));
    socket.on('complaint', () => dispatch(api.util.invalidateTags(['Complaints'])));
    socket.on('connect_error', (error) => { if (error.message === 'UNAUTHENTICATED') renew(); });
    socket.on('disconnect', (reason) => { if (reason === 'io server disconnect') renew(); });

    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.disconnect();
    };
  }, [dispatch]);
  return null;
};

export const Unread = () => {
  const count = useGetNotificationsQuery().data?.filter((n) => !n.read).length ?? 0;
  if (!count) return null;
  return <span className="ml-1 rounded-full bg-danger-700 px-1.5 text-[11px] font-bold text-surface">{count}<span className="sr-only"> unread</span></span>;
};
