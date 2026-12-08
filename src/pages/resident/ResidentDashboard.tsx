import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CloudLightning, MapPin, PlusCircle, RefreshCw } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { EscalationStatusBadge } from '../../components/EscalationCountdown.tsx';
import { ComplaintStatusBadge, WeatherRiskBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { ComplaintRecord, MapComplaintPoint, WeatherContext } from '../../types/index.ts';

export const ResidentDashboard: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [nearbyPoints, setNearbyPoints] = useState<MapComplaintPoint[]>([]);
  const [weather, setWeather] = useState<WeatherContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [cmpRes, mapRes, wxRes] = await Promise.all([
        apiFetch<{ complaints: ComplaintRecord[] }>('/api/complaints'),
        apiFetch<{ points: MapComplaintPoint[] }>('/api/outages/map'),
        apiFetch<{ weather: WeatherContext }>('/api/weather/check', {
          method: 'POST',
          body: JSON.stringify({
            latitude: user?.residentProfile?.default_lat ?? 12.9716,
            longitude: user?.residentProfile?.default_lng ?? 77.5946,
            locality: user?.residentProfile?.locality || 'Service Area',
          }),
        }).catch(() => ({ weather: null })),
      ]);

      setComplaints(cmpRes.complaints);
      setNearbyPoints(mapRes.points);
      setWeather(wxRes.weather);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const totalCount = complaints.length;
  const activeCount = complaints.filter(
    (c) => c.status !== 'resolved' && c.status !== 'rejected'
  ).length;
  const resolvedCount = complaints.filter((c) => c.status === 'resolved').length;

  const recentUpdates = complaints.slice(0, 5);
  const areaOutages = nearbyPoints.filter((p) => !p.isMine).slice(0, 4);

  return (
    <PortalLayout
      title={`Welcome, ${user?.fullName || 'Resident'}`}
      subtitle={
        user?.residentProfile?.locality
          ? `Service Locality: ${user.residentProfile.locality}`
          : 'Report power outages and track local restoration updates'
      }
    >
      <div className="space-y-6">
        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between">
            <span>{error}</span>
            <button onClick={loadData} className="text-xs font-semibold underline">
              Retry
            </button>
          </div>
        )}

        {/* Top Action & Summary Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <div className="bg-sky-600 text-white rounded-xl p-5 flex flex-col justify-between">
            <div>
              <div className="text-xs font-medium text-sky-100">Experiencing an Outage?</div>
              <div className="font-display font-bold text-lg mt-1">
                Submit an Outage Report
              </div>
              <p className="text-xs text-sky-100 mt-1.5">
                Pin your location on the map with automatic live weather context.
              </p>
            </div>
            <Link
              to="/resident/report"
              className="mt-4 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white text-sky-700 font-semibold text-sm rounded-lg hover:bg-sky-50 transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Report New Outage</span>
            </Link>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
            <div className="text-xs font-medium text-slate-500">Total Complaints Submitted</div>
            <div className="text-3xl font-display font-bold font-mono tabular-nums text-slate-900 mt-2">
              {loading ? '—' : totalCount}
            </div>
            <Link to="/resident/complaints" className="text-xs text-sky-700 hover:underline mt-3">
              View complaint history →
            </Link>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
            <div className="text-xs font-medium text-slate-500">Active Complaints</div>
            <div className="text-3xl font-display font-bold font-mono tabular-nums text-amber-700 mt-2">
              {loading ? '—' : activeCount}
            </div>
            <div className="text-xs text-slate-500 mt-3">
              Currently under review or dispatch
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
            <div className="text-xs font-medium text-slate-500">Resolved Complaints</div>
            <div className="text-3xl font-display font-bold font-mono tabular-nums text-emerald-700 mt-2">
              {loading ? '—' : resolvedCount}
            </div>
            <div className="text-xs text-slate-500 mt-3">
              Verified restored by utility staff
            </div>
          </div>
        </div>

        {/* Weather Context & Nearby Outages */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display font-bold text-base text-slate-900">
                Recent Complaint Updates
              </h2>
              <Link to="/resident/complaints" className="text-xs font-medium text-sky-700 hover:underline">
                View All
              </Link>
            </div>

            {loading ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-14 bg-slate-100 rounded-lg" />
                <div className="h-14 bg-slate-100 rounded-lg" />
              </div>
            ) : recentUpdates.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
                <p className="text-sm text-slate-600">You have not submitted any outage complaints yet.</p>
                <Link
                  to="/resident/report"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 hover:underline"
                >
                  Report your first power outage →
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {recentUpdates.map((cmp) => (
                  <div key={cmp.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                        <span>{cmp.complaint_code}</span>
                        <span>·</span>
                        <span>{cmp.locality}</span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                        {cmp.title}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Updated {new Date(cmp.updated_at).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <EscalationStatusBadge
                        status={cmp.status}
                        escalationStatus={cmp.escalation_status}
                        escalationDeadline={cmp.escalation_deadline}
                        reportedAt={cmp.reported_at}
                      />
                      <ComplaintStatusBadge status={cmp.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            {/* Local Weather Conditions */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CloudLightning className="w-4 h-4 text-amber-600" />
                  <h2 className="font-display font-bold text-base text-slate-900">
                    Current Weather & Risk
                  </h2>
                </div>
                <button
                  onClick={loadData}
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
                  title="Refresh weather"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {weather ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm font-medium text-slate-800">
                      {weather.weatherSummary}
                      {weather.temperatureC !== null ? ` · ${weather.temperatureC}°C` : ''}
                    </div>
                    <WeatherRiskBadge riskLevel={weather.riskLevel} />
                  </div>
                  <div className="text-xs text-slate-600 font-mono tabular-nums flex flex-wrap gap-3">
                    <span>Wind: {weather.windSpeedKmh ?? '—'} km/h</span>
                    <span>Rain: {weather.precipitationMm ?? '—'} mm</span>
                    <span>6h Forecast: {weather.rainForecastMm ?? '—'} mm</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {weather.riskExplanation}
                  </p>
                  <div className="text-[11px] text-slate-400">
                    Updated {new Date(weather.fetchedAt).toLocaleString()} · {weather.source}
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                    {weather.disclaimer}
                  </div>
                </>
              ) : (
                <div className="text-xs text-slate-500">
                  Weather telemetry unavailable right now. You can still submit outage reports.
                </div>
              )}
            </div>

            {/* Nearby Outage Information (Privacy-safe) */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-sky-600" />
                  <h2 className="font-display font-bold text-base text-slate-900">
                    Nearby Area Reports
                  </h2>
                </div>
                <Link to="/resident/map" className="text-xs font-medium text-sky-700 hover:underline">
                  Open Map
                </Link>
              </div>

              {areaOutages.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No active general outage clusters reported nearby.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {areaOutages.map((pt) => (
                    <div
                      key={pt.id}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-800 truncate">
                          {pt.locality}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {new Date(pt.reportedAt).toLocaleString()}
                        </div>
                      </div>
                      <ComplaintStatusBadge status={pt.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </PortalLayout>
  );
};
