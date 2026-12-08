import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CloudLightning,
  ExternalLink,
  FlaskConical,
  MapPin,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { EscalationCountdown, EscalationStatusBadge } from './EscalationCountdown.tsx';
import { OutageMap } from './OutageMap.tsx';
import { RepairEvidenceUpload } from './RepairEvidenceUpload.tsx';
import { RepairEvidenceViewer } from './RepairEvidenceViewer.tsx';
import { ComplaintStatusBadge, PriorityText, WeatherRiskBadge } from './StatusBadge.tsx';
import type {
  EscalationActionItem,
  EscalationHistoryRecord,
  RepairEvidenceItem,
} from '../types/index.ts';

interface ComplaintDetailModalProps {
  complaintId: string | null;
  onClose: () => void;
  actions?: React.ReactNode;
  onUpdated?: () => void;
}

interface DetailResponse {
  complaint: {
    id: string;
    complaint_code: string;
    title: string;
    description: string;
    latitude: number;
    longitude: number;
    locality: string;
    address: string;
    status: string;
    priority: string;
    attachment_id: string | null;
    admin_notes: string | null;
    authority_remarks: string | null;
    restoration_notes: string | null;
    reported_at: string;
    updated_at: string;
    resolved_at: string | null;
    escalation_deadline: string | null;
    escalation_status: string | null;
    escalated_at: string | null;
    escalation_reason: string | null;
    resolution_timestamp: string | null;
    sla_cycle: number;
    technician_name: string | null;
    technician_badge: string | null;
    resident_name: string | null;
    resident_email: string | null;
    resident_phone: string | null;
  };
  weather: {
    temperature_c: number | null;
    precipitation_mm: number | null;
    rain_forecast_mm: number | null;
    wind_speed_kmh: number | null;
    wind_gusts_kmh: number | null;
    weather_summary: string;
    risk_level: string;
    risk_explanation: string;
    source: string;
    fetched_at: string;
  } | null;
  history: Array<{
    id: string;
    previous_status: string | null;
    new_status: string;
    changed_by_name: string;
    changed_by_role: string;
    notes: string;
    created_at: string;
  }>;
  escalationHistory?: EscalationHistoryRecord[];
  escalationActions?: EscalationActionItem[];
  weatherDisclaimer: string;
}

export const ComplaintDetailModal: React.FC<ComplaintDetailModalProps> = ({
  complaintId,
  onClose,
  actions,
  onUpdated,
}) => {
  const { apiFetch, token, user, isDevelopment } = useAuth();
  const [data, setData] = useState<DetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [evidenceItems, setEvidenceItems] = useState<RepairEvidenceItem[]>([]);
  const [evidenceRefreshKey, setEvidenceRefreshKey] = useState(0);
  const [simBusy, setSimBusy] = useState(false);
  const [simNotice, setSimNotice] = useState('');

  const fetchDetails = useCallback(() => {
    if (!complaintId) return;
    setLoading(true);
    setError('');

    apiFetch<DetailResponse>(`/api/complaints/${complaintId}`)
      .then((res) => {
        setData(res);
        if (res.complaint.attachment_id && token) {
          fetch(`/api/attachments/${res.complaint.attachment_id}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((r) => (r.ok ? r.blob() : null))
            .then((blob) => {
              if (blob) {
                setImageUrl(URL.createObjectURL(blob));
              }
            })
            .catch(() => {});
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load details.');
      })
      .finally(() => {
        setLoading(false);
      });
  }, [complaintId, apiFetch, token]);

  useEffect(() => {
    if (!complaintId) return;
    setImageUrl(null);
    setSimNotice('');
    fetchDetails();
  }, [complaintId, fetchDetails]);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  const handleSimulateSla = async (
    mode: 'approaching_24h' | 'overdue_48h' | 'fast_forward_seconds'
  ) => {
    if (!complaintId || !user) return;
    setSimBusy(true);
    setSimNotice('');
    setError('');
    try {
      const endpoint =
        user.role === 'senior_authority'
          ? `/api/senior/dev/complaints/${complaintId}/simulate-sla`
          : `/api/admin/dev/complaints/${complaintId}/simulate-sla`;
      const res = await apiFetch<{
        escalationDeadline: string;
        sweepResult: { escalatedCount: number; approachingCount: number };
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ mode, secondsRemaining: 5 }),
      });
      setSimNotice(
        mode === 'fast_forward_seconds'
          ? 'Deadline fast-forwarded to 5 seconds remaining. Background scheduler will escalate automatically after expiry.'
          : mode === 'approaching_24h'
            ? 'Simulated approaching deadline (<24h remaining) and ran SLA check.'
            : `Simulated 48h+ overdue state (${res.sweepResult.escalatedCount} escalated).`
      );
      fetchDetails();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'SLA simulation failed.');
    } finally {
      setSimBusy(false);
    }
  };

  if (!complaintId) return null;

  const canSimulate =
    isDevelopment &&
    (user?.role === 'admin' || user?.role === 'senior_authority') &&
    data?.complaint &&
    data.complaint.status !== 'resolved' &&
    data.complaint.status !== 'rejected';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-mono text-slate-500">
              {data?.complaint.complaint_code || 'Loading...'}
              {data?.complaint.sla_cycle && data.complaint.sla_cycle > 1
                ? ` · SLA Cycle #${data.complaint.sla_cycle}`
                : ''}
            </div>
            <h2 className="font-display font-bold text-lg text-slate-900 truncate">
              {data?.complaint.title || 'Outage Complaint Details'}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading && !data && (
            <div className="space-y-3 animate-pulse">
              <div className="h-5 bg-slate-200 rounded w-1/3" />
              <div className="h-24 bg-slate-100 rounded" />
              <div className="h-40 bg-slate-100 rounded" />
            </div>
          )}

          {error && (
            <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          {simNotice && (
            <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900">
              {simNotice}
            </div>
          )}

          {data && (
            <>
              <div className="flex flex-wrap items-center gap-2.5">
                <ComplaintStatusBadge status={data.complaint.status} />
                <PriorityText priority={data.complaint.priority} />
                <EscalationStatusBadge
                  status={data.complaint.status}
                  escalationStatus={data.complaint.escalation_status}
                  escalationDeadline={data.complaint.escalation_deadline}
                  reportedAt={data.complaint.reported_at}
                />
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  Reported {new Date(data.complaint.reported_at).toLocaleString()}
                </span>
              </div>

              {/* Live 48-Hour SLA Countdown Card */}
              <EscalationCountdown
                complaintCode={data.complaint.complaint_code}
                location={data.complaint.locality}
                reportedAt={data.complaint.reported_at}
                escalationDeadline={data.complaint.escalation_deadline}
                escalationStatus={data.complaint.escalation_status}
                status={data.complaint.status}
                resolvedAt={data.complaint.resolved_at}
                mode="card"
                onDeadlineCrossed={() => {
                  setTimeout(() => {
                    fetchDetails();
                    onUpdated?.();
                  }, 1500);
                }}
              />

              {/* Escalation Notice & Senior Authority Remarks */}
              {user?.role !== 'resident' &&
                (data.complaint.escalation_status === 'escalated' ||
                  data.complaint.authority_remarks) && (
                  <div className="p-4 rounded-lg bg-red-50/70 border border-red-200 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-red-900">
                      <AlertOctagon className="w-4 h-4 text-red-700" />
                      <span>48-Hour Escalation Status & Senior Authority Oversight</span>
                    </div>
                    {data.complaint.escalated_at && (
                      <div className="text-xs font-mono text-red-800 tabular-nums">
                        Escalated At: {new Date(data.complaint.escalated_at).toLocaleString()}
                      </div>
                    )}
                    {data.complaint.escalation_reason && (
                      <div className="text-xs text-red-900">
                        <strong>Reason:</strong> {data.complaint.escalation_reason}
                      </div>
                    )}
                    {data.complaint.authority_remarks && (
                      <div className="text-xs bg-white border border-sky-200 text-slate-900 p-2.5 rounded-md">
                        <strong className="text-sky-900">Senior Authority Instructions:</strong>{' '}
                        {data.complaint.authority_remarks}
                      </div>
                    )}
                  </div>
                )}

              {/* Dev-Only SLA Test Simulator (Never rendered in production) */}
              {canSimulate && (
                <div className="p-3.5 rounded-lg border border-dashed border-amber-300 bg-amber-50/60 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                    <FlaskConical className="w-4 h-4 text-amber-700" />
                    <span>Dev-Only 48h SLA Simulation Controls</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={simBusy}
                      onClick={() => handleSimulateSla('approaching_24h')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-amber-500 text-zinc-950 rounded hover:bg-amber-600 disabled:opacity-50"
                    >
                      Simulate &lt;24h Warning
                    </button>
                    <button
                      type="button"
                      disabled={simBusy}
                      onClick={() => handleSimulateSla('fast_forward_seconds')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-sky-600 text-white rounded hover:bg-sky-700 disabled:opacity-50"
                    >
                      Simulate 5s Countdown
                    </button>
                    <button
                      type="button"
                      disabled={simBusy}
                      onClick={() => handleSimulateSla('overdue_48h')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50"
                    >
                      Trigger Immediate 48h+ Escalation
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Description
                </h3>
                <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                  {data.complaint.description}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <MapPin className="w-4 h-4 text-sky-600" />
                    <span>Location & Coordinates</span>
                  </div>
                  <div className="text-sm font-medium text-slate-900">
                    {data.complaint.locality}
                  </div>
                  <div className="text-xs text-slate-600">{data.complaint.address}</div>
                  <div className="text-xs font-mono text-slate-500 tabular-nums">
                    {data.complaint.latitude.toFixed(5)}, {data.complaint.longitude.toFixed(5)}
                  </div>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${data.complaint.latitude},${data.complaint.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline pt-1"
                  >
                    <span>Open External Navigation</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <User className="w-4 h-4 text-indigo-600" />
                    <span>Assignment & Parties</span>
                  </div>
                  {data.complaint.technician_name ? (
                    <div className="text-sm text-slate-900">
                      Assigned: <strong>{data.complaint.technician_name}</strong>{' '}
                      <span className="text-xs font-mono text-slate-500">
                        ({data.complaint.technician_badge})
                      </span>
                    </div>
                  ) : (
                    <div className="text-sm text-slate-500">No technician assigned yet.</div>
                  )}
                  {data.complaint.resident_name && (
                    <div className="text-xs text-slate-600 pt-1 border-t border-slate-200">
                      Resident: {data.complaint.resident_name}
                      {data.complaint.resident_phone ? ` · ${data.complaint.resident_phone}` : ''}
                      {data.complaint.resident_email ? ` · ${data.complaint.resident_email}` : ''}
                    </div>
                  )}
                  {data.complaint.restoration_notes && (
                    <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 p-2 rounded">
                      Restoration Note: {data.complaint.restoration_notes}
                    </div>
                  )}
                  {user?.role !== 'resident' && data.complaint.admin_notes && (
                    <div className="text-xs text-slate-700 bg-white border border-slate-200 p-2 rounded">
                      Admin Note: {data.complaint.admin_notes}
                    </div>
                  )}
                </div>
              </div>

              {/* Map preview */}
              <OutageMap
                center={[data.complaint.latitude, data.complaint.longitude]}
                zoom={15}
                heightClass="h-[220px]"
                pickedCoords={{
                  lat: data.complaint.latitude,
                  lng: data.complaint.longitude,
                }}
                showMarkers={false}
              />

              {/* Weather context at reporting time */}
              {data.weather && (
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <CloudLightning className="w-4 h-4 text-amber-600" />
                      <span>Recorded Weather Context ({data.weather.source})</span>
                    </div>
                    <WeatherRiskBadge riskLevel={data.weather.risk_level} />
                  </div>
                  <div className="text-xs text-slate-700 flex flex-wrap gap-3 font-mono tabular-nums">
                    <span>{data.weather.weather_summary}</span>
                    {data.weather.temperature_c !== null && (
                      <span>Temp: {data.weather.temperature_c}°C</span>
                    )}
                    {data.weather.precipitation_mm !== null && (
                      <span>Rain: {data.weather.precipitation_mm} mm</span>
                    )}
                    {data.weather.wind_speed_kmh !== null && (
                      <span>Wind: {data.weather.wind_speed_kmh} km/h</span>
                    )}
                    <span>Captured: {new Date(data.weather.fetched_at).toLocaleString()}</span>
                  </div>
                  <p className="text-xs text-slate-600">{data.weather.risk_explanation}</p>
                  <p className="text-[11px] text-slate-500">{data.weatherDisclaimer}</p>
                </div>
              )}

              {/* Attached photo */}
              {imageUrl && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    Initial Report Photo
                  </h3>
                  <img
                    src={imageUrl}
                    alt={`Outage report evidence for ${data.complaint.complaint_code}`}
                    referrerPolicy="no-referrer"
                    className="max-h-64 rounded-lg border border-slate-200 object-contain bg-slate-50"
                  />
                </div>
              )}

              {/* Repair Work Evidence Viewer */}
              {user && (
                <RepairEvidenceViewer
                  complaintId={data.complaint.id}
                  complaintStatus={data.complaint.status}
                  role={user.role}
                  refreshKey={evidenceRefreshKey}
                  onLoaded={setEvidenceItems}
                  onDeleted={() => {
                    setEvidenceRefreshKey((k) => k + 1);
                    onUpdated?.();
                  }}
                />
              )}

              {/* Technician / Admin Repair Evidence Upload */}
              {(user?.role === 'technician' || user?.role === 'admin') &&
                data.complaint.status !== 'resolved' &&
                data.complaint.status !== 'rejected' && (
                  <RepairEvidenceUpload
                    complaintId={data.complaint.id}
                    existingEvidence={evidenceItems}
                    onUploaded={() => {
                      setEvidenceRefreshKey((k) => k + 1);
                      onUpdated?.();
                    }}
                  />
                )}

              {/* Escalation History & Authority Actions */}
              {user?.role !== 'resident' &&
                data.escalationHistory &&
                data.escalationHistory.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-red-800 uppercase tracking-wider">
                      <ShieldAlert className="w-4 h-4" />
                      <span>Escalation History & Authority Actions</span>
                    </div>
                    <div className="space-y-2">
                      {data.escalationHistory.map((eh) => (
                        <div
                          key={eh.id}
                          className="p-3 rounded-lg border border-red-200 bg-red-50/40 text-xs space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">
                              Cycle #{eh.cycle_number} · Priority {eh.previous_priority.toUpperCase()} →{' '}
                              {eh.escalated_priority.toUpperCase()}
                            </span>
                            <span className="font-mono text-slate-500 tabular-nums">
                              Escalated {new Date(eh.escalated_at).toLocaleString()}
                            </span>
                          </div>
                          <div className="text-slate-700">{eh.escalation_reason}</div>
                          {eh.resolution_timestamp && (
                            <div className="font-mono text-emerald-700 font-semibold">
                              Resolved At: {new Date(eh.resolution_timestamp).toLocaleString()}
                            </div>
                          )}
                        </div>
                      ))}
                      {data.escalationActions && data.escalationActions.length > 0 && (
                        <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                          {data.escalationActions.map((act) => (
                            <div
                              key={act.id}
                              className="p-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div>
                                <span className="font-semibold text-slate-900">
                                  {act.action_type.replace(/_/g, ' ')}
                                </span>{' '}
                                <span className="text-slate-500">
                                  · {act.actor_name} ({act.actor_role})
                                </span>
                                {act.details && <div className="text-slate-700 mt-0.5">{act.details}</div>}
                              </div>
                              <span className="font-mono text-slate-400 tabular-nums shrink-0">
                                {new Date(act.created_at).toLocaleString()}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

              {/* Status History */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Audit & Status History
                </h3>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                  {data.history.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">
                          {item.previous_status ? `${item.previous_status} → ` : ''}
                          {item.new_status}
                        </span>
                        <span className="text-slate-500">
                          {' '}
                          · by {item.changed_by_name} ({item.changed_by_role})
                        </span>
                        {item.notes && <div className="text-slate-600 mt-1">{item.notes}</div>}
                      </div>
                      <span className="font-mono text-slate-400 tabular-nums shrink-0">
                        {new Date(item.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {actions && (
          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
};
