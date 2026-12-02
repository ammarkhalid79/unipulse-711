import React from 'react';
import { Ban, CheckCircle2, Clock } from 'lucide-react';
import type { PaymentStatus, RegistrationStatus } from '../types';

export function RegistrationStatusLabel({
  status,
  waitlistPosition,
}: {
  status: RegistrationStatus;
  waitlistPosition?: number | null;
}) {
  if (status === 'confirmed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Confirmed</span>
      </span>
    );
  }
  if (status === 'waitlisted') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap tabular-nums">
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{waitlistPosition ? `Waitlisted (#${waitlistPosition})` : 'Waitlisted'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 whitespace-nowrap">
      <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Cancelled</span>
    </span>
  );
}

export function PaymentStatusLabel({ status }: { status: PaymentStatus }) {
  const colorMap: Record<PaymentStatus, string> = {
    free: 'text-slate-600',
    pending: 'text-amber-700',
    paid: 'text-emerald-700',
    refunded: 'text-slate-500',
  };
  const labelMap: Record<PaymentStatus, string> = {
    free: 'Free',
    pending: 'Fee Pending',
    paid: 'Paid',
    refunded: 'Refunded',
  };
  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${colorMap[status]}`}>
      {labelMap[status]}
    </span>
  );
}
