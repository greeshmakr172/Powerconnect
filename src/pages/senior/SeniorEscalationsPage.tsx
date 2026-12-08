import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  CheckCircle2,
  MessageSquarePlus,
  Search,
  Truck,
} from 'lucide-react';
import { ComplaintDetailModal } from '../../components/ComplaintDetailModal.tsx';
import { EscalationCountdown } from '../../components/EscalationCountdown.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { ComplaintStatusBadge, PriorityText } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { ComplaintRecord, TechnicianItem } from '../../types/index.ts';

export const SeniorEscalationsPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<'unresolved' | 'resolved' | 'all'>('unresolved');
  const [search, setSearch] = useState('');
  const [locality, setLocality] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [assignTarget, setAssignTarget] = useState<ComplaintRecord | null>(null);
  const [selectedTechId, setSelectedTechId] = useState('');
  const [assignNotes, setAssignNotes] = useState('');

  const [remarkTarget, setRemarkTarget] = useState<ComplaintRecord | null>(null);
  const [remarkText, setRemarkText] = useState('');

  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      if (locality.trim()) params.set('locality', locality.trim());

      const [escRes, techRes] = await Promise.all([
        apiFetch<{ complaints: ComplaintRecord[] }>(`/api/senior/escalations?${params.toString()}`),
        apiFetch<{ technicians: TechnicianItem[] }>('/api/senior/technicians'),
      ]);

      setComplaints(escRes.complaints);
      setTechnicians(techRes.technicians);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load escalated complaints.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTarget || !selectedTechId) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/senior/complaints/${assignTarget.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ technicianId: selectedTechId, notes: assignNotes }),
      });
      setAssignTarget(null);
      setSelectedTechId('');
      setAssignNotes('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign technician.');
    } finally {
      setBusy(false);
    }
  };

  const handleEscalatePriority = async (complaintId: string, priority: 'high' | 'critical') => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/senior/complaints/${complaintId}/priority`, {
        method: 'POST',
        body: JSON.stringify({
          priority,
          reason: 'Elevated by Senior Authority due to 48-hour SLA breach.',
        }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update priority.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemarksSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remarkTarget) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/senior/complaints/${remarkTarget.id}/remarks`, {
        method: 'POST',
        body: JSON.stringify({ remarks: remarkText }),
      });
      setRemarkTarget(null);
      setRemarkText('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save remarks.');
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async (complaintId: string) => {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/senior/complaints/${complaintId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          notes: 'Escalated outage verified and closed by Senior Authority.',
        }),
      });
      setSelectedId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve escalated complaint.');
    } finally {
      setBusy(false);
    }
  };

  const selectedComplaint = complaints.find((c) => c.id === selectedId) || null;

  return (
    <PortalLayout
      title="Escalated Complaints (48h+)"
      subtitle="Oversee overdue outages, assign or reassign field crews, elevate priority, and issue authority instructions"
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
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              placeholder="Locality..."
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg w-40"
            />

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'unresolved' | 'resolved' | 'all')
              }
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="unresolved">Unresolved Escalated</option>
              <option value="resolved">Resolved Escalated</option>
              <option value="all">All Escalated</option>
            </select>

            <button
              onClick={loadData}
              className="px-4 py-2 text-sm font-medium bg-[#0B1D3A] text-white rounded-lg hover:bg-slate-800"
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
              <div className="h-12 bg-slate-100 rounded" />
              <div className="h-12 bg-slate-100 rounded" />
            </div>
          ) : complaints.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No escalated complaints match this view.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Complaint</th>
                    <th className="py-2.5 px-4">Location & Reported</th>
                    <th className="py-2.5 px-4">48h SLA Timer</th>
                    <th className="py-2.5 px-4">Technician</th>
                    <th className="py-2.5 px-4">Status & Priority</th>
                    <th className="py-2.5 px-4 text-right">Authority Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {complaints.map((cmp) => (
                    <tr key={cmp.id} className="hover:bg-slate-50 align-top">
                      <td className="py-3 px-4 max-w-xs">
                        <button
                          onClick={() => setSelectedId(cmp.id)}
                          className="font-mono font-bold text-sky-700 hover:underline"
                        >
                          {cmp.complaint_code}
                        </button>
                        <div className="font-semibold text-sm text-slate-900 truncate mt-0.5">
                          {cmp.title}
                        </div>
                        {cmp.escalation_reason && (
                          <div className="text-[11px] text-red-700 mt-1 line-clamp-2">
                            {cmp.escalation_reason}
                          </div>
                        )}
                        {cmp.authority_remarks && (
                          <div className="text-[11px] text-sky-900 bg-sky-50 border border-sky-200 px-2 py-1 rounded mt-1">
                            Instruction: {cmp.authority_remarks}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-800">{cmp.locality}</div>
                        <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                          {new Date(cmp.reported_at).toLocaleString()}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <EscalationCountdown
                          reportedAt={cmp.reported_at}
                          escalationDeadline={cmp.escalation_deadline}
                          escalationStatus={cmp.escalation_status}
                          status={cmp.status}
                          mode="compact"
                        />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                        {cmp.technician_name ? (
                          <span>
                            {cmp.technician_name}{' '}
                            <span className="font-mono text-slate-400">({cmp.technician_badge})</span>
                          </span>
                        ) : (
                          <span className="text-red-600 font-medium">Unassigned</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap space-y-1">
                        <ComplaintStatusBadge status={cmp.status} />
                        <div>
                          <PriorityText priority={cmp.priority} />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                          {cmp.status !== 'resolved' && cmp.status !== 'rejected' && (
                            <>
                              <button
                                onClick={() => {
                                  setAssignTarget(cmp);
                                  setSelectedTechId(cmp.assigned_technician_id || '');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#0B1D3A] text-white rounded hover:bg-slate-800"
                              >
                                <Truck className="w-3 h-3" />
                                <span>{cmp.assigned_technician_id ? 'Reassign' : 'Assign'}</span>
                              </button>
                              {cmp.priority !== 'critical' && (
                                <button
                                  disabled={busy}
                                  onClick={() => handleEscalatePriority(cmp.id, 'critical')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50"
                                >
                                  <ArrowUpCircle className="w-3 h-3" />
                                  <span>Critical</span>
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setRemarkTarget(cmp);
                                  setRemarkText(cmp.authority_remarks || '');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-amber-500 text-zinc-950 rounded hover:bg-amber-600"
                              >
                                <MessageSquarePlus className="w-3 h-3" />
                                <span>Remarks</span>
                              </button>
                              <button
                                disabled={busy}
                                onClick={() => handleResolve(cmp.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Resolve</span>
                              </button>
                            </>
                          )}
                          <button
                            onClick={() => setSelectedId(cmp.id)}
                            className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded hover:bg-slate-50"
                          >
                            History & Evidence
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

      {/* Assign / Reassign Modal */}
      {assignTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleAssignSubmit}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h2 className="font-display font-bold text-lg text-slate-900">
              Authority Crew Dispatch · <span className="font-mono">{assignTarget.complaint_code}</span>
            </h2>
            <p className="text-xs text-slate-600">
              {assignTarget.title} ({assignTarget.locality}). Note: Reassignment preserves the original 48-hour SLA clock.
            </p>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Select Active Technician
              </label>
              <select
                required
                value={selectedTechId}
                onChange={(e) => setSelectedTechId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Choose technician...</option>
                {technicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} ({t.badge_code}) · {t.service_locality} · [{t.availability}] ·{' '}
                    {t.active_tasks} active
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Priority Instructions (Optional)
              </label>
              <textarea
                rows={3}
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                placeholder="Urgent escalation instructions for field technician..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAssignTarget(null)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium bg-[#0B1D3A] text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? 'Dispatching...' : 'Dispatch Technician'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Authority Instructions & Remarks Modal */}
      {remarkTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleRemarksSubmit}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <h2 className="font-display font-bold text-lg text-slate-900">
              Authority Instructions · <span className="font-mono">{remarkTarget.complaint_code}</span>
            </h2>
            <p className="text-xs text-slate-600">
              Remarks are logged immutably in Escalation History and sent to the assigned technician and system administrators.
            </p>
            <textarea
              required
              minLength={4}
              rows={4}
              value={remarkText}
              onChange={(e) => setRemarkText(e.target.value)}
              placeholder="Enter directive or resolution instruction..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemarkTarget(null)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-600 disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Send Instructions'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ComplaintDetailModal
        complaintId={selectedId}
        onClose={() => setSelectedId(null)}
        onUpdated={loadData}
        actions={
          selectedComplaint &&
          selectedComplaint.status !== 'resolved' &&
          selectedComplaint.status !== 'rejected' && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  setAssignTarget(selectedComplaint);
                  setSelectedTechId(selectedComplaint.assigned_technician_id || '');
                  setSelectedId(null);
                }}
                className="px-3 py-1.5 text-xs font-medium bg-[#0B1D3A] text-white rounded-lg"
              >
                {selectedComplaint.assigned_technician_id ? 'Reassign Crew' : 'Assign Crew'}
              </button>
              <button
                onClick={() => {
                  setRemarkTarget(selectedComplaint);
                  setRemarkText(selectedComplaint.authority_remarks || '');
                  setSelectedId(null);
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg"
              >
                Add Remarks
              </button>
              <button
                disabled={busy}
                onClick={() => handleResolve(selectedComplaint.id)}
                className="px-3 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded-lg"
              >
                Mark Resolved
              </button>
            </div>
          )
        }
      />
    </PortalLayout>
  );
};
