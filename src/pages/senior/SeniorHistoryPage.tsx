import React, { useState } from 'react';
import { ComplaintDetailModal } from '../../components/ComplaintDetailModal.tsx';
import { EscalationManagementView } from '../../components/EscalationManagementView.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';

export const SeniorHistoryPage: React.FC<{ mode?: 'history' | 'analytics' }> = ({
  mode = 'history',
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  return (
    <PortalLayout
      title={
        mode === 'analytics'
          ? '48-Hour SLA Management & Charts'
          : 'Escalation History & Audit Log'
      }
      subtitle={
        mode === 'analytics'
          ? 'Locality escalation concentration, time-series trends, technician SLA load, and resolution times'
          : 'Immutable archive of all 48-hour escalated complaints, remarks, and resolution timestamps'
      }
    >
      <EscalationManagementView
        key={refreshTick}
        endpoint={mode === 'analytics' ? '/api/senior/analytics' : '/api/senior/history'}
        onInspectComplaint={(id) => setSelectedId(id)}
        showAnalyticsCharts={mode === 'analytics'}
        showHistoryTable={mode === 'history'}
      />

      <ComplaintDetailModal
        complaintId={selectedId}
        onClose={() => setSelectedId(null)}
        onUpdated={() => setRefreshTick((t) => t + 1)}
      />
    </PortalLayout>
  );
};
