import React, { useEffect, useState } from 'react';
import { CloudLightning, RefreshCw } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { WeatherRiskBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

interface LocalityComparisonRow {
  locality: string;
  total_complaints: number;
  active_complaints: number;
  latest_risk_level: string | null;
  avg_precip_mm: number | null;
  avg_wind_kmh: number | null;
}

interface WeatherRow {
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

export const AdminWeatherPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [comparison, setComparison] = useState<LocalityComparisonRow[]>([]);
  const [recentWeather, setRecentWeather] = useState<WeatherRow[]>([]);
  const [disclaimer, setDisclaimer] = useState(
    'Weather conditions indicate possible outage risk and do not confirm that a power outage will occur.'
  );
  const [loading, setLoading] = useState(true);

  const loadWeather = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        localityComparison: LocalityComparisonRow[];
        recentWeather: WeatherRow[];
        disclaimer: string;
      }>('/api/admin/weather');
      setComparison(res.localityComparison);
      setRecentWeather(res.recentWeather);
      setDisclaimer(res.disclaimer);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWeather();
  }, []);

  return (
    <PortalLayout
      title="Weather Risk Monitoring"
      subtitle="Compare Open-Meteo atmospheric risk against active outage complaints by locality"
    >
      <div className="space-y-6">
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-3">
          <span>{disclaimer}</span>
          <button
            onClick={loadWeather}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 rounded-md text-amber-900 font-medium shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display font-bold text-base text-slate-900">
              Locality Weather vs Complaint Volume Comparison
            </h2>
          </div>
          {comparison.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No locality comparison data recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Locality</th>
                    <th className="py-2.5 px-4 text-right">Total Reports</th>
                    <th className="py-2.5 px-4 text-right">Active Reports</th>
                    <th className="py-2.5 px-4 text-right">Avg Rain (mm)</th>
                    <th className="py-2.5 px-4 text-right">Avg Wind (km/h)</th>
                    <th className="py-2.5 px-4">Observed Risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {comparison.map((row) => (
                    <tr key={row.locality} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900">{row.locality}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {row.total_complaints}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700 font-semibold">
                        {row.active_complaints}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.avg_precip_mm !== null ? row.avg_precip_mm.toFixed(1) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                        {row.avg_wind_kmh !== null ? row.avg_wind_kmh.toFixed(1) : '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        <WeatherRiskBadge riskLevel={row.latest_risk_level} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
            <CloudLightning className="w-4 h-4 text-amber-600" />
            <h2 className="font-display font-bold text-base text-slate-900">
              Historical Weather Context Snapshots
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {recentWeather.slice(0, 15).map((wx) => (
              <div key={wx.id} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-slate-900">
                    {wx.locality || `${wx.latitude.toFixed(3)}, ${wx.longitude.toFixed(3)}`}{' '}
                    <span className="font-normal text-slate-500">· {wx.weather_summary}</span>
                  </div>
                  <div className="text-xs text-slate-600">{wx.risk_explanation}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {wx.source} · {new Date(wx.fetched_at).toLocaleString()}
                  </div>
                </div>
                <WeatherRiskBadge riskLevel={wx.risk_level} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </PortalLayout>
  );
};
