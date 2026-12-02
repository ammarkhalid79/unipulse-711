import React from 'react';
import { Ban, CheckCircle2, Clock, FileEdit, Globe, Radio } from 'lucide-react';
import type { EventStatus } from '../../../shared/types';
import { EVENT_STATUS_LABELS } from '../types';

const STATUS_META: Record<
  EventStatus,
  { colorClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  draft: { colorClass: 'text-slate-600', icon: FileEdit },
  submitted: { colorClass: 'text-amber-700', icon: Clock },
  approved: { colorClass: 'text-emerald-700', icon: CheckCircle2 },
  published: { colorClass: 'text-emerald-800', icon: Globe },
  ongoing: { colorClass: 'text-emerald-700', icon: Radio },
  completed: { colorClass: 'text-slate-700', icon: CheckCircle2 },
  cancelled: { colorClass: 'text-red-700', icon: Ban },
};

export function EventStatusIndicator({ status }: { status: EventStatus }) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.colorClass}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{EVENT_STATUS_LABELS[status]}</span>
    </span>
  );
}
