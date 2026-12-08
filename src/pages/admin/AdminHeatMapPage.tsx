import React, { useEffect, useState } from 'react';
import { OutageMap, WeatherMapPoint } from '../../components/OutageMap.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { ComplaintStatusBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { MapComplaintPoint, OutageIncident } from '../../types/index.ts';

export const AdminHeatMapPage: React.FC = () => {
  const { apiFetch } = useAuth();
  const [points, setPoints] = useState<MapComplaintPoint[]>([]);
  const [incidents, setIncidents] = useState<OutageIncident[]>([]);
  const [weatherPoints, setWeatherPoints] = useState<WeatherMapPoint[]>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [includeResolved, setIncludeResolved] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [locality, setLocality] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [showMarkers, setShowMarkers] = useState(true);
  const [showWeatherLayer, setShowWeatherLayer] = useState(false);
  const [showIncidents, setShowIncidents] = useState(true);
  const [inspectedArea, setInspectedArea] = useState<{
    locality: string;
    complaints: MapComplaintPoint[];
  } | null>(null);

  const loadMap = async () => {
    const params = new URLSearchParams();
    params.set('includeResolved', String(includeResolved));
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (locality.trim()) params.set('locality', locality.trim());
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);

    const res = await apiFetch<{
      points: MapComplaintPoint[];
      incidents: OutageIncident[];
      weatherPoints: WeatherMapPoint[];
      weatherDisclaimer: string;
    }>(`/api/outages/map?${params.toString()}`);

    setPoints(res.points);
    setIncidents(res.incidents);
    setWeatherPoints(res.weatherPoints);
    setDisclaimer(res.weatherDisclaimer);
  };

  useEffect(() => {
    loadMap();
  }, [includeResolved, statusFilter]);

  return (
    <PortalLayout
      title="Smart Outage Heat Map"
      subtitle="Live geospatial complaint concentration, incident clusters, and separate weather risk layer"
    >
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              placeholder="Filter locality..."
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">All Active Statuses</option>
              <option value="pending">Pending</option>
              <option value="verified">Verified</option>
              <option value="assigned">Assigned</option>
              <option value="in_progress">In Progress</option>
              <option value="restoration_reported">Restoration Reported</option>
              <option value="resolved">Resolved</option>
            </select>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <button
              onClick={loadMap}
              className="px-3.5 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              Apply Filters
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100 text-xs text-slate-700">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showHeatmap}
                onChange={(e) => setShowHeatmap(e.target.checked)}
              />
              <span>Heat Map (Red/Orange/Yellow)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showMarkers}
                onChange={(e) => setShowMarkers(e.target.checked)}
              />
              <span>Complaint Markers</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showIncidents}
                onChange={(e) => setShowIncidents(e.target.checked)}
              />
              <span>AI Cluster Zones</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showWeatherLayer}
                onChange={(e) => setShowWeatherLayer(e.target.checked)}
              />
              <span>Weather Risk Layer (Green/Yellow/Red)</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeResolved}
                onChange={(e) => setIncludeResolved(e.target.checked)}
              />
              <span>Include Resolved Reports</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className={inspectedArea ? 'lg:col-span-8' : 'lg:col-span-12'}>
            <OutageMap
              heightClass="h-[540px]"
              points={points}
              incidents={incidents}
              weatherPoints={weatherPoints}
              showHeatmap={showHeatmap}
              showMarkers={showMarkers}
              showWeatherLayer={showWeatherLayer}
              showIncidents={showIncidents}
              onSelectArea={(loc, areaComplaints) =>
                setInspectedArea({ locality: loc, complaints: areaComplaints })
              }
            />
          </div>

          {inspectedArea && (
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col max-h-[540px]">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div>
                  <div className="text-xs text-slate-500">Area Inspection</div>
                  <h2 className="font-display font-bold text-base text-slate-900">
                    {inspectedArea.locality} ({inspectedArea.complaints.length})
                  </h2>
                </div>
                <button
                  onClick={() => setInspectedArea(null)}
                  className="text-xs text-slate-500 hover:underline"
                >
                  Close
                </button>
              </div>
              <div className="flex-1 overflow-y-auto divide-y divide-slate-200 mt-2">
                {inspectedArea.complaints.map((c) => (
                  <div key={c.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-800">
                        {c.complaintCode}
                      </span>
                      <ComplaintStatusBadge status={c.status} />
                    </div>
                    <div className="text-sm font-medium text-slate-900">{c.title}</div>
                    <div className="text-xs text-slate-500">{c.address}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {showWeatherLayer && disclaimer && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {disclaimer}
          </div>
        )}
      </div>
    </PortalLayout>
  );
};
