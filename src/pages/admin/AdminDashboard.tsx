import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { EscalationCountdown } from '../../components/EscalationCountdown.tsx';
import { ComplaintStatusBadge, PriorityText, WeatherRiskBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

interface AdminStats {
  totalReports: number;
  activeOutages: number;
  pendingComplaints: number;
  verifiedComplaints: number;
  assignedComplaints: number;
  inProgressComplaints: number;
  restorationReportedComplaints: number;
  resolvedComplaints: number;
  totalResidents: number;
  totalTechnicians: number;
  availableTechnicians: number;
  potentialIncidents: number;
  withinSlaCount: number;
  approachingDeadlineCount: number;
  escalatedCount: number;
  pendingEscalatedCount: number;
  resolvedAfterEscalationCount: number;
}

interface RecentComplaint {
  id: string;
  complaint_code: string;
  title: string;
  locality: string;
  status: string;
  priority: string;
  reported_at: string;
  escalation_deadline?: string | null;
  escalation_status?: string | null;
  weather_risk_level: string | null;
  resident_name: string | null;
}

export const AdminDashboard: React.FC = () => {
  const { apiFetch } = useAuth();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [recent, setRecent] = useState<RecentComplaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<{ stats: AdminStats; recentComplaints: RecentComplaint[] }>(
        '/api/admin/dashboard'
      );
      setStats(data.stats);
      setRecent(data.recentComplaints);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin statistics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const kpiCards = stats
    ? [
        { label: 'Total Outage Reports', value: stats.totalReports, tone: 'text-slate-900' },
        { label: 'Active Outages', value: stats.activeOutages, tone: 'text-red-700' },
        { label: 'Pending Review', value: stats.pendingComplaints, tone: 'text-amber-700' },
        { label: 'Verified Complaints', value: stats.verifiedComplaints, tone: 'text-sky-700' },
        { label: 'Assigned to Tech', value: stats.assignedComplaints, tone: 'text-indigo-700' },
        { label: 'In Progress', value: stats.inProgressComplaints, tone: 'text-orange-700' },
        { label: 'Restoration Reported', value: stats.restorationReportedComplaints, tone: 'text-teal-700' },
        { label: 'Resolved Outages', value: stats.resolvedComplaints, tone: 'text-emerald-700' },
        { label: 'Registered Residents', value: stats.totalResidents, tone: 'text-slate-900' },
        { label: 'Total Technicians', value: stats.totalTechnicians, tone: 'text-slate-900' },
        { label: 'Available Technicians', value: stats.availableTechnicians, tone: 'text-emerald-700' },
        { label: 'Potential AI Incidents', value: stats.potentialIncidents, tone: 'text-purple-700' },
      ]
    : [];

  return (
    <PortalLayout
      title="Operations Command Dashboard"
      subtitle="Live database metrics across complaints, dispatch crews, and spatial clusters"
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/complaints"
              className="px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              Manage Complaints
            </Link>
            <Link
              to="/admin/heatmap"
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
            >
              Open Smart Heat Map
            </Link>
            <Link
              to="/admin/ai-detection"
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
            >
              AI Incident Detection
            </Link>
            <Link
              to="/admin/escalations"
              className="px-3.5 py-2 text-xs font-semibold bg-red-600 text-white rounded-lg hover:bg-red-700"
            >
              48h Escalation SLA
            </Link>
          </div>

          <button
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Metrics</span>
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Dense 12-Metric Live KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
          {loading && !stats
            ? Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="bg-white border border-slate-200 rounded-xl p-4 h-24 animate-pulse" />
              ))
            : kpiCards.map((card) => (
                <div
                  key={card.label}
                  className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between"
                >
                  <div className="text-xs text-slate-500">{card.label}</div>
                  <div
                    className={`text-2xl font-display font-bold font-mono tabular-nums mt-2 ${card.tone}`}
                  >
                    {card.value}
                  </div>
                </div>
              ))}
        </div>

        {/* 48-Hour Escalation Summary Strip */}
        {stats && (
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="font-display font-bold text-sm text-slate-900">
                  48-Hour SLA & Escalation Summary
                </h2>
                <p className="text-xs text-slate-500">
                  Automated 3-tier resolution tracking across active and escalated complaints
                </p>
              </div>
              <Link
                to="/admin/escalations"
                className="text-xs font-semibold text-sky-700 hover:underline"
              >
                Open Escalation Management →
              </Link>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="text-xs text-emerald-800">Within SLA (&gt;24h)</div>
                <div className="text-2xl font-display font-bold font-mono tabular-nums text-emerald-900 mt-1">
                  {stats.withinSlaCount}
                </div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5">
                <div className="text-xs text-amber-800">Approaching (&lt;24h)</div>
                <div className="text-2xl font-display font-bold font-mono tabular-nums text-amber-900 mt-1">
                  {stats.approachingDeadlineCount}
                </div>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/70 p-3.5">
                <div className="text-xs text-red-800">Pending Escalated (48h+)</div>
                <div className="text-2xl font-display font-bold font-mono tabular-nums text-red-800 mt-1">
                  {stats.pendingEscalatedCount}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="text-xs text-slate-600">Resolved After Escalation</div>
                <div className="text-2xl font-display font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {stats.resolvedAfterEscalationCount}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Recent Incoming Complaints Table */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900">
              Latest Resident Outage Reports
            </h2>
            <Link to="/admin/complaints" className="text-xs font-medium text-sky-700 hover:underline">
              View All Complaints →
            </Link>
          </div>

          {recent.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No outage complaints logged in the database yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Code</th>
                    <th className="py-2.5 px-4">Title</th>
                    <th className="py-2.5 px-4">Locality</th>
                    <th className="py-2.5 px-4">Resident</th>
                    <th className="py-2.5 px-4">Priority</th>
                    <th className="py-2.5 px-4">Weather Risk</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">48h SLA</th>
                    <th className="py-2.5 px-4 text-right">Reported</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {recent.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50 h-11">
                      <td className="py-2 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {row.complaint_code}
                      </td>
                      <td className="py-2 px-4 text-slate-900 max-w-xs truncate">{row.title}</td>
                      <td className="py-2 px-4 text-slate-600 whitespace-nowrap">{row.locality}</td>
                      <td className="py-2 px-4 text-slate-600 whitespace-nowrap">
                        {row.resident_name || '—'}
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        <PriorityText priority={row.priority} />
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        <WeatherRiskBadge riskLevel={row.weather_risk_level} />
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        <ComplaintStatusBadge status={row.status} />
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        <EscalationCountdown
                          mode="compact"
                          reportedAt={row.reported_at}
                          escalationDeadline={row.escalation_deadline}
                          escalationStatus={row.escalation_status}
                          status={row.status}
                          onDeadlineCrossed={loadDashboard}
                        />
                      </td>
                      <td className="py-2 px-4 text-right font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {new Date(row.reported_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </PortalLayout>
  );
};
