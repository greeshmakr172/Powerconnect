import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { MapComplaintPoint, OutageIncident } from '../types/index.ts';

// Fix Leaflet default icon asset paths in bundled Vite builds
delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

export interface WeatherMapPoint {
  id: string;
  latitude: number;
  longitude: number;
  locality: string;
  temperature_c: number | null;
  precipitation_mm: number | null;
  rain_forecast_mm: number | null;
  wind_speed_kmh: number | null;
  weather_summary: string | null;
  risk_level: string;
  risk_explanation: string;
  fetched_at: string;
}

interface OutageMapProps {
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  points?: MapComplaintPoint[];
  incidents?: OutageIncident[];
  weatherPoints?: WeatherMapPoint[];
  showHeatmap?: boolean;
  showMarkers?: boolean;
  showWeatherLayer?: boolean;
  showIncidents?: boolean;
  interactivePicker?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (lat: number, lng: number) => void;
  onSelectComplaint?: (complaint: MapComplaintPoint) => void;
  onSelectArea?: (locality: string, complaintsInArea: MapComplaintPoint[]) => void;
}

function getMarkerColor(status: string): string {
  if (status === 'resolved') return '#16a34a';
  if (status === 'in_progress' || status === 'restoration_reported') return '#ea580c';
  if (status === 'assigned' || status === 'verified') return '#2563eb';
  return '#dc2626';
}

function getWeatherColor(risk: string): string {
  if (risk === 'High Risk') return '#dc2626';
  if (risk === 'Moderate Risk') return '#eab308';
  if (risk === 'Low Risk') return '#16a34a';
  return '#64748b';
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const OutageMap: React.FC<OutageMapProps> = ({
  center = [12.9716, 77.5946],
  zoom = 12,
  heightClass = 'h-[420px]',
  points = [],
  incidents = [],
  weatherPoints = [],
  showHeatmap = false,
  showMarkers = true,
  showWeatherLayer = false,
  showIncidents = false,
  interactivePicker = false,
  pickedCoords = null,
  onPickCoords,
  onSelectComplaint,
  onSelectArea,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<{
    markers: L.LayerGroup;
    incidents: L.LayerGroup;
    weather: L.LayerGroup;
    picker: L.LayerGroup;
    heat: L.Layer | null;
  } | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layersRef.current = {
      markers: L.layerGroup().addTo(map),
      incidents: L.layerGroup().addTo(map),
      weather: L.layerGroup().addTo(map),
      picker: L.layerGroup().addTo(map),
      heat: null,
    };

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = null;
    };
  }, []);

  // Handle interactive map clicking for picking coordinates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      if (interactivePicker && onPickCoords) {
        onPickCoords(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [interactivePicker, onPickCoords]);

  // Update picked marker
  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;

    layers.picker.clearLayers();
    if (pickedCoords) {
      const marker = L.circleMarker([pickedCoords.lat, pickedCoords.lng], {
        radius: 10,
        color: '#0f172a',
        weight: 2.5,
        fillColor: '#0284c7',
        fillOpacity: 0.9,
      }).bindPopup(
        `<div class="text-xs font-sans"><strong>Selected Location</strong><br/>${pickedCoords.lat.toFixed(5)}, ${pickedCoords.lng.toFixed(5)}</div>`
      );
      marker.addTo(layers.picker);
      map.setView([pickedCoords.lat, pickedCoords.lng], Math.max(map.getZoom(), 14));
    }
  }, [pickedCoords]);

  // Update data layers (markers, heatmap, weather risk, incidents)
  useEffect(() => {
    const map = mapRef.current;
    const layers = layersRef.current;
    if (!map || !layers) return;

    layers.markers.clearLayers();
    layers.incidents.clearLayers();
    layers.weather.clearLayers();

    if (layers.heat) {
      map.removeLayer(layers.heat);
      layers.heat = null;
    }

    // 1. Outage Complaint Markers
    if (showMarkers && points.length > 0) {
      for (const pt of points) {
        const color = getMarkerColor(pt.status);
        const marker = L.circleMarker([pt.latitude, pt.longitude], {
          radius: pt.isMine ? 9 : 7,
          color: pt.isMine ? '#0f172a' : '#ffffff',
          weight: pt.isMine ? 2.5 : 1.5,
          fillColor: color,
          fillOpacity: 0.9,
        });

        const popupHtml = `
          <div style="min-width:190px;font-family:sans-serif;font-size:12px;line-height:1.4">
            <div style="font-weight:700;color:#0f172a">${escapeHtml(pt.complaintCode)} · ${escapeHtml(pt.locality)}</div>
            <div style="margin-top:3px;color:#334155">${escapeHtml(pt.title)}</div>
            <div style="margin-top:4px;color:#64748b">Status: <strong>${escapeHtml(pt.status.replace('_', ' '))}</strong></div>
            ${pt.weatherRiskLevel ? `<div style="color:#64748b">Weather: ${escapeHtml(pt.weatherRiskLevel)}</div>` : ''}
            <div style="margin-top:3px;color:#94a3b8;font-size:11px">${new Date(pt.reportedAt).toLocaleString()}</div>
          </div>
        `;
        marker.bindPopup(popupHtml);
        marker.on('click', () => {
          if (onSelectComplaint) onSelectComplaint(pt);
          if (onSelectArea) {
            const areaPts = points.filter(
              (p) => p.locality.toLowerCase() === pt.locality.toLowerCase()
            );
            onSelectArea(pt.locality, areaPts);
          }
        });
        marker.addTo(layers.markers);
      }
    }

    // 2. Smart Outage Heat Map (Red = high, Orange = moderate, Yellow = low)
    if (showHeatmap && points.length > 0) {
      let cancelled = false;
      (window as unknown as { L: typeof L }).L = L;
      import('leaflet.heat').then(() => {
        if (cancelled || !mapRef.current || !layersRef.current) return;
        const heatPoints: Array<[number, number, number]> = points.map((p) => {
          const weight =
            p.priority === 'critical' ? 1.0 : p.priority === 'high' ? 0.85 : 0.6;
          return [p.latitude, p.longitude, weight];
        });

        const heatFactory = (L as unknown as {
          heatLayer?: (pts: Array<[number, number, number]>, opts?: Record<string, unknown>) => L.Layer;
        }).heatLayer;

        if (heatFactory) {
          const layer = heatFactory(heatPoints, {
            radius: 30,
            blur: 22,
            maxZoom: 17,
            minOpacity: 0.45,
            gradient: {
              0.25: '#facc15', // Yellow: Low concentration
              0.55: '#f97316', // Orange: Moderate concentration
              0.9: '#dc2626',  // Red: High concentration
            },
          });
          layer.addTo(mapRef.current);
          layersRef.current.heat = layer;
        }
      });

      return () => {
        cancelled = true;
      };
    }

    // 3. AI-Detected Cluster / Incident Areas
    if (showIncidents && incidents.length > 0) {
      for (const inc of incidents) {
        const circle = L.circle([inc.center_lat, inc.center_lng], {
          radius: inc.radius_meters,
          color: inc.status === 'confirmed' ? '#dc2626' : '#7c3aed',
          weight: 2,
          dashArray: inc.status === 'confirmed' ? undefined : '6 4',
          fillColor: inc.status === 'confirmed' ? '#ef4444' : '#8b5cf6',
          fillOpacity: 0.14,
        }).bindPopup(
          `<div style="font-size:12px;font-family:sans-serif">
            <strong>${escapeHtml(inc.incident_code)} (${escapeHtml(inc.status.toUpperCase())})</strong><br/>
            Locality: ${escapeHtml(inc.locality)}<br/>
            Clustered Complaints: ${inc.complaint_count} (${escapeHtml(inc.evidence_level)} evidence)
          </div>`
        );
        circle.addTo(layers.incidents);
      }
    }

    // 4. Separate Weather Risk Layer (Green = Low, Yellow = Moderate, Red = High)
    if (showWeatherLayer && weatherPoints.length > 0) {
      for (const wp of weatherPoints) {
        const color = getWeatherColor(wp.risk_level);
        const zone = L.circle([wp.latitude, wp.longitude], {
          radius: 1400,
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.18,
        }).bindPopup(
          `<div style="min-width:200px;font-size:12px;font-family:sans-serif">
            <div style="font-weight:700;color:${color}">Weather Risk: ${escapeHtml(wp.risk_level)}</div>
            <div style="margin-top:2px;color:#0f172a">${escapeHtml(wp.locality || 'Coordinates')}</div>
            <div style="margin-top:4px;color:#334155">${escapeHtml(wp.weather_summary || '')} ${
              wp.temperature_c !== null ? `· ${wp.temperature_c}°C` : ''
            } ${wp.wind_speed_kmh !== null ? `· Wind ${wp.wind_speed_kmh} km/h` : ''}</div>
            <div style="margin-top:4px;color:#475569">${escapeHtml(wp.risk_explanation)}</div>
            <div style="margin-top:4px;color:#94a3b8;font-size:11px">Updated ${new Date(wp.fetched_at).toLocaleString()}</div>
            <div style="margin-top:4px;color:#64748b;font-size:10px;border-top:1px solid #e2e8f0;padding-top:3px">Weather risk indicates potential hazard only; not a confirmed outage.</div>
          </div>`
        );
        zone.addTo(layers.weather);
      }
    }
  }, [
    points,
    incidents,
    weatherPoints,
    showHeatmap,
    showMarkers,
    showWeatherLayer,
    showIncidents,
    onSelectComplaint,
    onSelectArea,
  ]);

  // Fit bounds when points arrive and not picking
  useEffect(() => {
    const map = mapRef.current;
    if (!map || pickedCoords) return;
    const allCoords: Array<[number, number]> = [
      ...points.map((p): [number, number] => [p.latitude, p.longitude]),
      ...incidents.map((i): [number, number] => [i.center_lat, i.center_lng]),
    ];
    if (allCoords.length > 0) {
      const bounds = L.latLngBounds(allCoords);
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    }
  }, [points.length, incidents.length, pickedCoords]);

  return (
    <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
      <div ref={containerRef} className={`w-full ${heightClass}`} />
    </div>
  );
};
