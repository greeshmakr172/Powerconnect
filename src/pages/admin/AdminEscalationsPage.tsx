import React, { useState } from 'react';
import { ComplaintDetailModal } from '../../components/ComplaintDetailModal.tsx';
import { EscalationManagementView } from '../../components/EscalationManagementView.tsx';
import { PortalLayout } from '../../components/PortalLayout.tsx';

export const AdminEscalationsPage: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  return (
    <PortalLayout
      title="48-Hour Escalation Management"
      subtitle="Monitor SLA timers, approaching deadlines, locality escalations, and immutable Senior Authority history"
    >
      <EscalationManagementView
        key={refreshTick}
        endpoint="/api/admin/escalations/management"
        onInspectComplaint={(id) => setSelectedId(id)}
        showAnalyticsCharts={true}
        showHistoryTable={true}
      />

      <ComplaintDetailModal
        complaintId={selectedId}
        onClose={() => setSelectedId(null)}
        onUpdated={() => setRefreshTick((t) => t + 1)}
      />
    </PortalLayout>
  );
};
