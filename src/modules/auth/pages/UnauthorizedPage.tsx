import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../../shared/auth';
import { ROLE_LABELS } from '../../../shared/layout';
import { Button, Card, CardContent } from '../../../shared/ui';

export function UnauthorizedPage() {
  const { profile } = useAuth();

  return (
    <div className="min-h-[65vh] flex items-center justify-center p-6">
      <Card className="max-w-md w-full">
        <CardContent className="p-8 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-xl bg-red-50 flex items-center justify-center text-red-600">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 font-display">Access Restricted</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your current role ({profile ? ROLE_LABELS[profile.role] : 'Guest'}) does not have permission to open
            this administrative route.
          </p>
          <div className="pt-2 flex justify-center">
            <Link to="/dashboard">
              <Button variant="primary" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Return to Overview
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
