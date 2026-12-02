import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../utils/cn';

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <div className={cn('inline-flex items-center gap-2 text-slate-600', className)} role="status">
      <Loader2 className="h-4 w-4 animate-spin text-emerald-700" aria-hidden="true" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function PageLoader({ message = 'Loading workspace...' }: { message?: string }) {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 p-8 text-center">
      <Loader2 className="h-7 w-7 animate-spin text-emerald-700" aria-hidden="true" />
      <p className="text-sm font-medium text-slate-600">{message}</p>
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-slate-100">
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div key={rowIdx} className="grid gap-4 px-6 py-3.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((__, colIdx) => (
            <div key={colIdx} className="h-4 rounded bg-slate-100 animate-pulse" />
          ))}
        </div>
      ))}
    </div>
  );
}
