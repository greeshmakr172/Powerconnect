import React, { useEffect, useState } from 'react';
import { Cpu, RefreshCw, Sparkles, CheckCircle2, XCircle } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { OutageIncident } from '../../types/index.ts';

export const AdminAiDetectionPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [incidents, setIncidents] = useState<OutageIncident[]>([]);
  const [loading, setLoading] = useState(true);
  const [clusteringBusy, setClusteringBusy] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const loadIncidents = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ incidents: OutageIncident[] }>('/api/admin/incidents');
      setIncidents(res.incidents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load incidents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIncidents();
  }, []);

  const handleRunClustering = async () => {
    setClusteringBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await apiFetch<{
        summary: {
          clustersDetected: number;
          incidentsCreated: number;
          incidentsUpdated: number;
          activePointsAnalyzed: number;
        };
      }>('/api/admin/incidents/cluster', { method: 'POST' });
      setStatusMessage(
        `DBSCAN analyzed ${res.summary.activePointsAnalyzed} active complaints: ${res.summary.clustersDetected} cluster(s) found (${res.summary.incidentsCreated} new, ${res.summary.incidentsUpdated} updated).`
      );
      await loadIncidents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clustering run failed.');
    } finally {
      setClusteringBusy(false);
    }
  };

  const handleGeminiAnalyze = async (incidentId: string) => {
    setAnalyzingId(incidentId);
    setError('');
    try {
      await apiFetch(`/api/admin/incidents/${incidentId}/analyze`, { method: 'POST' });
      await loadIncidents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI summary generation failed.');
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleUpdateIncidentStatus = async (
    incidentId: string,
    status: 'under_review' | 'confirmed' | 'resolved' | 'dismissed'
  ) => {
    setError('');
    try {
      await apiFetch(`/api/admin/incidents/${incidentId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      await loadIncidents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  return (
    <PortalLayout
      title="AI Outage Detection"
      subtitle="Deterministic Haversine DBSCAN clustering paired with Gemini evidence synthesis"
    >
      <div className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="text-xs font-semibold text-slate-700">
              Evidence Distinction Protocol
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Clusters are identified deterministically via geographical distance, time window, and complaint density. Gemini summarizes evidence only and never independently confirms or resolves an electrical outage. Administrator review is required to mark an incident as <strong>Admin-Confirmed Outage</strong>.
            </p>
          </div>
          <button
            onClick={handleRunClustering}
            disabled={clusteringBusy}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${clusteringBusy ? 'animate-spin' : ''}`} />
            <span>{clusteringBusy ? 'Running DBSCAN...' : 'Run Spatial Clustering'}</span>
          </button>
        </div>

        {statusMessage && (
          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
            {statusMessage}
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {loading ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-32 bg-white border border-slate-200 rounded-xl" />
          </div>
        ) : incidents.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <Cpu className="w-7 h-7 text-slate-400 mx-auto" />
            <div className="text-sm font-medium text-slate-800">
              No Potential Incidents Clustered Yet
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Potential incidents appear automatically when multiple resident outage complaints occur within the configured radius and time window.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {incidents.map((inc) => {
              let recommendations: string[] = [];
              try {
                recommendations = inc.ai_recommendations ? JSON.parse(inc.ai_recommendations) : [];
              } catch {
                recommendations = [];
              }

              const classificationLabel =
                inc.status === 'confirmed'
                  ? 'Admin-Confirmed Outage'
                  : inc.status === 'dismissed'
                    ? 'Dismissed Cluster'
                    : inc.status === 'resolved'
                      ? 'Resolved Incident'
                      : 'AI-Detected Potential Incident';

              return (
                <div
                  key={inc.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-900">
                          {inc.incident_code}
                        </span>
                        <span>·</span>
                        <span className="font-semibold text-purple-800">
                          {classificationLabel}
                        </span>
                        <span>·</span>
                        <span className="text-slate-600">
                          Evidence Level: <strong className="uppercase">{inc.evidence_level}</strong>
                        </span>
                      </div>
                      <h3 className="font-display font-bold text-lg text-slate-900">
                        {inc.locality} ({inc.complaint_count} clustered resident complaints)
                      </h3>
                      <div className="text-xs font-mono text-slate-500 tabular-nums">
                        Center: {inc.center_lat.toFixed(4)}, {inc.center_lng.toFixed(4)} (Radius{' '}
                        {inc.radius_meters}m) · First: {new Date(inc.first_report_at).toLocaleString()} ·
                        Latest: {new Date(inc.latest_report_at).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => handleGeminiAnalyze(inc.id)}
                        disabled={analyzingId === inc.id}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {analyzingId === inc.id ? 'Summarizing...' : 'Generate AI Summary'}
                        </span>
                      </button>

                      {inc.status !== 'confirmed' && inc.status !== 'resolved' && (
                        <button
                          onClick={() => handleUpdateIncidentStatus(inc.id, 'confirmed')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Confirm Outage</span>
                        </button>
                      )}

                      {inc.status !== 'dismissed' && inc.status !== 'resolved' && (
                        <button
                          onClick={() => handleUpdateIncidentStatus(inc.id, 'dismissed')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Dismiss</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {inc.ai_summary && (
                    <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                      <div className="text-xs font-semibold text-slate-700">
                        Gemini Evidence Summary
                      </div>
                      <p className="text-sm text-slate-800 leading-relaxed">{inc.ai_summary}</p>
                      {recommendations.length > 0 && (
                        <ul className="list-disc pl-5 text-xs text-slate-700 space-y-1">
                          {recommendations.map((rec, idx) => (
                            <li key={idx}>{rec}</li>
                          ))}
                        </ul>
                      )}
                      <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-200">
                        {inc.ai_disclaimer}
                      </div>
                    </div>
                  )}

                  {inc.linkedComplaints && inc.linkedComplaints.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-slate-600">
                        Associated Resident-Reported Complaints
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {inc.linkedComplaints.map((c) => (
                          <div
                            key={c.id}
                            className="p-2.5 rounded-lg border border-slate-200 text-xs flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-mono font-semibold text-slate-800">
                                {c.complaint_code}
                              </span>{' '}
                              <span className="text-slate-700 truncate">{c.title}</span>
                            </div>
                            <span className="font-mono text-slate-400 shrink-0">
                              {c.distance_meters}m
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </PortalLayout>
  );
};
