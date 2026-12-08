import React, { useEffect, useState } from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

export interface EscalationCountdownProps {
  complaintCode?: string;
  location?: string;
  reportedAt: string;
  escalationDeadline?: string | null;
  escalationStatus?: string | null;
  status: string;
  resolvedAt?: string | null;
  mode?: 'compact' | 'card';
  onDeadlineCrossed?: () => void;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function formatRemainingHms(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${pad2(hours)}h ${pad2(mins)}m ${pad2(secs)}s`;
}

export function getEffectiveDeadlineIso(
  reportedAt: string,
  escalationDeadline?: string | null
): string {
  if (escalationDeadline) return escalationDeadline;
  const baseMs = new Date(reportedAt).getTime();
  const safeMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(safeMs + 48 * 60 * 60 * 1000).toISOString();
}

export type SlaVisualState = 'GREEN' | 'YELLOW' | 'RED' | 'RESOLVED';

export function computeSlaVisualState(
  status: string,
  escalationStatus: string | null | undefined,
  remainingMs: number
): SlaVisualState {
  if (status === 'resolved' || status === 'rejected') {
    return 'RESOLVED';
  }
  if (escalationStatus === 'escalated' || remainingMs <= 0) {
    return 'RED';
  }
  if (remainingMs <= 24 * 60 * 60 * 1000 || escalationStatus === 'approaching_deadline') {
    return 'YELLOW';
  }
  return 'GREEN';
}

export const EscalationStatusBadge: React.FC<{
  status: string;
  escalationStatus?: string | null;
  escalationDeadline?: string | null;
  reportedAt?: string;
}> = ({ status, escalationStatus, escalationDeadline, reportedAt }) => {
  const deadlineIso = getEffectiveDeadlineIso(reportedAt || new Date().toISOString(), escalationDeadline);
  const remainingMs = new Date(deadlineIso).getTime() - Date.now();
  const visual = computeSlaVisualState(status, escalationStatus, remainingMs);

  if (visual === 'RESOLVED') {
    if (escalationStatus === 'escalated') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Resolved (After Escalation)</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Resolved Within SLA</span>
      </span>
    );
  }

  if (visual === 'RED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded-md border bg-red-50 text-red-800 border-red-200 whitespace-nowrap">
        <AlertOctagon className="w-3.5 h-3.5" />
        <span>ESCALATED (48h+)</span>
      </span>
    );
  }

  if (visual === 'YELLOW') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border bg-amber-50 text-amber-800 border-amber-300 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5" />
        <span>Approaching Deadline</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 whitespace-nowrap">
      <Clock className="w-3.5 h-3.5" />
      <span>Within SLA</span>
    </span>
  );
};

export const EscalationCountdown: React.FC<EscalationCountdownProps> = ({
  complaintCode,
  location,
  reportedAt,
  escalationDeadline,
  escalationStatus,
  status,
  mode = 'compact',
  onDeadlineCrossed,
}) => {
  const deadlineIso = getEffectiveDeadlineIso(reportedAt, escalationDeadline);
  const deadlineMs = new Date(deadlineIso).getTime();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [crossedTriggered, setCrossedTriggered] = useState(false);

  useEffect(() => {
    setCrossedTriggered(false);
  }, [deadlineIso, status, escalationStatus]);

  useEffect(() => {
    if (status === 'resolved' || status === 'rejected') return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (
        current >= deadlineMs &&
        escalationStatus !== 'escalated' &&
        !crossedTriggered &&
        onDeadlineCrossed
      ) {
        setCrossedTriggered(true);
        onDeadlineCrossed();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [deadlineMs, status, escalationStatus, crossedTriggered, onDeadlineCrossed]);

  const remainingMs = deadlineMs - nowMs;
  const visual = computeSlaVisualState(status, escalationStatus, remainingMs);

  const styleMap: Record<
    SlaVisualState,
    {
      container: string;
      text: string;
      label: string;
      icon: React.ReactNode;
    }
  > = {
    GREEN: {
      container: 'bg-emerald-50 border-emerald-200 text-emerald-900',
      text: 'text-emerald-800',
      label: 'Within 48h SLA',
      icon: <Clock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />,
    },
    YELLOW: {
      container: 'bg-amber-50 border-amber-300 text-amber-950',
      text: 'text-amber-800',
      label: 'Less than 24h left',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />,
    },
    RED: {
      container: 'bg-red-50 border-red-300 text-red-950',
      text: 'text-red-700',
      label: escalationStatus === 'escalated' ? 'Escalated to Senior Authority' : '48h Deadline Reached',
      icon: <AlertOctagon className="w-3.5 h-3.5 text-red-700 shrink-0" />,
    },
    RESOLVED: {
      container: 'bg-emerald-50 border-emerald-200 text-emerald-900',
      text: 'text-emerald-800',
      label: escalationStatus === 'escalated' ? 'Resolved After Escalation' : 'Resolved Within SLA',
      icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />,
    },
  };

  const cfg = styleMap[visual];
  const overdueMs = Math.max(0, nowMs - deadlineMs);

  if (mode === 'compact') {
    return (
      <div className="inline-flex flex-col gap-0.5">
        <div
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-mono tabular-nums whitespace-nowrap ${cfg.container}`}
        >
          {cfg.icon}
          {visual === 'RESOLVED' ? (
            <span className="font-sans font-semibold">{cfg.label}</span>
          ) : visual === 'RED' ? (
            <span className="font-semibold">
              00h 00m 00s · +{formatRemainingHms(overdueMs)} overdue
            </span>
          ) : (
            <span className="font-semibold">{formatRemainingHms(remainingMs)}</span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`rounded-lg border p-3.5 space-y-1.5 ${cfg.container}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold">
          {cfg.icon}
          <span>{cfg.label}</span>
        </div>
        {complaintCode && (
          <span className="text-xs font-mono font-bold">
            {complaintCode}
            {location ? ` · ${location}` : ''}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className={`text-sm font-mono font-bold tabular-nums ${cfg.text}`}>
          {visual === 'RESOLVED' ? (
            'SLA Timer Stopped — Successfully Resolved'
          ) : visual === 'RED' ? (
            <>Time Remaining: 00h 00m 00s (+{formatRemainingHms(overdueMs)} overdue)</>
          ) : (
            <>Time Remaining: {formatRemainingHms(remainingMs)}</>
          )}
        </div>
        <div className="text-[11px] font-mono opacity-80 tabular-nums">
          48h Deadline: {new Date(deadlineIso).toLocaleString()}
        </div>
      </div>
    </div>
  );
};
