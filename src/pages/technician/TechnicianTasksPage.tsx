import React, { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Clock, ExternalLink, Navigation, Play, Wrench } from 'lucide-react';
import { ComplaintDetailModal } from '../../components/ComplaintDetailModal.tsx';
import { EscalationCountdown } from '../../components/EscalationCountdown.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { ComplaintStatusBadge, PriorityText, WeatherRiskBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

interface TechTask {
  id: string;
  complaint_code: string;
  title: string;
  description: string;
  locality: string;
  address: string;
  latitude: number;
  longitude: number;
  status: string;
  priority: string;
  restoration_notes: string | null;
  reported_at: string;
  weather_summary: string | null;
  risk_level: string | null;
  assignment_status: string | null;
  assignment_notes: string | null;
  assigned_at: string | null;
  escalation_deadline?: string | null;
  escalation_status?: string | null;
  escalated_at?: string | null;
  escalation_reason?: string | null;
  authority_remarks?: string | null;
}

export const TechnicianTasksPage: React.FC<{ scope?: 'active' | 'history' }> = ({
  scope = 'active',
}) => {
  const { apiFetch } = useAuth();
  const [tasks, setTasks] = useState<TechTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadTasks = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ tasks: TechTask[] }>(`/api/technician/tasks?scope=${scope}`);
      setTasks(res.tasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assigned tasks.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, [scope]);

  const handleAcknowledge = async (taskId: string) => {
    setBusyId(taskId);
    setError('');
    try {
      await apiFetch(`/api/technician/tasks/${taskId}/acknowledge`, {
        method: 'POST',
        body: JSON.stringify({ notes: noteById[taskId] || '' }),
      });
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Acknowledge failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusUpdate = async (
    taskId: string,
    targetStatus: 'in_progress' | 'restoration_reported'
  ) => {
    setBusyId(taskId);
    setError('');
    try {
      await apiFetch(`/api/technician/tasks/${taskId}/status`, {
        method: 'POST',
        body: JSON.stringify({
          status: targetStatus,
          notes: noteById[taskId] || '',
        }),
      });
      setNoteById((prev) => ({ ...prev, [taskId]: '' }));
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelayRemark = async (taskId: string) => {
    const remark = (noteById[taskId] || '').trim();
    if (remark.length < 5) {
      setError('Please enter a delay remark of at least 5 characters before submitting.');
      return;
    }
    setBusyId(taskId);
    setError('');
    try {
      await apiFetch(`/api/technician/tasks/${taskId}/delay-remark`, {
        method: 'POST',
        body: JSON.stringify({ notes: remark }),
      });
      setNoteById((prev) => ({ ...prev, [taskId]: '' }));
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit delay remark.');
    } finally {
      setBusyId(null);
    }
  };

  const selectedTask = tasks.find((t) => t.id === selectedId) || null;

  return (
    <PortalLayout
      title={scope === 'history' ? 'Work History' : 'My Assigned Tasks'}
      subtitle={
        scope === 'history'
          ? 'Completed and restoration-reported outage tasks'
          : 'Inspect locations, start repairs, and report field restoration'
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-32 bg-white border border-slate-200 rounded-xl" />
            <div className="h-32 bg-white border border-slate-200 rounded-xl" />
          </div>
        ) : tasks.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <Wrench className="w-7 h-7 text-slate-400 mx-auto" />
            <div className="text-sm font-medium text-slate-800">
              {scope === 'history'
                ? 'No completed repair history yet.'
                : 'You have no active assigned tasks.'}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {tasks.map((task) => (
              <div
                key={task.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-bold text-slate-900">
                        {task.complaint_code}
                      </span>
                      <span>·</span>
                      <span>{task.locality}</span>
                      <span>·</span>
                      <PriorityText priority={task.priority} />
                    </div>
                    <h3 className="font-display font-bold text-lg text-slate-900">{task.title}</h3>
                    <p className="text-sm text-slate-600">{task.description}</p>
                    <div className="text-xs text-slate-600 pt-1">
                      <strong>Address:</strong> {task.address} (
                      <span className="font-mono">
                        {task.latitude.toFixed(5)}, {task.longitude.toFixed(5)}
                      </span>
                      )
                    </div>
                    {task.assignment_notes && (
                      <div className="text-xs text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-md mt-2">
                        Dispatch Note: {task.assignment_notes}
                      </div>
                    )}
                    {task.authority_remarks && (
                      <div className="text-xs text-sky-900 bg-sky-50 border border-sky-200 px-3 py-1.5 rounded-md mt-2">
                        <strong>Senior Authority Instruction:</strong> {task.authority_remarks}
                      </div>
                    )}
                    {task.escalation_reason && task.escalation_status === 'escalated' && (
                      <div className="text-xs text-red-800 bg-red-50 border border-red-200 px-3 py-1.5 rounded-md mt-2">
                        <strong>Escalation Notice:</strong> {task.escalation_reason}
                      </div>
                    )}
                    {task.restoration_notes && (
                      <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-md mt-2">
                        Restoration Report: {task.restoration_notes}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <ComplaintStatusBadge status={task.status} />
                    <WeatherRiskBadge riskLevel={task.risk_level} />
                  </div>
                </div>

                <EscalationCountdown
                  mode={scope === 'active' ? 'card' : 'compact'}
                  complaintCode={task.complaint_code}
                  location={task.locality}
                  reportedAt={task.reported_at}
                  escalationDeadline={task.escalation_deadline}
                  escalationStatus={task.escalation_status}
                  status={task.status}
                  onDeadlineCrossed={loadTasks}
                />

                {/* Field Action Controls */}
                <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {scope === 'active' && (
                    <input
                      type="text"
                      value={noteById[task.id] || ''}
                      onChange={(e) =>
                        setNoteById((prev) => ({ ...prev, [task.id]: e.target.value }))
                      }
                      placeholder={
                        task.status === 'in_progress'
                          ? 'Enter restoration details or delay remark (5+ chars)...'
                          : 'Add field progress note or delay remark...'
                      }
                      className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${task.latitude},${task.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Navigate</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>

                    <button
                      onClick={() => setSelectedId(task.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>
                        {scope === 'active' ? 'Repair Evidence & Details' : 'Details & Evidence'}
                      </span>
                    </button>

                    {scope === 'active' &&
                      task.status === 'assigned' &&
                      task.assignment_status === 'assigned' && (
                        <button
                          disabled={busyId === task.id}
                          onClick={() => handleAcknowledge(task.id)}
                          className="px-3.5 py-2.5 text-xs font-semibold bg-slate-800 text-white rounded-lg hover:bg-slate-900 disabled:opacity-50"
                        >
                          Acknowledge
                        </button>
                      )}

                    {scope === 'active' && task.status === 'assigned' && (
                      <button
                        disabled={busyId === task.id}
                        onClick={() => handleStatusUpdate(task.id, 'in_progress')}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-600 disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Start Repair</span>
                      </button>
                    )}

                    {scope === 'active' && (
                      <button
                        disabled={busyId === task.id}
                        onClick={() => handleDelayRemark(task.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold bg-amber-50 border border-amber-300 text-amber-900 rounded-lg hover:bg-amber-100 disabled:opacity-50"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>Log Delay Remark</span>
                      </button>
                    )}

                    {scope === 'active' && task.status === 'in_progress' && (
                      <button
                        disabled={busyId === task.id}
                        onClick={() => handleStatusUpdate(task.id, 'restoration_reported')}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Report Restoration</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ComplaintDetailModal
        complaintId={selectedId}
        onClose={() => setSelectedId(null)}
        onUpdated={loadTasks}
        actions={
          selectedTask &&
          scope === 'active' && (
            <>
              <input
                type="text"
                value={noteById[selectedTask.id] || ''}
                onChange={(e) =>
                  setNoteById((prev) => ({ ...prev, [selectedTask.id]: e.target.value }))
                }
                placeholder={
                  selectedTask.status === 'in_progress'
                    ? 'Enter restoration summary (required to report restoration)...'
                    : 'Field note (optional)...'
                }
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
              {selectedTask.status === 'assigned' && (
                <button
                  disabled={busyId === selectedTask.id}
                  onClick={() => handleStatusUpdate(selectedTask.id, 'in_progress')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-amber-500 text-zinc-950 rounded-lg hover:bg-amber-600 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Start Repair</span>
                </button>
              )}
              <button
                disabled={busyId === selectedTask.id}
                onClick={() => handleDelayRemark(selectedTask.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-50 border border-amber-300 text-amber-900 rounded-lg hover:bg-amber-100 disabled:opacity-50"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Log Delay Remark</span>
              </button>
              {selectedTask.status === 'in_progress' && (
                <button
                  disabled={busyId === selectedTask.id}
                  onClick={() => handleStatusUpdate(selectedTask.id, 'restoration_reported')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Report Restoration</span>
                </button>
              )}
            </>
          )
        }
      />
    </PortalLayout>
  );
};
