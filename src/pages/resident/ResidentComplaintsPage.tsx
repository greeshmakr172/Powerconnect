import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { ComplaintDetailModal } from '../../components/ComplaintDetailModal.tsx';
import { EscalationStatusBadge } from '../../components/EscalationCountdown.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { ComplaintStatusBadge, PriorityText, WeatherRiskBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { ComplaintRecord } from '../../types/index.ts';

export const ResidentComplaintsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadComplaints = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await apiFetch<{ complaints: ComplaintRecord[] }>(
        `/api/complaints?${params.toString()}`
      );
      setComplaints(res.complaints);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load complaints.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadComplaints();
  }, [statusFilter]);

  return (
    <PortalLayout
      title="My Complaints"
      subtitle="Track status history, technician assignment, and restoration updates for your reports"
    >
      <div className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadComplaints()}
              placeholder="Search by ID (PC-...), title, or locality..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending Review</option>
              <option value="verified">Verified</option>
              <option value="assigned">Assigned</option>
              <option value="in_progress">In Progress</option>
              <option value="restoration_reported">Restoration Reported</option>
              <option value="resolved">Resolved</option>
              <option value="rejected">Closed / Rejected</option>
            </select>
            <button
              onClick={loadComplaints}
              className="px-3.5 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              Search
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3 animate-pulse">
              <div className="h-12 bg-slate-100 rounded" />
              <div className="h-12 bg-slate-100 rounded" />
              <div className="h-12 bg-slate-100 rounded" />
            </div>
          ) : complaints.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-slate-600">No complaints match your filter.</p>
              <Link
                to="/resident/report"
                className="inline-flex px-4 py-2 text-sm font-medium bg-sky-600 text-white rounded-lg hover:bg-sky-700"
              >
                Report Power Outage
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {complaints.map((cmp) => (
                <div
                  key={cmp.id}
                  onClick={() => setSelectedId(cmp.id)}
                  className="p-4 sm:p-5 hover:bg-slate-50 cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-800">
                        {cmp.complaint_code}
                      </span>
                      <span>·</span>
                      <span>{cmp.locality}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(cmp.reported_at).toLocaleString()}
                      </span>
                    </div>
                    <h3 className="font-display font-semibold text-base text-slate-900 truncate">
                      {cmp.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                      <PriorityText priority={cmp.priority} />
                      {cmp.technician_name && (
                        <span>
                          Assigned Technician: <strong>{cmp.technician_name}</strong>
                        </span>
                      )}
                      {cmp.restoration_notes && (
                        <span className="text-emerald-700 truncate max-w-md">
                          Restoration: {cmp.restoration_notes}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <EscalationStatusBadge
                      status={cmp.status}
                      escalationStatus={cmp.escalation_status}
                      escalationDeadline={cmp.escalation_deadline}
                      reportedAt={cmp.reported_at}
                    />
                    <WeatherRiskBadge riskLevel={cmp.weather_risk_level} />
                    <ComplaintStatusBadge status={cmp.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ComplaintDetailModal complaintId={selectedId} onClose={() => setSelectedId(null)} />
    </PortalLayout>
  );
};
