import React, { useEffect, useState } from 'react';
import { OutageMap, WeatherMapPoint } from '../../components/OutageMap.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { MapComplaintPoint, OutageIncident } from '../../types/index.ts';

export const ResidentMapPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [points, setPoints] = useState<MapComplaintPoint[]>([]);
  const [incidents, setIncidents] = useState<OutageIncident[]>([]);
  const [weatherPoints, setWeatherPoints] = useState<WeatherMapPoint[]>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showMarkers, setShowMarkers] = useState(true);
  const [showWeatherLayer, setShowWeatherLayer] = useState(false);
  const [includeResolved, setIncludeResolved] = useState(false);
  const [locality, setLocality] = useState('');
  const [loading, setLoading] = useState(true);

  const loadMap = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('includeResolved', String(includeResolved));
      if (locality.trim()) params.set('locality', locality.trim());
      const res = await apiFetch<{
        points: MapComplaintPoint[];
        incidents: OutageIncident[];
        weatherPoints: WeatherMapPoint[];
        weatherDisclaimer: string;
      }>(`/api/outages/map?${params.toString()}`);
      setPoints(res.points);
      setIncidents(res.incidents);
      setWeatherPoints(res.weatherPoints);
      setDisclaimer(res.weatherDisclaimer);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMap();
  }, [includeResolved]);

  return (
    <PortalLayout
      title="Outage Map"
      subtitle="General outage concentration and local weather risk areas (resident identities remain private)"
    >
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showHeatmap}
                onChange={(e) => setShowHeatmap(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Heat Map Layer</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showMarkers}
                onChange={(e) => setShowMarkers(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Area Outage Markers</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showWeatherLayer}
                onChange={(e) => setShowWeatherLayer(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Weather Risk Layer</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeResolved}
                onChange={(e) => setIncludeResolved(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>Include Resolved</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              placeholder="Filter locality..."
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <button
              onClick={loadMap}
              className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg"
            >
              Apply
            </button>
          </div>
        </div>

        <OutageMap
          heightClass="h-[520px]"
          points={points}
          incidents={incidents}
          weatherPoints={weatherPoints}
          showHeatmap={showHeatmap}
          showMarkers={showMarkers}
          showWeatherLayer={showWeatherLayer}
          showIncidents={true}
        />

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              <strong className="text-red-700">Red Heat:</strong> High concentration
            </span>
            <span>
              <strong className="text-orange-600">Orange Heat:</strong> Moderate concentration
            </span>
            <span>
              <strong className="text-amber-600">Yellow Heat:</strong> Low concentration
            </span>
            {showWeatherLayer && (
              <span>
                <strong>Weather Zones:</strong> Green (Low) / Yellow (Moderate) / Red (High Risk)
              </span>
            )}
          </div>
          <div className="font-mono tabular-nums">
            {loading ? 'Loading coordinates...' : `${points.length} area records displayed`}
          </div>
        </div>

        {showWeatherLayer && disclaimer && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {disclaimer}
          </div>
        )}
      </div>
    </PortalLayout>
  );
};
