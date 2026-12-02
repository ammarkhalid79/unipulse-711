import React, { useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { useAuth } from '../../../shared/auth';

const CAMPUS_HERO_SRC = '/src/assets/images/campus_hero_courtyard_1796103343899.jpg';

export interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  const { domainSettings, allowedDomains } = useAuth();
  const [imgFailed, setImgFailed] = useState(false);
  const campusName = domainSettings?.universityName || 'UniPulse University';

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Institutional Visual Panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 overflow-hidden bg-slate-900">
        {!imgFailed ? (
          <img
            src={CAMPUS_HERO_SRC}
            alt="University campus courtyard and academic hall"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 flex items-center justify-center">
            <GraduationCap className="h-24 w-24 text-emerald-700/40" aria-hidden="true" />
          </div>
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col justify-between p-10 xl:p-14 text-white w-full">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="h-6 w-6 text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="text-lg font-bold tracking-tight font-display whitespace-nowrap">
              {campusName}
            </span>
          </div>

          <div className="max-w-xl space-y-4">
            <h2 className="text-3xl xl:text-4xl font-bold leading-tight tracking-tight font-display [text-wrap:balance]">
              Campus Events, Societies & Venue Governance
            </h2>
            <p className="text-sm xl:text-base text-slate-200 leading-relaxed">
              One institutional platform for event proposals, faculty approvals, conflict-free venue
              booking, verified attendance check-ins, and official student certificates.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
              <span>Asia/Karachi Campus Schedule</span>
              <span aria-hidden="true">·</span>
              <span>
                {allowedDomains.length > 0
                  ? `Verified domain: ${allowedDomains.map((d) => `@${d}`).join(', ')}`
                  : 'Verified University Accounts'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-white">
        <div className="w-full max-w-md mx-auto">
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <GraduationCap className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <span className="text-base font-bold text-slate-900 font-display">{campusName}</span>
          </div>

          <div className="mb-8">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight font-display [text-wrap:balance]">
              {title}
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{subtitle}</p>
          </div>

          {children}
        </div>
      </div>
    </div>
  );
}
