import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

interface AnalyticsResponse {
  overTime: Array<{ date: string; total: number; resolved: number; active: number }>;
  byLocality: Array<{ locality: string; total: number; resolved: number; active: number }>;
  summary: {
    total: number;
    resolved: number;
    active: number;
    avgResolutionHours: number | null;
  };
  technicianWorkload: Array<{
    name: string;
    badge: string;
    availability: string;
    completed: number;
    active: number;
  }>;
  weatherCorrelation: Array<{ riskLevel: string; complaintCount: number }>;
  correlationNote: string;
}

export const AdminAnalyticsPage: React.FC = () => {
  const { apiFetch, token } = useAuth();
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);

  const loadAnalytics = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const res = await apiFetch<AnalyticsResponse>(`/api/admin/analytics?${params.toString()}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const handleExportCsv = async () => {
    if (!token) return;
    const params = new URLSearchParams();
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    const res = await fetch(`/api/admin/analytics/export?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'powerconnect-outage-report.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <PortalLayout
      title="Reports & Analytics"
      subtitle="Database-backed outage trends, resolution times, technician workload, and weather correlations"
    >
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <button
              onClick={loadAnalytics}
              className="px-3.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              Apply Range
            </button>
          </div>

          <button
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download CSV Report</span>
          </button>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Complaints in Range</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1">
              {loading ? '—' : data?.summary.total ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Resolved</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums text-emerald-700 mt-1">
              {loading ? '—' : data?.summary.resolved ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Active</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums text-amber-700 mt-1">
              {loading ? '—' : data?.summary.active ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Avg Resolution Time</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums text-sky-700 mt-1">
              {data?.summary.avgResolutionHours !== null && data?.summary.avgResolutionHours !== undefined
                ? `${data.summary.avgResolutionHours} hrs`
                : 'N/A'}
            </div>
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display font-bold text-base text-slate-900">
              Complaints Over Time
            </h2>
            <div className="h-64">
              {data && data.overTime.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.overTime}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="total" name="Total" stroke="#0f172a" strokeWidth={2} />
                    <Line type="monotone" dataKey="resolved" name="Resolved" stroke="#16a34a" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No time-series complaint records in selected range.
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display font-bold text-base text-slate-900">
              Complaints by Locality
            </h2>
            <div className="h-64">
              {data && data.byLocality.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.byLocality}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="locality" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="active" name="Active" fill="#d97706" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="resolved" name="Resolved" fill="#16a34a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No locality breakdown available yet.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Technician Workload & Weather Correlation */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display font-bold text-base text-slate-900">
              Technician Workload
            </h2>
            {data && data.technicianWorkload.length > 0 ? (
              <div className="divide-y divide-slate-200">
                {data.technicianWorkload.map((t) => (
                  <div key={t.badge} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{t.name}</span>{' '}
                      <span className="font-mono text-slate-500">({t.badge})</span>
                    </div>
                    <div className="font-mono tabular-nums text-slate-700">
                      Active: <strong>{t.active}</strong> · Completed: <strong>{t.completed}</strong>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">No technician workload data yet.</div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="font-display font-bold text-base text-slate-900">
              Weather-Related Reporting Patterns (Correlation)
            </h2>
            {data && data.weatherCorrelation.length > 0 ? (
              <div className="divide-y divide-slate-200">
                {data.weatherCorrelation.map((w) => (
                  <div key={w.riskLevel} className="py-2.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{w.riskLevel}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {w.complaintCount} reports
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-500">No weather correlation records yet.</div>
            )}
            <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
              {data?.correlationNote ||
                'Weather patterns and complaint counts reflect observed operational correlations rather than proven electrical root causes.'}
            </p>
          </div>
        </div>
      </div>
    </PortalLayout>
  );
};
