import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Navigation, Wrench } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { EscalationCountdown } from '../../components/EscalationCountdown.tsx';
import { ComplaintStatusBadge, PriorityText } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

interface TechDashboardData {
  stats: {
    totalAssigned: number;
    pendingTasks: number;
    inProgressTasks: number;
    completedTasks: number;
  };
  profile: {
    badge_code: string;
    specialization: string;
    service_locality: string;
    availability: 'available' | 'busy' | 'off_duty';
    completed_count: number;
  } | null;
  recentTasks: Array<{
    id: string;
    complaint_code: string;
    title: string;
    locality: string;
    address: string;
    latitude: number;
    longitude: number;
    status: string;
    priority: string;
    assignment_status: string | null;
    reported_at: string;
    escalation_deadline?: string | null;
    escalation_status?: string | null;
    authority_remarks?: string | null;
  }>;
}

export const TechnicianDashboard: React.FC = () => {
  const { user, apiFetch } = useAuth();
  const [data, setData] = useState<TechDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<TechDashboardData>('/api/technician/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load technician dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const updateAvailability = async (availability: string) => {
    try {
      await apiFetch('/api/technician/availability', {
        method: 'PATCH',
        body: JSON.stringify({ availability }),
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update availability.');
    }
  };

  return (
    <PortalLayout
      title={`Field Crew · ${user?.fullName || 'Technician'}`}
      subtitle={
        data?.profile
          ? `Badge ${data.profile.badge_code} · Zone: ${data.profile.service_locality}`
          : 'Field assignment queue and restoration reporting'
      }
    >
      <div className="space-y-6">
        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Availability Control & Quick Nav */}
        <div className="bg-zinc-900 text-white rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-zinc-400">Field Duty Status</div>
            <div className="font-display font-bold text-lg mt-0.5">
              {data?.profile?.specialization || 'Grid Field Operations'}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['available', 'busy', 'off_duty'] as const).map((status) => (
              <button
                key={status}
                onClick={() => updateAvailability(status)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  data?.profile?.availability === status
                    ? 'bg-amber-500 text-zinc-950'
                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                }`}
              >
                {status === 'available'
                  ? 'Available'
                  : status === 'busy'
                    ? 'Busy / On Job'
                    : 'Off Duty'}
              </button>
            ))}
          </div>
        </div>

        {/* 4 Field Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Total Assigned Tasks</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-slate-900">
              {loading ? '—' : data?.stats.totalAssigned ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Pending Acceptance / Start</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-indigo-700">
              {loading ? '—' : data?.stats.pendingTasks ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">In Progress</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-orange-700">
              {loading ? '—' : data?.stats.inProgressTasks ?? 0}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs text-slate-500">Completed Tasks</div>
            <div className="text-2xl font-display font-bold font-mono tabular-nums mt-1.5 text-emerald-700">
              {loading ? '—' : data?.stats.completedTasks ?? 0}
            </div>
          </div>
        </div>

        {/* Recent Assignments */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900">
              Recent Assignments
            </h2>
            <Link
              to="/technician/tasks"
              className="text-xs font-semibold text-amber-700 hover:underline"
            >
              Open Full Task Queue →
            </Link>
          </div>

          {!data || data.recentTasks.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Wrench className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-600">No assignments dispatched to you yet.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {data.recentTasks.map((task) => (
                <div
                  key={task.id}
                  className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900">
                        {task.complaint_code}
                      </span>
                      <span>·</span>
                      <span>{task.locality}</span>
                      <span>·</span>
                      <PriorityText priority={task.priority} />
                    </div>
                    <div className="font-display font-semibold text-base text-slate-900">
                      {task.title}
                    </div>
                    <div className="text-xs text-slate-600">{task.address}</div>
                    {task.authority_remarks && (
                      <div className="text-xs text-sky-900 bg-sky-50 border border-sky-200 px-2.5 py-1 rounded mt-1">
                        Senior Authority Instruction: {task.authority_remarks}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <EscalationCountdown
                      mode="compact"
                      complaintCode={task.complaint_code}
                      location={task.locality}
                      reportedAt={task.reported_at}
                      escalationDeadline={task.escalation_deadline}
                      escalationStatus={task.escalation_status}
                      status={task.status}
                      onDeadlineCrossed={loadDashboard}
                    />
                    <ComplaintStatusBadge status={task.status} />
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${task.latitude},${task.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Directions</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </PortalLayout>
  );
};
