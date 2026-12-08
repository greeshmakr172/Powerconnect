import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertOctagon,
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { EscalationManagementData } from '../types/index.ts';
import { ComplaintStatusBadge, PriorityText } from './StatusBadge.tsx';

interface EscalationManagementViewProps {
  endpoint: string;
  onInspectComplaint?: (complaintId: string) => void;
  showHistoryTable?: boolean;
  showAnalyticsCharts?: boolean;
}

export const EscalationManagementView: React.FC<EscalationManagementViewProps> = ({
  endpoint,
  onInspectComplaint,
  showHistoryTable = true,
  showAnalyticsCharts = true,
}) => {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<EscalationManagementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'pending' | 'resolved'>('all');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<EscalationManagementData>(endpoint);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load 48-hour escalation telemetry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [endpoint]);

  const filteredHistory = (data?.history || []).filter((item) => {
    if (historyFilter === 'pending') return !item.resolution_timestamp;
    if (historyFilter === 'resolved') return Boolean(item.resolution_timestamp);
    return true;
  });

  const stats = data?.stats;

  const kpis = stats
    ? [
        {
          label: 'Total Complaints',
          value: stats.totalComplaints,
          tone: 'text-slate-900',
          sub: 'All logged outage tickets',
        },
        {
          label: 'Within SLA (>24h Left)',
          value: stats.withinSla,
          tone: 'text-emerald-700',
          sub: 'Active & on schedule',
        },
        {
          label: 'Approaching 48h (<24h)',
          value: stats.approachingDeadline,
          tone: 'text-amber-700',
          sub: 'Deadline warning issued',
        },
        {
          label: 'Total Escalated (48h+)',
          value: stats.totalEscalated,
          tone: 'text-red-700',
          sub: 'Crossed 48-hour SLA',
        },
        {
          label: 'Pending Escalated',
          value: stats.pendingEscalated,
          tone: 'text-red-800',
          sub: 'Active Senior Authority queue',
        },
        {
          label: 'Resolved After Escalation',
          value: stats.resolvedAfterEscalation,
          tone: 'text-sky-700',
          sub:
            stats.avgEscalatedResolutionHours !== null
              ? `Avg ${stats.avgEscalatedResolutionHours} hrs to resolve`
              : 'Closed under escalation',
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
          <ShieldAlert className="w-4 h-4 text-sky-600" />
          <span>48-Hour Escalation Management</span>
          {stats?.avgResolutionHours !== null && stats?.avgResolutionHours !== undefined && (
            <span className="font-mono text-slate-500 normal-case">
              · Avg Overall Resolution: {stats.avgResolutionHours} hrs
            </span>
          )}
        </div>
        <button
          onClick={loadData}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh SLA Telemetry</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* 6 SLA KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {loading && !stats
          ? Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="bg-white border border-slate-200 rounded-xl p-4 h-24 animate-pulse" />
            ))
          : kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between"
              >
                <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
                <div
                  className={`text-2xl font-display font-bold font-mono tabular-nums mt-1.5 ${kpi.tone}`}
                >
                  {kpi.value}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 truncate">{kpi.sub}</div>
              </div>
            ))}
      </div>

      {/* 4 Recharts Analytics Visualizations */}
      {showAnalyticsCharts && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-display font-bold text-base text-slate-900">
              Escalations by Locality
            </h3>
            <div className="h-64">
              {data && data.charts.escalationsByLocality.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.escalationsByLocality}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="locality" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="pendingEscalated"
                      name="Pending Escalated"
                      stackId="a"
                      fill="#dc2626"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="resolvedEscalated"
                      name="Resolved After Escalation"
                      stackId="a"
                      fill="#0284c7"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No locality escalation history recorded yet.
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-display font-bold text-base text-slate-900">
              Escalations Over Time
            </h3>
            <div className="h-64">
              {data && data.charts.escalationsOverTime.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.charts.escalationsOverTime}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line
                      type="monotone"
                      dataKey="escalated"
                      name="Escalated"
                      stroke="#dc2626"
                      strokeWidth={2}
                    />
                    <Line
                      type="monotone"
                      dataKey="resolved"
                      name="Resolved"
                      stroke="#16a34a"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No time-series escalation events recorded yet.
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-display font-bold text-base text-slate-900">
              Technician-Wise Unresolved Complaints
            </h3>
            <div className="h-64">
              {data && data.charts.technicianUnresolved.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.charts.technicianUnresolved}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="technicianName" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      dataKey="unresolvedCount"
                      name="Total Unresolved"
                      fill="#0f172a"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="escalatedUnresolved"
                      name="Overdue 48h+"
                      fill="#dc2626"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="approachingCount"
                      name="Approaching (<24h)"
                      fill="#f59e0b"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No active field technicians logged.
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="font-display font-bold text-base text-slate-900">
              Average Complaint Resolution Time (Hours)
            </h3>
            <div className="h-64">
              {data && data.charts.resolutionTimeByDay.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.charts.resolutionTimeByDay}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line
                      type="monotone"
                      dataKey="avgHours"
                      name="Avg Resolution (hrs)"
                      stroke="#0284c7"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-slate-400">
                  No resolved complaints available for resolution-time trend yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Immutable Escalation History Audit Table */}
      {showHistoryTable && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-base text-slate-900">
                Immutable Escalation History
              </h3>
              <p className="text-xs text-slate-500">
                Complete audit record of every 48-hour SLA escalation, authority action, and resolution timestamp
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {(['all', 'pending', 'resolved'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setHistoryFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                    historyFilter === tab
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {tab === 'all' ? 'All Records' : tab === 'pending' ? 'Unresolved' : 'Resolved'}
                </button>
              ))}
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Clock className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="text-sm text-slate-600">
                No 48-hour escalation history entries match this filter.
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-2.5 px-4">Complaint</th>
                    <th className="py-2.5 px-4">Resident & Locality</th>
                    <th className="py-2.5 px-4">Technician</th>
                    <th className="py-2.5 px-4">SLA Timeline</th>
                    <th className="py-2.5 px-4">Priority & Status</th>
                    <th className="py-2.5 px-4">Authority Remarks</th>
                    <th className="py-2.5 px-4 text-right">Audit Log</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredHistory.map((item) => {
                    const isExpanded = expandedHistoryId === item.id;
                    return (
                      <React.Fragment key={item.id}>
                        <tr className="hover:bg-slate-50 align-top">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-mono font-bold text-slate-900">
                              {onInspectComplaint ? (
                                <button
                                  onClick={() => onInspectComplaint(item.complaint_id)}
                                  className="text-sky-700 hover:underline"
                                >
                                  {item.complaint_code}
                                </button>
                              ) : (
                                item.complaint_code
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Cycle #{item.cycle_number}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{item.resident_name}</div>
                            <div className="text-slate-500">
                              {item.locality}
                              {item.resident_phone ? ` · ${item.resident_phone}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                            {item.live_technician_name || item.assigned_technician_name || 'Unassigned'}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums space-y-0.5 whitespace-nowrap">
                            <div className="text-slate-600">
                              Reported: {new Date(item.reported_at).toLocaleString()}
                            </div>
                            <div className="text-slate-500">
                              Deadline: {new Date(item.escalation_deadline).toLocaleString()}
                            </div>
                            <div className="text-red-700 font-semibold flex items-center gap-1">
                              <AlertOctagon className="w-3 h-3" />
                              Escalated: {new Date(item.escalated_at).toLocaleString()}
                            </div>
                            {item.resolution_timestamp && (
                              <div className="text-emerald-700 font-semibold">
                                Resolved: {new Date(item.resolution_timestamp).toLocaleString()}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 space-y-1.5 whitespace-nowrap">
                            <ComplaintStatusBadge
                              status={item.live_complaint_status || item.current_status}
                            />
                            <div>
                              <PriorityText
                                priority={item.live_priority || item.escalated_priority}
                              />
                            </div>
                          </td>
                          <td className="py-3 px-4 max-w-xs">
                            <div className="text-slate-600">{item.escalation_reason}</div>
                            {item.authority_remarks && (
                              <div className="mt-1 p-1.5 rounded bg-sky-50 border border-sky-200 text-sky-900">
                                <strong>Remarks:</strong> {item.authority_remarks}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              onClick={() =>
                                setExpandedHistoryId(isExpanded ? null : item.id)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-100"
                            >
                              <span>{item.actions.length} actions</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-slate-50">
                            <td colSpan={7} className="px-6 py-3">
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
                                Escalation Action Audit Trail ({item.complaint_code})
                              </div>
                              {item.actions.length === 0 ? (
                                <div className="text-xs text-slate-500">
                                  No follow-up actions logged yet.
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  {item.actions.map((act) => (
                                    <div
                                      key={act.id}
                                      className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-3 py-2 text-xs"
                                    >
                                      <div>
                                        <span className="font-semibold text-slate-900">
                                          {act.action_type.replace(/_/g, ' ')}
                                        </span>{' '}
                                        <span className="text-slate-500">
                                          by {act.actor_name} ({act.actor_role})
                                        </span>
                                        {act.details && (
                                          <div className="text-slate-700 mt-0.5">{act.details}</div>
                                        )}
                                      </div>
                                      <span className="font-mono text-slate-400 tabular-nums">
                                        {new Date(act.created_at).toLocaleString()}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
