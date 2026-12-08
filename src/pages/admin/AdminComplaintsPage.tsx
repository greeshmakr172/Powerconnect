import React, { useEffect, useState } from 'react';
import { CheckCircle2, RotateCcw, Search, ShieldCheck, Truck, XCircle } from 'lucide-react';
import { ComplaintDetailModal } from '../../components/ComplaintDetailModal.tsx';
import { EscalationCountdown } from '../../components/EscalationCountdown.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { ComplaintStatusBadge, PriorityText, WeatherRiskBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { ComplaintRecord, TechnicianItem } from '../../types/index.ts';

export const AdminComplaintsPage: React.FC<{ mode?: 'all' | 'outages' | 'assignments' }> = ({
  mode = 'all',
}) => {
  const { apiFetch } = useAuth();
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianItem[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(
    mode === 'assignments' ? 'verified' : 'all'
  );
  const [escalationFilter, setEscalationFilter] = useState('all');
  const [localityFilter, setLocalityFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [assignTarget, setAssignTarget] = useState<ComplaintRecord | null>(null);
  const [selectedTechId, setSelectedTechId] = useState('');
  const [actionNotes, setActionNotes] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (escalationFilter !== 'all') params.set('escalationStatus', escalationFilter);
      if (search.trim()) params.set('search', search.trim());
      if (localityFilter.trim()) params.set('locality', localityFilter.trim());

      const [cmpRes, techRes] = await Promise.all([
        apiFetch<{ complaints: ComplaintRecord[] }>(`/api/complaints?${params.toString()}`),
        apiFetch<{ technicians: TechnicianItem[] }>('/api/admin/technicians'),
      ]);

      let list = cmpRes.complaints;
      if (mode === 'outages') {
        list = list.filter((c) => c.status !== 'resolved' && c.status !== 'rejected');
      }
      setComplaints(list);
      setTechnicians(techRes.technicians);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load complaints.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, escalationFilter, mode]);

  const handleVerify = async (complaintId: string, decision: 'verify' | 'reject') => {
    setActionBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/complaints/${complaintId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ decision, notes: actionNotes }),
      });
      setActionNotes('');
      setSelectedId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || !selectedTechId) return;
    setActionBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/complaints/${assignTarget.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ technicianId: selectedTechId, notes: actionNotes }),
      });
      setAssignTarget(null);
      setSelectedTechId('');
      setActionNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmResolution = async (complaintId: string) => {
    setActionBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/complaints/${complaintId}/confirm-resolution`, {
        method: 'POST',
        body: JSON.stringify({ notes: actionNotes || 'Restoration verified by admin.' }),
      });
      setActionNotes('');
      setSelectedId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Confirmation failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestEvidence = async (complaintId: string) => {
    setModalError('');
    if (actionNotes.trim().length < 5) {
      setModalError('Enter at least 5 characters explaining what additional evidence is needed.');
      return;
    }
    setActionBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/complaints/${complaintId}/request-evidence`, {
        method: 'POST',
        body: JSON.stringify({ notes: actionNotes.trim() }),
      });
      setActionNotes('');
      setModalError('');
      setSelectedId(null);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to request additional evidence.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReopen = async (complaintId: string) => {
    setModalError('');
    if (actionNotes.trim().length < 5) {
      setModalError('Enter a reason of at least 5 characters explaining why this complaint is being reopened.');
      return;
    }
    setActionBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/complaints/${complaintId}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ reason: actionNotes.trim() }),
      });
      setActionNotes('');
      setModalError('');
      setSelectedId(null);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to reopen complaint.');
    } finally {
      setActionBusy(false);
    }
  };

  const pageTitle =
    mode === 'outages'
      ? 'Outage Management'
      : mode === 'assignments'
        ? 'Technician Assignments'
        : 'All Complaints';

  const selectedComplaint = complaints.find((c) => c.id === selectedId) || null;

  return (
    <PortalLayout
      title={pageTitle}
      subtitle="Verify reports, dispatch field technicians, and confirm power restoration"
    >
      <div className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadData()}
                placeholder="Search code, title, address..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <input
              type="text"
              value={localityFilter}
              onChange={(e) => setLocalityFilter(e.target.value)}
              placeholder="Locality..."
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg w-40"
            />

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
              <option value="rejected">Rejected</option>
            </select>

            <select
              value={escalationFilter}
              onChange={(e) => setEscalationFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All SLA States</option>
              <option value="within_sla">Within SLA (&gt;24h)</option>
              <option value="approaching_deadline">Approaching (&lt;24h)</option>
              <option value="escalated">Escalated (48h+)</option>
              <option value="resolved">SLA Resolved</option>
            </select>

            <button
              onClick={loadData}
              className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              Filter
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
              <div className="h-10 bg-slate-100 rounded" />
              <div className="h-10 bg-slate-100 rounded" />
              <div className="h-10 bg-slate-100 rounded" />
            </div>
          ) : complaints.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No complaints match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Code</th>
                    <th className="py-2.5 px-4">Outage & Locality</th>
                    <th className="py-2.5 px-4">Resident</th>
                    <th className="py-2.5 px-4">Weather</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">48h SLA Timer</th>
                    <th className="py-2.5 px-4">Assigned Tech</th>
                    <th className="py-2.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {complaints.map((cmp) => (
                    <tr key={cmp.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                        <button
                          onClick={() => setSelectedId(cmp.id)}
                          className="text-sky-700 hover:underline"
                        >
                          {cmp.complaint_code}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 max-w-xs">
                        <div
                          onClick={() => setSelectedId(cmp.id)}
                          className="font-medium text-slate-900 truncate cursor-pointer hover:text-sky-700"
                        >
                          {cmp.title}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-2">
                          <span>{cmp.locality}</span>
                          <span>·</span>
                          <PriorityText priority={cmp.priority} />
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {cmp.resident_name || '—'}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <WeatherRiskBadge riskLevel={cmp.weather_risk_level} />
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <ComplaintStatusBadge status={cmp.status} />
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <EscalationCountdown
                          mode="compact"
                          reportedAt={cmp.reported_at}
                          escalationDeadline={cmp.escalation_deadline}
                          escalationStatus={cmp.escalation_status}
                          status={cmp.status}
                          onDeadlineCrossed={loadData}
                        />
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {cmp.technician_name ? (
                          <span>
                            {cmp.technician_name}{' '}
                            <span className="font-mono text-slate-400">({cmp.technician_badge})</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">Unassigned</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {cmp.status === 'pending' && (
                            <button
                              onClick={() => handleVerify(cmp.id, 'verify')}
                              className="px-2.5 py-1 text-xs font-medium bg-sky-600 text-white rounded hover:bg-sky-700"
                            >
                              Verify
                            </button>
                          )}
                          {['pending', 'verified', 'assigned', 'in_progress'].includes(cmp.status) && (
                            <button
                              onClick={() => {
                                setAssignTarget(cmp);
                                setSelectedTechId(cmp.assigned_technician_id || '');
                              }}
                              className="px-2.5 py-1 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800"
                            >
                              {cmp.assigned_technician_id ? 'Reassign' : 'Assign'}
                            </button>
                          )}
                          {['restoration_reported', 'in_progress'].includes(cmp.status) && (
                            <button
                              onClick={() => handleConfirmResolution(cmp.id)}
                              className="px-2.5 py-1 text-xs font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700"
                            >
                              Confirm Resolved
                            </button>
                          )}
                          {cmp.status === 'resolved' && (
                            <button
                              onClick={() => {
                                setSelectedId(cmp.id);
                                setModalError('Enter a reopen reason (5+ chars) below and click Reopen Complaint.');
                              }}
                              className="px-2.5 py-1 text-xs font-medium bg-amber-50 border border-amber-300 text-amber-900 rounded hover:bg-amber-100"
                            >
                              Reopen
                            </button>
                          )}
                          <button
                            onClick={() => setSelectedId(cmp.id)}
                            className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                          >
                            Inspect
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Technician Assignment Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleAssignSubmit}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h2 className="font-display font-bold text-lg text-slate-900">
              {assignTarget.assigned_technician_id ? 'Reassign' : 'Assign'} Technician ·{' '}
              <span className="font-mono">{assignTarget.complaint_code}</span>
            </h2>
            <p className="text-xs text-slate-600">
              {assignTarget.title} ({assignTarget.locality})
            </p>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Select Field Technician
              </label>
              <select
                required
                value={selectedTechId}
                onChange={(e) => setSelectedTechId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Choose technician...</option>
                {technicians
                  .filter((t) => t.is_active === 1)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.badge_code}) · {t.service_locality} · [{t.availability}] ·{' '}
                      {t.active_tasks} active
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Dispatch Instructions (Optional)
              </label>
              <textarea
                rows={3}
                value={actionNotes}
                onChange={(e) => setActionNotes(e.target.value)}
                placeholder="Feeder line details, access gate notes..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {actionBusy ? 'Dispatching...' : 'Confirm Assignment'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ComplaintDetailModal
        complaintId={selectedId}
        onClose={() => {
          setSelectedId(null);
          setModalError('');
        }}
        onUpdated={loadData}
        actions={
          selectedComplaint && (
            <div className="w-full space-y-2">
              {modalError && (
                <div className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-1.5 rounded">
                  {modalError}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <input
                  type="text"
                  value={actionNotes}
                  onChange={(e) => {
                    setActionNotes(e.target.value);
                    if (modalError) setModalError('');
                  }}
                  placeholder="Admin note or feedback if requesting more evidence..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              {selectedComplaint.status === 'pending' && (
                <>
                  <button
                    disabled={actionBusy}
                    onClick={() => handleVerify(selectedComplaint.id, 'verify')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-sky-600 text-white rounded-lg hover:bg-sky-700"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Verify</span>
                  </button>
                  <button
                    disabled={actionBusy}
                    onClick={() => handleVerify(selectedComplaint.id, 'reject')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </>
              )}
              {['pending', 'verified', 'assigned', 'in_progress'].includes(
                selectedComplaint.status
              ) && (
                <button
                  onClick={() => {
                    setAssignTarget(selectedComplaint);
                    setSelectedId(null);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>{selectedComplaint.assigned_technician_id ? 'Reassign Tech' : 'Assign Tech'}</span>
                </button>
              )}
              {selectedComplaint.status === 'restoration_reported' && (
                <button
                  disabled={actionBusy}
                  onClick={() => handleRequestEvidence(selectedComplaint.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-600 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Request Additional Evidence</span>
                </button>
              )}
              {['restoration_reported', 'in_progress'].includes(selectedComplaint.status) && (
                <button
                  disabled={actionBusy}
                  onClick={() => handleConfirmResolution(selectedComplaint.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Confirm Resolved</span>
                </button>
              )}
              {selectedComplaint.status === 'resolved' && (
                <button
                  disabled={actionBusy}
                  onClick={() => handleReopen(selectedComplaint.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-600 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reopen Complaint</span>
                </button>
              )}
              </div>
            </div>
          )
        }
      />
    </PortalLayout>
  );
};
