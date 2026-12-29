import type { ComplaintStatus } from '@civictrack/shared';
import L from 'leaflet';
import { useEffect, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { Link } from 'react-router';
import { CENTER } from '../../domain/seed';

export type Pin = { id: string; title: string; status: ComplaintStatus; lat: number; lng: number; to?: string; other?: boolean; note?: string };
export type Bounds = { west: number; south: number; east: number; north: number };

const color = (s: ComplaintStatus) => s === 'resolved' || s === 'closed' ? '#0f766e' : s === 'rejected' ? '#6b7785' : s === 'in_progress' || s === 'reopened' ? '#c96a12' : '#2a6fb8';
const bubble = (n: number) => L.divIcon({ className: '', iconSize: [40, 40], html: `<span style="display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:#12355b;color:#fff;font-weight:700;border:3px solid #fff">${n}</span>` });
const Tiles = () => <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />;

/** Groups pins that would overlap at the current zoom level. */
const Clusters = ({ pins }: { pins: Pin[] }) => {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const cells = new Map<string, Pin[]>();
  for (const pin of pins) {
    const p = map.project([pin.lat, pin.lng], zoom);
    const key = zoom >= 16 ? pin.id : `${Math.floor(p.x / 56)}:${Math.floor(p.y / 56)}`;
    cells.set(key, [...(cells.get(key) ?? []), pin]);
  }
  return <>{[...cells.entries()].map(([key, group]) => {
    const pin = group[0]!;
    if (group.length > 1) {
      const at: [number, number] = [group.reduce((s, p) => s + p.lat, 0) / group.length, group.reduce((s, p) => s + p.lng, 0) / group.length];
      return <Marker key={key} position={at} icon={bubble(group.length)} title={`${group.length} issues, select to zoom in`} eventHandlers={{ click: () => map.setView(at, zoom + 2) }} />;
    }
    return (
      <CircleMarker key={key} center={[pin.lat, pin.lng]} radius={9} pathOptions={pin.other
        ? { color: color(pin.status), weight: 3, dashArray: '3 3', fillColor: '#fff', fillOpacity: 0.85 }
        : { color: '#fff', weight: 2, fillColor: color(pin.status), fillOpacity: 1 }}>
        <Popup>
          <strong>{pin.title}</strong><br />{pin.other ? 'Reported by someone else, approximate place' : pin.note ?? pin.id}<br />{pin.status.replace('_', ' ')}<br />
          {pin.to && <Link to={pin.to}>View details</Link>}
        </Popup>
      </CircleMarker>
    );
  })}</>;
};

/** Reports the visible area once on load and again after each move or zoom. */
const Watch = ({ onBounds }: { onBounds: (b: Bounds) => void }) => {
  const report = () => {
    const b = map.getBounds();
    const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));
    onBounds({ west: clamp(b.getWest(), 180), south: clamp(b.getSouth(), 90), east: clamp(b.getEast(), 180), north: clamp(b.getNorth(), 90) });
  };
  const map = useMapEvents({ moveend: report });
  useEffect(report, []);
  return null;
};

export const MapView = ({ pins, className = 'h-96', onBounds }: { pins: Pin[]; className?: string; onBounds?: (b: Bounds) => void }) => (
  <MapContainer center={pins.length === 1 ? [pins[0]!.lat, pins[0]!.lng] : CENTER} zoom={pins.length === 1 ? 15 : 13} scrollWheelZoom={false}
    className={`w-full rounded-panel border border-line ${className}`}>
    <Tiles /><Clusters pins={pins} />{onBounds && <Watch onBounds={onBounds} />}
  </MapContainer>
);

type Point = { lat: number; lng: number };
const Picker = ({ value, onChange }: { value: Point | null; onChange: (p: Point) => void }) => {
  const map = useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  if (value && !map.getBounds().contains([value.lat, value.lng])) map.setView([value.lat, value.lng], 15);
  return value ? <CircleMarker center={[value.lat, value.lng]} radius={11} pathOptions={{ color: '#fff', weight: 3, fillColor: '#b42318', fillOpacity: 1 }} /> : null;
};

export const LocationPicker = (props: { value: Point | null; onChange: (p: Point) => void }) => (
  <MapContainer center={CENTER} zoom={13} className="h-72 w-full rounded-panel border border-line">
    <Tiles /><Picker {...props} />
  </MapContainer>
);
