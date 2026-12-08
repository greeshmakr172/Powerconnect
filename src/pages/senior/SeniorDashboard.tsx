import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { ComplaintDetailModal } from '../../components/ComplaintDetailModal.tsx';
import { EscalationCountdown } from '../../components/EscalationCountdown.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { ComplaintStatusBadge, PriorityText } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { ComplaintRecord, EscalationManagementData } from '../../types/index.ts';

interface SeniorDashboardResponse {
  stats: EscalationManagementData['stats'];
  activeEscalated: ComplaintRecord[];
  recentResolvedEscalated: Array<{
    id: string;
    complaint_code: string;
    title: string;
    locality: string;
    status: string;
    priority: string;
    reported_at: string;
    escalated_at: string;
    resolution_timestamp: string;
    technician_name: string | null;
  }>;
}

export const SeniorDashboard: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const [data, setData] = useState<SeniorDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<SeniorDashboardResponse>('/api/senior/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Senior Authority dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const stats = data?.stats;

  return (
    <PortalLayout
      title={`Senior Authority · ${user?.fullName || 'Oversight'}`}
      subtitle={
        user?.seniorAuthorityProfile
          ? `${user.seniorAuthorityProfile.designation} · ${user.seniorAuthorityProfile.jurisdiction}`
          : 'Level 3 48-Hour SLA Escalation Oversight & Command'
      }
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/senior/escalations"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0B1D3A] text-white rounded-lg hover:bg-slate-800"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              <span>Manage Escalated Queue</span>
            </Link>
            <Link
              to="/senior/history"
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
            >
              Escalation History
            </Link>
            <Link
              to="/senior/analytics"
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
            >
              SLA Management Charts
            </Link>
          </div>

          <button
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* 6 SLA KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Total Complaints</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-slate-900">
              {loading && !stats ? '—' : stats?.totalComplaints ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Within SLA</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-emerald-700">
              {loading && !stats ? '—' : stats?.withinSla ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Approaching (&lt;24h)</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-amber-700">
              {loading && !stats ? '—' : stats?.approachingDeadline ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Total Escalated</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-red-700">
              {loading && !stats ? '—' : stats?.totalEscalated ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Pending Escalated</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-red-800">
              {loading && !stats ? '—' : stats?.pendingEscalated ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Resolved After Esc.</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-sky-700">
              {loading && !stats ? '—' : stats?.resolvedAfterEscalation ?? 0}
            </div>
          </div>
        </div>

        {/* Active Escalated Complaints */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="font-display font-bold text-base text-slate-900">
                Unresolved Escalated Complaints (48h+ Overdue)
              </h2>
              <p className="text-xs text-slate-500">
                Complaints requiring Senior Authority intervention, priority dispatch, or closure oversight
              </p>
            </div>
            <Link to="/senior/escalations" className="text-xs font-semibold text-sky-700 hover:underline">
              Open Full Queue →
            </Link>
          </div>

          {!data || data.activeEscalated.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No unresolved complaints have crossed the 48-hour SLA deadline.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {data.activeEscalated.map((cmp) => (
                <div
                  key={cmp.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <button
                        onClick={() => setSelectedId(cmp.id)}
                        className="font-mono font-bold text-sky-700 hover:underline"
                      >
                        {cmp.complaint_code}
                      </button>
                      <span>·</span>
                      <span>{cmp.locality}</span>
                      <span>·</span>
                      <PriorityText priority={cmp.priority} />
                    </div>
                    <div className="font-display font-semibold text-base text-slate-900">
                      {cmp.title}
                    </div>
                    <div className="text-xs text-slate-600">
                      Reported: {new Date(cmp.reported_at).toLocaleString()} · Technician:{' '}
                      <strong>{cmp.technician_name || 'Unassigned'}</strong>
                    </div>
                    {cmp.authority_remarks && (
                      <div className="text-xs text-sky-900 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded mt-1">
                        Authority Remarks: {cmp.authority_remarks}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <EscalationCountdown
                      reportedAt={cmp.reported_at}
                      escalationDeadline={cmp.escalation_deadline}
                      escalationStatus={cmp.escalation_status}
                      status={cmp.status}
                      mode="compact"
                    />
                    <ComplaintStatusBadge status={cmp.status} />
                    <button
                      onClick={() => setSelectedId(cmp.id)}
                      className="px-3 py-1.5 text-xs font-semibold bg-[#0B1D3A] text-white rounded-lg hover:bg-slate-800"
                    >
                      Inspect
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recently Resolved After Escalation */}
        {data && data.recentResolvedEscalated.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display font-bold text-base text-slate-900">
                Recently Resolved Escalated Complaints
              </h2>
              <Link to="/senior/history" className="text-xs font-medium text-sky-700 hover:underline">
                View Full History →
              </Link>
            </div>
            <div className="divide-y divide-slate-200 text-xs">
              {data.recentResolvedEscalated.map((row) => (
                <div
                  key={row.id}
                  className="px-6 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-900">{row.complaint_code}</span>{' '}
                    <span className="text-slate-700 font-medium">· {row.title}</span>{' '}
                    <span className="text-slate-500">({row.locality})</span>
                  </div>
                  <div className="font-mono text-emerald-700 tabular-nums">
                    Resolved: {new Date(row.resolution_timestamp).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ComplaintDetailModal
        complaintId={selectedId}
        onClose={() => setSelectedId(null)}
        onUpdated={loadDashboard}
      />
    </PortalLayout>
  );
};
