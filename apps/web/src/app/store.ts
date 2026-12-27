import { configureStore, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import { act, createComplaint, type Action, type NewComplaint } from '../domain/rules';
import { seed } from '../domain/seed';
import type { Db } from '../domain/types';

// Demo persistence. When the API arrives, these thunks become API calls.
const KEY = 'civictrack-demo-v1';
type State = { db: Db; userId: string | null };

const load = (): State => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as State | null;
    if (saved?.db?.complaints) return saved;
  } catch { /* unreadable or blocked storage: start fresh */ }
  return { db: seed(), userId: null };
};

const slice = createSlice({
  name: 'demo',
  initialState: load,
  reducers: {
    replaceDb: (state, a: PayloadAction<Db>) => { state.db = a.payload; },
    signIn: (state, a: PayloadAction<string | null>) => { state.userId = a.payload; },
    reset: () => ({ db: seed(), userId: null }),
  },
});

export const { signIn, reset } = slice.actions;
export const store = configureStore({ reducer: slice.reducer, middleware: (d) => d({ serializableCheck: false, immutableCheck: false }) });

export let storageFull = false;
store.subscribe(() => {
  try { localStorage.setItem(KEY, JSON.stringify(store.getState())); storageFull = false; }
  catch { storageFull = true; }
});

type Thunk<R> = (dispatch: typeof store.dispatch, getState: typeof store.getState) => R;

/** Runs a change on a copy, so a refused step leaves the data untouched. */
export const mutate = <R,>(change: (db: Db) => R): Thunk<R> => (dispatch, getState) => {
  const db = structuredClone(getState().db);
  const result = change(db);
  dispatch(slice.actions.replaceDb(db));
  return result;
};
export const runAction = (complaintId: string, action: Action): Thunk<void> => (dispatch, getState) =>
  dispatch(mutate((db) => act(db, getState().userId ?? '', complaintId, action)));
export const submitComplaint = (input: NewComplaint): Thunk<string> => (dispatch, getState) =>
  dispatch(mutate((db) => createComplaint(db, getState().userId ?? '', input)));

export const useAppDispatch = useDispatch.withTypes<typeof store.dispatch>();
export const useAppSelector = useSelector.withTypes<ReturnType<typeof store.getState>>();
export const useDb = () => useAppSelector((s) => s.db);
export const useUser = () => useAppSelector((s) => s.db.users.find((u) => u.id === s.userId && u.active) ?? null);
