import { placeSearchSchema, type Place } from '@civictrack/shared';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { errorMessage } from '../account/api';
import { useLazyReversePlaceQuery, useLazySearchPlacesQuery } from './api';

type Point = { lat: number; lng: number };

/** Search runs only on the button, and the address is filled only when asked, so typing is never overwritten. */
export const AddressTools = ({ point, onPick, onAddress }: { point: Point | null; onPick: (p: Point) => void; onAddress: (label: string) => void }) => {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [search, searching] = useLazySearchPlacesQuery();
  const [reverse, reversing] = useLazyReversePlaceQuery();

  const find = async () => {
    const checked = placeSearchSchema.safeParse({ q: text });
    if (!checked.success) return setProblem(checked.error.issues[0]!.message);
    setProblem('');
    const result = await search(checked.data.q, true);
    if (result.error) setProblem(errorMessage(result.error));
    else setPlaces(result.data ?? []);
  };
  const fill = async () => {
    setProblem('');
    const result = await reverse(point!, true);
    if (result.error) setProblem(errorMessage(result.error));
    else if (result.data) onAddress(result.data.label.slice(0, 200));
    else setProblem('No address was found for that spot.');
  };

  return (
    <div className="flex flex-col gap-2">
      <Input label="Find a place" value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void find(); } }} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" loading={searching.isFetching} onClick={find}>Search</Button>
        {point && <Button variant="secondary" size="sm" loading={reversing.isFetching} onClick={fill}>Fill address from pin</Button>}
      </div>
      {problem && <p role="alert" className="text-sm text-danger-700">{problem}</p>}
      {places && (places.length === 0 ? <p className="text-sm text-muted">No places found.</p> : (
        <ul className="divide-y divide-line rounded-control border border-line">{places.map((p, i) => (
          <li key={i}><button type="button" className="min-h-11 w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-tint" onClick={() => { onPick({ lat: p.lat, lng: p.lng }); setPlaces(null); }}>{p.label}</button></li>
        ))}</ul>
      ))}
      <p className="text-xs text-muted">Place search by OpenStreetMap. What you search for is sent to them.</p>
    </div>
  );
};
