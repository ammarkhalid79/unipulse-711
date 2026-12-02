import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth';
import { Button, ErrorBanner, PageLoader } from '../ui';

export function ProtectedRoute() {
  const { firebaseUser, profile, authReady, profileLoading, profileError, signOut } = useAuth();
  const location = useLocation();

  if (!authReady || profileLoading) {
    return <PageLoader message="Verifying campus credentials..." />;
  }

  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (!firebaseUser.emailVerified) {
    return <Navigate to="/verify-email" replace />;
  }

  if (profileError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full space-y-4">
          <ErrorBanner title="Profile synchronization error" message={profileError} />
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return <PageLoader message="Preparing your university profile..." />;
  }

  return <Outlet />;
}
