import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Truck,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { ComplaintPriority, ComplaintStatus } from '../types/index.ts';

export function ComplaintStatusBadge({ status }: { status: ComplaintStatus | string }) {
  const configs: Record<
    string,
    { label: string; cls: string; icon: React.ReactNode }
  > = {
    pending: {
      label: 'Pending Review',
      cls: 'bg-amber-50 text-amber-800 border-amber-200',
      icon: <Clock className="w-3.5 h-3.5" />,
    },
    verified: {
      label: 'Verified',
      cls: 'bg-sky-50 text-sky-800 border-sky-200',
      icon: <ShieldCheck className="w-3.5 h-3.5" />,
    },
    assigned: {
      label: 'Tech Assigned',
      cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      icon: <Truck className="w-3.5 h-3.5" />,
    },
    in_progress: {
      label: 'In Progress',
      cls: 'bg-orange-50 text-orange-800 border-orange-200',
      icon: <Wrench className="w-3.5 h-3.5" />,
    },
    restoration_reported: {
      label: 'Restoration Reported',
      cls: 'bg-teal-50 text-teal-800 border-teal-200',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    },
    resolved: {
      label: 'Resolved',
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    },
    rejected: {
      label: 'Closed / Rejected',
      cls: 'bg-slate-100 text-slate-700 border-slate-200',
      icon: <XCircle className="w-3.5 h-3.5" />,
    },
  };

  const cfg = configs[status] || {
    label: status,
    cls: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: null,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap ${cfg.cls}`}
    >
      {cfg.icon}
      <span>{cfg.label}</span>
    </span>
  );
}

export function PriorityText({ priority }: { priority: ComplaintPriority | string }) {
  const colors: Record<string, string> = {
    critical: 'text-red-700 font-semibold',
    high: 'text-orange-700 font-semibold',
    medium: 'text-amber-700 font-medium',
    low: 'text-slate-600 font-medium',
  };
  const labels: Record<string, string> = {
    critical: 'Critical Priority',
    high: 'High Priority',
    medium: 'Medium Priority',
    low: 'Low Priority',
  };
  return (
    <span className={`text-xs whitespace-nowrap ${colors[priority] || 'text-slate-600'}`}>
      {labels[priority] || priority}
    </span>
  );
}

export function WeatherRiskBadge({ riskLevel }: { riskLevel?: string | null }) {
  const level = riskLevel || 'Unavailable';
  const cls =
    level === 'High Risk'
      ? 'bg-red-50 text-red-800 border-red-200'
      : level === 'Moderate Risk'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : level === 'Low Risk'
          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
          : 'bg-slate-100 text-slate-600 border-slate-200';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap ${cls}`}
    >
      {level === 'High Risk' && <AlertTriangle className="w-3.5 h-3.5" />}
      <span>{level}</span>
    </span>
  );
}
