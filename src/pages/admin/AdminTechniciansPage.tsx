import React, { useEffect, useState } from 'react';
import { History, Plus, ShieldAlert, UserPlus, X } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { ComplaintStatusBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { SeniorAuthorityItem, TechnicianItem } from '../../types/index.ts';

interface TechHistoryRow {
  id: string;
  complaint_code: string;
  title: string;
  locality: string;
  status: string;
  complaint_status: string;
  assigned_at: string;
  completed_at: string | null;
  notes: string;
}

export const AdminTechniciansPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<'technicians' | 'senior_authorities'>('technicians');
  const [technicians, setTechnicians] = useState<TechnicianItem[]>([]);
  const [authorities, setAuthorities] = useState<SeniorAuthorityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [showCreateAuthority, setShowCreateAuthority] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    specialization: 'Distribution Grid & Transformers',
    serviceLocality: '',
  });
  const [authorityForm, setAuthorityForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    designation: 'Chief Grid Escalation Officer',
    jurisdiction: 'All Service Zones',
  });
  const [creating, setCreating] = useState(false);
  const [createdBanner, setCreatedBanner] = useState('');
  const [historyTech, setHistoryTech] = useState<TechnicianItem | null>(null);
  const [historyRows, setHistoryRows] = useState<TechHistoryRow[]>([]);

  const loadTechnicians = async () => {
    setLoading(true);
    try {
      const [techRes, authRes] = await Promise.all([
        apiFetch<{ technicians: TechnicianItem[] }>('/api/admin/technicians'),
        apiFetch<{ seniorAuthorities: SeniorAuthorityItem[] }>('/api/admin/senior-authorities'),
      ]);
      setTechnicians(techRes.technicians);
      setAuthorities(authRes.seniorAuthorities);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load personnel directory.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTechnicians();
  }, []);

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const res = await apiFetch<{ technician: { email: string; badge_code: string } }>('/api/admin/technicians', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setCreatedBanner(
        `Provisioned technician ${res.technician.email} (${res.technician.badge_code}). They can sign in via /technician/login.`
      );
      setShowCreate(false);
      setForm({
        fullName: '',
        email: '',
        phone: '',
        password: '',
        specialization: 'Distribution Grid & Transformers',
        serviceLocality: '',
      });
      await loadTechnicians();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to provision technician.');
    } finally {
      setCreating(false);
    }
  };

  const handleAvailabilityChange = async (techId: string, availability: string) => {
    try {
      await apiFetch(`/api/admin/technicians/${techId}`, {
        method: 'PATCH',
        body: JSON.stringify({ availability }),
      });
      await loadTechnicians();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update availability.');
    }
  };

  const handleProvisionAuthority = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const res = await apiFetch<{ seniorAuthority: { email: string; designation: string } }>(
        '/api/admin/senior-authorities',
        {
          method: 'POST',
          body: JSON.stringify(authorityForm),
        }
      );
      setCreatedBanner(
        `Provisioned Senior Authority ${res.seniorAuthority.email} (${res.seniorAuthority.designation}). They can sign in via /senior/login.`
      );
      setShowCreateAuthority(false);
      setAuthorityForm({
        fullName: '',
        email: '',
        phone: '',
        password: '',
        designation: 'Chief Grid Escalation Officer',
        jurisdiction: 'All Service Zones',
      });
      await loadTechnicians();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to provision Senior Authority.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleAuthorityActive = async (auth: SeniorAuthorityItem) => {
    try {
      await apiFetch(`/api/admin/senior-authorities/${auth.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: auth.is_active !== 1 }),
      });
      await loadTechnicians();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update Senior Authority status.');
    }
  };

  const openHistory = async (tech: TechnicianItem) => {
    setHistoryTech(tech);
    const res = await apiFetch<{ assignments: TechHistoryRow[] }>(
      `/api/admin/technicians/${tech.id}/history`
    );
    setHistoryRows(res.assignments);
  };

  return (
    <PortalLayout
      title="Technicians & Senior Authorities"
      subtitle="Provision Level 1 field technicians and Level 3 Senior Authority escalation officers"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            <button
              onClick={() => setActiveTab('technicians')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === 'technicians'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Field Technicians ({technicians.length})
            </button>
            <button
              onClick={() => setActiveTab('senior_authorities')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                activeTab === 'senior_authorities'
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Senior Authorities · Level 3 ({authorities.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {activeTab === 'technicians' ? (
              <button
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                <UserPlus className="w-4 h-4" />
                <span>Provision Technician</span>
              </button>
            ) : (
              <button
                onClick={() => setShowCreateAuthority(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-sky-700 text-white rounded-lg hover:bg-sky-800"
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Provision Senior Authority</span>
              </button>
            )}
          </div>
        </div>

        {createdBanner && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
            {createdBanner}
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {activeTab === 'technicians' ? (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3 animate-pulse">
                <div className="h-10 bg-slate-100 rounded" />
                <div className="h-10 bg-slate-100 rounded" />
              </div>
            ) : technicians.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-600">No field technicians provisioned yet.</p>
                <button
                  onClick={() => setShowCreate(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add First Technician</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="py-2.5 px-4">Badge</th>
                      <th className="py-2.5 px-4">Technician</th>
                      <th className="py-2.5 px-4">Zone & Specialization</th>
                      <th className="py-2.5 px-4">Availability</th>
                      <th className="py-2.5 px-4 text-right">Active Tasks</th>
                      <th className="py-2.5 px-4 text-right">Completed</th>
                      <th className="py-2.5 px-4 text-right">History</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {technicians.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                          {t.badge_code}
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">{t.full_name}</div>
                          <div className="text-xs text-slate-500">
                            {t.email} {t.phone ? `· ${t.phone}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="text-slate-800">{t.service_locality}</div>
                          <div className="text-xs text-slate-500">{t.specialization}</div>
                        </td>
                        <td className="py-2.5 px-4">
                          <select
                            value={t.availability}
                            onChange={(e) => handleAvailabilityChange(t.id, e.target.value)}
                            className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white"
                          >
                            <option value="available">Available</option>
                            <option value="busy">Busy</option>
                            <option value="off_duty">Off Duty</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-amber-700">
                          {t.active_tasks}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {t.completed_count}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            onClick={() => openHistory(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-100"
                          >
                            <History className="w-3.5 h-3.5" />
                            <span>Work Log</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {loading ? (
              <div className="p-6 space-y-3 animate-pulse">
                <div className="h-10 bg-slate-100 rounded" />
              </div>
            ) : authorities.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-600">
                  No Level 3 Senior Authority accounts provisioned yet.
                </p>
                <button
                  onClick={() => setShowCreateAuthority(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-sky-700 text-white rounded-lg"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>Provision Senior Authority</span>
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="py-2.5 px-4">Officer</th>
                      <th className="py-2.5 px-4">Designation</th>
                      <th className="py-2.5 px-4">Jurisdiction</th>
                      <th className="py-2.5 px-4">Account Status</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {authorities.map((auth) => (
                      <tr key={auth.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-slate-900">{auth.full_name}</div>
                          <div className="text-xs text-slate-500">
                            {auth.email} {auth.phone ? `· ${auth.phone}` : ''}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-slate-800">{auth.designation}</td>
                        <td className="py-2.5 px-4 text-slate-600">{auth.jurisdiction}</td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 text-xs font-medium rounded border ${
                              auth.is_active === 1
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {auth.is_active === 1 ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <button
                            onClick={() => handleToggleAuthorityActive(auth)}
                            className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-100"
                          >
                            {auth.is_active === 1 ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Provision Technician Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleProvision}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900">
                Provision Field Technician
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Service Zone / Locality
              </label>
              <input
                type="text"
                required
                placeholder="e.g. East Substation / Indiranagar"
                value={form.serviceLocality}
                onChange={(e) => setForm({ ...form, serviceLocality: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Specialization</label>
              <input
                type="text"
                required
                value={form.specialization}
                onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initial Password (8+ chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
              >
                {creating ? 'Provisioning...' : 'Create Technician'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Provision Senior Authority Modal */}
      {showCreateAuthority && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleProvisionAuthority}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900">
                Provision Senior Authority (Level 3)
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateAuthority(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={authorityForm.fullName}
                onChange={(e) => setAuthorityForm({ ...authorityForm, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={authorityForm.email}
                  onChange={(e) => setAuthorityForm({ ...authorityForm, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  type="tel"
                  value={authorityForm.phone}
                  onChange={(e) => setAuthorityForm({ ...authorityForm, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Designation</label>
              <input
                type="text"
                required
                value={authorityForm.designation}
                onChange={(e) => setAuthorityForm({ ...authorityForm, designation: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Jurisdiction</label>
              <input
                type="text"
                required
                value={authorityForm.jurisdiction}
                onChange={(e) => setAuthorityForm({ ...authorityForm, jurisdiction: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initial Password (8+ chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={authorityForm.password}
                onChange={(e) => setAuthorityForm({ ...authorityForm, password: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateAuthority(false)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-4 py-2 text-sm font-medium bg-sky-700 text-white rounded-lg hover:bg-sky-800 disabled:opacity-50"
              >
                {creating ? 'Provisioning...' : 'Create Senior Authority'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Technician Work History Modal */}
      {historyTech && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900">
                  Work History · {historyTech.full_name} ({historyTech.badge_code})
                </h2>
              </div>
              <button
                onClick={() => setHistoryTech(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto divide-y divide-slate-200">
              {historyRows.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-6">
                  No assignment records yet for this technician.
                </p>
              ) : (
                historyRows.map((row) => (
                  <div key={row.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-mono text-slate-500">
                        {row.complaint_code} · {row.locality}
                      </div>
                      <div className="text-sm font-medium text-slate-900">{row.title}</div>
                      {row.notes && <div className="text-xs text-slate-600 mt-0.5">{row.notes}</div>}
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <ComplaintStatusBadge status={row.complaint_status} />
                      <div className="text-[11px] font-mono text-slate-400">
                        {new Date(row.assigned_at).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </PortalLayout>
  );
};
