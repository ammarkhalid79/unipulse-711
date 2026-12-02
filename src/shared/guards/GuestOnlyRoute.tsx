import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';
import { PageLoader } from '../ui';

export function GuestOnlyRoute() {
  const { firebaseUser, authReady } = useAuth();

  if (!authReady) {
    return <PageLoader message="Checking session..." />;
  }

  if (firebaseUser) {
    if (!firebaseUser.emailVerified) {
      return <Navigate to="/verify-email" replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
