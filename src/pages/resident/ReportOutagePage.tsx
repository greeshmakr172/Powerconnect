import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CloudLightning, Crosshair, Upload } from 'lucide-react';
import { OutageMap } from '../../components/OutageMap.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { WeatherRiskBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { WeatherContext } from '../../types/index.ts';

export const ReportOutagePage: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [locality, setLocality] = useState(user?.residentProfile?.locality || '');
  const [address, setAddress] = useState(user?.residentProfile?.address || '');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: user?.residentProfile?.default_lat ?? 12.9716,
    lng: user?.residentProfile?.default_lng ?? 77.5946,
  });
  const [weather, setWeather] = useState<WeatherContext | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [imageName, setImageName] = useState<string>('');
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [nowStr, setNowStr] = useState(() => new Date().toLocaleString());

  useEffect(() => {
    const timer = setInterval(() => setNowStr(new Date().toLocaleString()), 30000);
    return () => clearInterval(timer);
  }, []);

  const fetchWeatherForCoords = useCallback(
    async (lat: number, lng: number, loc: string) => {
      setWeatherLoading(true);
      try {
        const res = await apiFetch<{ weather: WeatherContext }>('/api/weather/check', {
          method: 'POST',
          body: JSON.stringify({ latitude: lat, longitude: lng, locality: loc }),
        });
        setWeather(res.weather);
      } catch {
        setWeather(null);
      } finally {
        setWeatherLoading(false);
      }
    },
    [apiFetch]
  );

  useEffect(() => {
    fetchWeatherForCoords(coords.lat, coords.lng, locality);
  }, [coords.lat, coords.lng]);

  const handlePickMapCoords = useCallback((lat: number, lng: number) => {
    setCoords({ lat, lng });
  }, []);

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser. Please click the map or enter coordinates.');
      return;
    }
    setLocating(true);
    setError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setCoords(next);
        setLocating(false);
      },
      (geoErr) => {
        setError(`Location access unavailable: ${geoErr.message}. You can click directly on the map.`);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Please upload a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Image must be smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
        setImageName(file.name);
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ complaint: { complaint_code: string } }>('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          locality,
          address,
          latitude: coords.lat,
          longitude: coords.lng,
          priority,
          imageDataUrl: imageDataUrl || undefined,
        }),
      });
      setSubmittedCode(res.complaint.complaint_code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedCode) {
    return (
      <PortalLayout title="Outage Report Submitted" subtitle="Your report has been persisted and queued for verification">
        <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="text-xs font-mono text-slate-500">Complaint ID</div>
            <h2 className="font-display font-bold text-2xl font-mono text-slate-900">
              {submittedCode}
            </h2>
            <p className="text-sm text-slate-600 pt-1">
              Your outage report and local weather snapshot have been recorded. Administrators have been notified.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/resident/complaints"
              className="px-4 py-2.5 text-sm font-medium bg-sky-600 text-white rounded-lg hover:bg-sky-700"
            >
              Track My Complaints
            </Link>
            <button
              onClick={() => {
                setSubmittedCode(null);
                setTitle('');
                setDescription('');
                setImageDataUrl('');
                setImageName('');
              }}
              className="px-4 py-2.5 text-sm font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
            >
              Submit Another Report
            </button>
          </div>
        </div>
      </PortalLayout>
    );
  }

  return (
    <PortalLayout
      title="Report Power Outage"
      subtitle="Pin your outage location to fetch local weather context and notify dispatch"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-100 pb-3">
            <span>Report Timestamp</span>
            <span className="font-mono tabular-nums">{nowStr}</span>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Complaint Title
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={150}
              placeholder="e.g. Complete phase failure on 4th Cross Street"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Detailed Description
            </label>
            <textarea
              required
              minLength={10}
              maxLength={2000}
              rows={4}
              placeholder="Describe what happened (e.g. sparking transformer, sudden blackout across block, partial voltage drop)..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Locality / Area Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                placeholder="e.g. Indiranagar Sector 2"
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Reported Urgency
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high' | 'critical')}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="low">Low — Single premise flicker</option>
                <option value="medium">Medium — Household / street outage</option>
                <option value="high">High — Multi-building outage</option>
                <option value="critical">Critical — Downed line / hazard</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Full Street Address / Landmark
            </label>
            <input
              type="text"
              required
              minLength={3}
              placeholder="House/Building number, cross street, nearby pole or transformer"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Latitude</label>
              <input
                type="number"
                step="0.000001"
                required
                value={coords.lat}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val)) setCoords((prev) => ({ ...prev, lat: val }));
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Longitude</label>
              <input
                type="number"
                step="0.000001"
                required
                value={coords.lng}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (Number.isFinite(val)) setCoords((prev) => ({ ...prev, lng: val }));
                }}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Optional Photo Evidence (PNG/JPEG/WebP, max 2 MB)
            </label>
            <label className="flex items-center justify-between px-4 py-3 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
              <span className="flex items-center gap-2 text-xs text-slate-600">
                <Upload className="w-4 h-4 text-slate-400" />
                <span>{imageName || 'Click to attach photo (optional)'}</span>
              </span>
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange} className="hidden" />
            </label>
            {imageDataUrl && (
              <div className="mt-2 flex items-center gap-3">
                <img
                  src={imageDataUrl}
                  alt="Upload preview"
                  className="h-16 w-24 object-cover rounded border border-slate-200"
                />
                <button
                  type="button"
                  onClick={() => {
                    setImageDataUrl('');
                    setImageName('');
                  }}
                  className="text-xs text-red-600 hover:underline"
                >
                  Remove photo
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-5 text-sm font-semibold bg-sky-600 text-white rounded-lg hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? 'Submitting Complaint...' : 'Submit Power Outage Report'}
          </button>
        </form>

        {/* Map Picker & Real Weather Panel */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-sm text-slate-900">
                  Interactive Location Pin
                </h2>
                <p className="text-xs text-slate-500">
                  Click anywhere on the map or use GPS to set exact coordinates.
                </p>
              </div>
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locating}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{locating ? 'Locating...' : 'Current Location'}</span>
              </button>
            </div>

            <OutageMap
              center={[coords.lat, coords.lng]}
              zoom={14}
              heightClass="h-[300px]"
              interactivePicker
              pickedCoords={coords}
              onPickCoords={handlePickMapCoords}
              showMarkers={false}
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CloudLightning className="w-4 h-4 text-amber-600" />
                <h2 className="font-display font-bold text-sm text-slate-900">
                  Weather Context at Selected Coordinates
                </h2>
              </div>
              {weather && <WeatherRiskBadge riskLevel={weather.riskLevel} />}
            </div>

            {weatherLoading ? (
              <div className="text-xs text-slate-500 animate-pulse">
                Fetching live Open-Meteo telemetry...
              </div>
            ) : weather ? (
              <div className="space-y-2 text-xs">
                <div className="font-medium text-slate-800">{weather.weatherSummary}</div>
                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-slate-600">
                  <div>Temp: {weather.temperatureC ?? '—'} °C</div>
                  <div>Wind: {weather.windSpeedKmh ?? '—'} km/h</div>
                  <div>Current Rain: {weather.precipitationMm ?? '—'} mm</div>
                  <div>6h Rain Forecast: {weather.rainForecastMm ?? '—'} mm</div>
                </div>
                <p className="text-slate-600 leading-relaxed">{weather.riskExplanation}</p>
                <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-[11px] text-slate-500">
                  {weather.disclaimer}
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-500">
                Weather service unavailable. You can still submit your complaint normally.
              </div>
            )}
          </div>
        </div>
      </div>
    </PortalLayout>
  );
};
