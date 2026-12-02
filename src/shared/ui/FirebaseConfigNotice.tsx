import React from 'react';
import { Settings } from 'lucide-react';
import { getMissingFirebaseEnvVars } from '../firebase/config';

export function FirebaseConfigNotice() {
  const missingVars = getMissingFirebaseEnvVars();

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-xl w-full rounded-xl border border-slate-200 bg-white p-8 space-y-5">
        <div className="flex items-center gap-3 text-slate-900">
          <div className="h-10 w-10 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-700 shrink-0">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-semibold font-display">Firebase Environment Configuration Required</h1>
            <p className="text-xs text-slate-500">Provide your VITE_FIREBASE_* environment variables to connect.</p>
          </div>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">
          This application reads Firebase configuration exclusively from Vite environment variables. Add the missing
          variables below to <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.env.local</code>{' '}
          (or your hosting environment settings) and restart/redeploy:
        </p>

        <ul className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 font-mono text-xs text-slate-800">
          {missingVars.map((name) => (
            <li key={name}>{name}</li>
          ))}
        </ul>

        <p className="text-xs text-slate-500 leading-relaxed">
          Refer to <code className="font-mono">DEPLOYMENT.md</code> and{' '}
          <code className="font-mono">.env.example</code> for the full variable list and Firebase Console setup steps.
        </p>
      </div>
    </div>
  );
}
