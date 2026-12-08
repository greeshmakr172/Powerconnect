import React, { useEffect, useState } from 'react';
import { CloudLightning, Crosshair, RefreshCw } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { WeatherRiskBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { WeatherContext } from '../../types/index.ts';

interface StoredWeatherRow {
  id: string;
  locality: string;
  latitude: number;
  longitude: number;
  temperature_c: number | null;
  precipitation_mm: number | null;
  rain_forecast_mm: number | null;
  wind_speed_kmh: number | null;
  weather_summary: string;
  risk_level: string;
  risk_explanation: string;
  source: string;
  fetched_at: string;
}

export const ResidentWeatherPage: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const [lat, setLat] = useState(String(user?.residentProfile?.default_lat ?? 12.9716));
  const [lng, setLng] = useState(String(user?.residentProfile?.default_lng ?? 77.5946));
  const [locality, setLocality] = useState(user?.residentProfile?.locality || 'My Locality');
  const [currentWeather, setCurrentWeather] = useState<WeatherContext | null>(null);
  const [history, setHistory] = useState<StoredWeatherRow[]>([]);
  const [disclaimer, setDisclaimer] = useState(
    'Weather conditions indicate possible outage risk and do not confirm that a power outage will occur.'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const checkWeather = async (targetLat = Number(lat), targetLng = Number(lng)) => {
    setLoading(true);
    setError('');
    try {
      const [wxRes, alertsRes] = await Promise.all([
        apiFetch<{ weather: WeatherContext }>('/api/weather/check', {
          method: 'POST',
          body: JSON.stringify({
            latitude: targetLat,
            longitude: targetLng,
            locality,
          }),
        }),
        apiFetch<{ records: StoredWeatherRow[]; disclaimer: string }>('/api/weather/alerts'),
      ]);
      setCurrentWeather(wxRes.weather);
      setHistory(alertsRes.records);
      setDisclaimer(alertsRes.disclaimer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch weather risk.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkWeather();
  }, []);

  const handleGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const nextLat = pos.coords.latitude.toFixed(5);
      const nextLng = pos.coords.longitude.toFixed(5);
      setLat(nextLat);
      setLng(nextLng);
      checkWeather(Number(nextLat), Number(nextLng));
    });
  };

  return (
    <PortalLayout
      title="Weather Alerts"
      subtitle="Live Open-Meteo conditions and multi-factor electrical outage risk indicators"
    >
      <div className="space-y-6">
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          {disclaimer}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Locality</label>
              <input
                type="text"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Latitude</label>
              <input
                type="number"
                step="0.0001"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg w-32"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Longitude</label>
              <input
                type="number"
                step="0.0001"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg w-32"
              />
            </div>
            <button
              onClick={() => checkWeather()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-sky-600 text-white rounded-lg hover:bg-sky-700 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span>Check Conditions</span>
            </button>
            <button
              onClick={handleGps}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
            >
              <Crosshair className="w-4 h-4" />
              <span>Use GPS</span>
            </button>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          {currentWeather && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2 border-t border-slate-200">
              <div className="md:col-span-2 space-y-2">
                <div className="flex items-center gap-2">
                  <CloudLightning className="w-5 h-5 text-amber-600" />
                  <span className="font-display font-bold text-lg text-slate-900">
                    {currentWeather.weatherSummary}
                  </span>
                  <WeatherRiskBadge riskLevel={currentWeather.riskLevel} />
                </div>
                <p className="text-sm text-slate-600">{currentWeather.riskExplanation}</p>
                <div className="text-xs text-slate-400">
                  Source: {currentWeather.source} · Last updated{' '}
                  {new Date(currentWeather.fetchedAt).toLocaleString()}
                </div>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Temperature & Wind</div>
                <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900">
                  {currentWeather.temperatureC ?? '—'} °C
                </div>
                <div className="text-xs font-mono text-slate-600 mt-1">
                  Wind: {currentWeather.windSpeedKmh ?? '—'} km/h (Gusts{' '}
                  {currentWeather.windGustsKmh ?? '—'} km/h)
                </div>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-xs text-slate-500">Rainfall Telemetry</div>
                <div className="mt-1 text-lg font-mono font-bold tabular-nums text-slate-900">
                  {currentWeather.precipitationMm ?? '—'} mm
                </div>
                <div className="text-xs font-mono text-slate-600 mt-1">
                  Next 6h Forecast: {currentWeather.rainForecastMm ?? '—'} mm
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display font-bold text-base text-slate-900">
              Recent Local Weather Snapshots
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {history.slice(0, 12).map((row) => (
              <div key={row.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-900">
                    {row.locality || `${row.latitude.toFixed(3)}, ${row.longitude.toFixed(3)}`}{' '}
                    <span className="font-normal text-slate-500">· {row.weather_summary}</span>
                  </div>
                  <div className="text-xs text-slate-600">{row.risk_explanation}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {new Date(row.fetched_at).toLocaleString()}
                  </span>
                  <WeatherRiskBadge riskLevel={row.risk_level} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PortalLayout>
  );
};
