import React, { useEffect, useState } from 'react';
import { ExternalLink, Navigation } from 'lucide-react';
import { OutageMap } from '../../components/OutageMap.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';
import { ComplaintStatusBadge } from '../../components/StatusBadge.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import type { MapComplaintPoint } from '../../types/index.ts';

interface NearbyOutage {
  id: string;
  complaint_code: string;
  title: string;
  locality: string;
  latitude: number;
  longitude: number;
  status: string;
  priority: string;
  reported_at: string;
  is_mine: number;
  distanceMeters: number | null;
}

export const TechnicianMapPage: React.FC<{ mode?: 'locations' | 'nearby' }> = ({
  mode = 'locations',
}) => {
  const { apiFetch } = useAuth();
  const [mapPoints, setMapPoints] = useState<MapComplaintPoint[]>([]);
  const [nearby, setNearby] = useState<NearbyOutage[]>([]);
  const [loading, setLoading] = useState(true);

  const loadData = async (lat?: number, lng?: number) => {
    setLoading(true);
    try {
      const query = lat !== undefined && lng !== undefined ? `?lat=${lat}&lng=${lng}` : '';
      const [mapRes, nearbyRes] = await Promise.all([
        apiFetch<{ points: MapComplaintPoint[] }>('/api/outages/map'),
        apiFetch<{ nearbyOutages: NearbyOutage[] }>(`/api/technician/nearby${query}`),
      ]);
      setMapPoints(
        mode === 'locations' ? mapRes.points.filter((p) => p.isMine) : mapRes.points
      );
      setNearby(nearbyRes.nearbyOutages);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => loadData(pos.coords.latitude, pos.coords.longitude),
        () => loadData()
      );
    } else {
      loadData();
    }
  }, [mode]);

  return (
    <PortalLayout
      title={mode === 'nearby' ? 'Nearby Active Outages' : 'Outage Locations Map'}
      subtitle="Field outage pins with direct external turn-by-turn navigation"
    >
      <div className="space-y-5">
        <OutageMap
          heightClass="h-[440px]"
          points={mapPoints}
          showHeatmap={mode === 'nearby'}
          showMarkers={true}
        />

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-slate-900">
              {mode === 'nearby' ? 'Nearby Active Reports' : 'Assigned & Field Locations'}
            </h2>
            <span className="text-xs font-mono text-slate-500">
              {loading ? 'Loading...' : `${nearby.length} active locations`}
            </span>
          </div>

          {nearby.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No active outages currently listed.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {nearby.map((item) => (
                <div
                  key={item.id}
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-800">
                        {item.is_mine ? item.complaint_code : 'NEARBY'}
                      </span>
                      <span>·</span>
                      <span>{item.locality}</span>
                      {item.distanceMeters !== null && (
                        <>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {(item.distanceMeters / 1000).toFixed(2)} km away
                          </span>
                        </>
                      )}
                    </div>
                    <div className="text-sm font-medium text-slate-900 mt-0.5">
                      {item.is_mine ? item.title : `Reported Outage in ${item.locality}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <ComplaintStatusBadge status={item.status} />
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${item.latitude},${item.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-zinc-900 text-white rounded-lg hover:bg-zinc-800"
                    >
                      <Navigation className="w-3 h-3" />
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
