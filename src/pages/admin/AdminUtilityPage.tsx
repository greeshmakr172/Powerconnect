import React, { useEffect, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { useAuth } from '../../context/AuthContext.tsx';

interface UtilityStatus {
  configured: boolean;
  providerName: string;
  connectionStatus: 'Not Configured' | 'Connected' | 'Error';
  lastSuccessfulSync: string | null;
  recordsReceived: number;
  lastError: string | null;
}

interface ProviderOutageRow {
  id: string;
  external_id: string;
  provider_name: string;
  affected_area: string;
  status: string;
  fetched_at: string;
}

interface SyncLogRow {
  id: string;
  provider_name: string;
  status: string;
  records_received: number;
  error_message: string;
  synced_at: string;
}

export const AdminUtilityPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [status, setStatus] = useState<UtilityStatus | null>(null);
  const [outages, setOutages] = useState<ProviderOutageRow[]>([]);
  const [logs, setLogs] = useState<SyncLogRow[]>([]);
  const [syncing, setSyncing] = useState(false);

  const loadUtility = async () => {
    const res = await apiFetch<{
      status: UtilityStatus;
      outages: ProviderOutageRow[];
      logs: SyncLogRow[];
    }>('/api/admin/utility');
    setStatus(res.status);
    setOutages(res.outages);
    setLogs(res.logs);
  };

  useEffect(() => {
    loadUtility();
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await apiFetch('/api/admin/utility/sync', { method: 'POST' });
      await loadUtility();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <PortalLayout
      title="External Utility Data"
      subtitle="Configurable adapter for authorised electricity-provider outage feeds"
    >
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500">Authorised Utility Provider</div>
                <div className="font-display font-bold text-lg text-slate-900">
                  {status?.providerName || 'Not Configured'}
                </div>
              </div>
            </div>

            <button
              onClick={handleSync}
              disabled={syncing || !status?.configured}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-40"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>Synchronise Provider Feed</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Connection Status</div>
              <div className="text-sm font-semibold mt-1 text-slate-900">
                {status?.connectionStatus || 'Not Configured'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Last Successful Synchronisation</div>
              <div className="text-sm font-mono tabular-nums mt-1 text-slate-900">
                {status?.lastSuccessfulSync
                  ? new Date(status.lastSuccessfulSync).toLocaleString()
                  : 'Never'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Records Stored</div>
              <div className="text-sm font-mono tabular-nums mt-1 text-slate-900">
                {status?.recordsReceived ?? 0}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">API Errors</div>
              <div className="text-sm mt-1 text-red-700">{status?.lastError || 'None'}</div>
            </div>
          </div>

          {!status?.configured && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1.5">
              <div className="font-semibold text-slate-900">Adapter Ready — Not Configured</div>
              <p>
                No authorised external utility API credentials are configured in the server environment. PowerConnect does not fabricate utility outage records or scrape unauthorised portals. To connect an authorised utility outage API, configure <code className="font-mono">UTILITY_PROVIDER_NAME</code>, <code className="font-mono">UTILITY_API_URL</code>, and <code className="font-mono">UTILITY_API_KEY</code> in server environment secrets.
              </p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display font-bold text-base text-slate-900">
                Provider Outage Records
              </h2>
            </div>
            {outages.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No external provider outage records synchronised.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {outages.map((o) => (
                  <div key={o.id} className="px-6 py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{o.affected_area}</div>
                      <div className="text-slate-500 font-mono">
                        {o.external_id} · {o.provider_name}
                      </div>
                    </div>
                    <span className="font-medium text-slate-800">{o.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="font-display font-bold text-base text-slate-900">
                Synchronisation Audit Logs
              </h2>
            </div>
            {logs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No synchronisation attempts logged yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {logs.map((l) => (
                  <div key={l.id} className="px-6 py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">
                        {l.provider_name} · {l.status.toUpperCase()}
                      </div>
                      {l.error_message && <div className="text-red-600">{l.error_message}</div>}
                    </div>
                    <div className="text-right font-mono text-slate-500 tabular-nums">
                      <div>{l.records_received} records</div>
                      <div>{new Date(l.synced_at).toLocaleString()}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </PortalLayout>
  );
};
