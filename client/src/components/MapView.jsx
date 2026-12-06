// Leaflet + OpenStreetMap maps (no API key needed).
import { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Circle, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

const pin = (emoji) => L.divIcon({ className: '', html: `<div class="crop-pin" style="width:34px;height:34px">${emoji}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] });
const mePin = L.divIcon({ className: '', html: '<div class="me-pin" style="width:18px;height:18px"></div>', iconSize: [18, 18], iconAnchor: [9, 9] });

function Recenter({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    map.setView([center[1], center[0]], zoom ?? map.getZoom());
  }, [center[0], center[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

// markers: [{ id, coords:[lng,lat], emoji, popup }]
export function MapView({ center, radiusKm, markers = [], height = 'h-80', zoom = 11, onMarkerClick }) {
  return (
    <MapContainer center={[center[1], center[0]]} zoom={zoom} className={`${height} w-full`} scrollWheelZoom={false}>
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Recenter center={center} />
      <Marker position={[center[1], center[0]]} icon={mePin} />
      {radiusKm && <Circle center={[center[1], center[0]]} radius={radiusKm * 1000} pathOptions={{ color: '#2f6b3a', weight: 1.5, fillOpacity: 0.05 }} />}
      {markers.map((m) => (
        <Marker key={m.id} position={[m.coords[1], m.coords[0]]} icon={pin(m.emoji)} eventHandlers={{ click: () => onMarkerClick?.(m.id) }}>
          {m.popup && <Popup>{m.popup}</Popup>}
        </Marker>
      ))}
    </MapContainer>
  );
}

function ClickToSet({ onPick }) {
  useMapEvents({ click: (e) => onPick([Math.round(e.latlng.lng * 10000) / 10000, Math.round(e.latlng.lat * 10000) / 10000]) });
  return null;
}

export function LocationPicker({ value, onChange, height = 'h-64' }) {
  const c = value || [77.5843, 28.4507];
  return (
    <MapContainer center={[c[1], c[0]]} zoom={11} className={`${height} w-full`} scrollWheelZoom={false}>
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Recenter center={c} />
      <ClickToSet onPick={onChange} />
      {value && <Marker position={[value[1], value[0]]} icon={pin('📍')} />}
    </MapContainer>
  );
}

export function useGeolocate(onFound, onError) {
  return () => {
    if (!navigator.geolocation) return onError?.('Location not supported on this device');
    navigator.geolocation.getCurrentPosition(
      (p) => onFound([Math.round(p.coords.longitude * 10000) / 10000, Math.round(p.coords.latitude * 10000) / 10000]),
      () => onError?.('Could not get your location. Tap on the map instead.'),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };
}
