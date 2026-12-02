import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { firebaseConfigured } from './shared/firebase';
import { AuthProvider } from './shared/auth';
import { GuestOnlyRoute, ProtectedRoute, RoleGuard } from './shared/guards';
import { AppShell } from './shared/layout';
import { ErrorBoundary, FirebaseConfigNotice, ToastProvider } from './shared/ui';
import {
  DashboardPage,
  ForgotPasswordPage,
  LoginPage,
  ProfilePage,
  SignupPage,
  StaffSignupPage,
  UnauthorizedPage,
  UserDirectoryPage,
  VerifyEmailPage,
} from './modules/auth';
import {
  EventApprovalsPage,
  EventDetailsPage,
  EventFormPage,
  EventsListPage,
} from './modules/events';
import { EventRegistrantsPage, MyRegistrationsPage } from './modules/registrations';
import { VenuesBookingPage } from './modules/venues';
import { AttendanceScannerPage, EventTicketPage } from './modules/attendance';
import { NotificationsPage } from './modules/notifications';
import {
  CertificateVerifyPage,
  FeedbackAndCertificatesPage,
} from './modules/certificates';
import { AdminDashboardPage, SeedDataPage } from './modules/admin';
import { PollResultsPage, PollsPage } from './modules/polls';

export default function App() {
  if (!firebaseConfigured) {
    return <FirebaseConfigNotice />;
  }

  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Guest-only Auth Routes */}
              <Route element={<GuestOnlyRoute />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/staff-signup" element={<StaffSignupPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              </Route>

              {/* Public Certificate Verification Routes (No login required) */}
              <Route path="/verify" element={<CertificateVerifyPage />} />
              <Route path="/verify/:verifyCode" element={<CertificateVerifyPage />} />

              {/* Email Verification Gate */}
              <Route path="/verify-email" element={<VerifyEmailPage />} />

              {/* Authenticated Campus Routes */}
              <Route element={<ProtectedRoute />}>
                <Route element={<AppShell />}>
                  <Route path="/dashboard" element={<DashboardPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/events" element={<EventsListPage />} />
                  <Route path="/events/:eventId" element={<EventDetailsPage />} />
                  <Route path="/events/:eventId/ticket" element={<EventTicketPage />} />
                  <Route path="/registrations" element={<MyRegistrationsPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/certificates" element={<FeedbackAndCertificatesPage />} />
                  <Route path="/polls" element={<PollsPage />} />
                  <Route path="/polls/:pollId/results" element={<PollResultsPage />} />
                  <Route path="/unauthorized" element={<UnauthorizedPage />} />

                  {/* Organizer, Advisor, Admin Routes */}
                  <Route element={<RoleGuard allowedRoles={['organizer', 'advisor', 'admin']} />}>
                    <Route path="/events/new" element={<EventFormPage />} />
                    <Route path="/events/:eventId/edit" element={<EventFormPage />} />
                    <Route path="/events/:eventId/registrations" element={<EventRegistrantsPage />} />
                    <Route path="/venues" element={<VenuesBookingPage />} />
                    <Route path="/attendance" element={<AttendanceScannerPage />} />
                    <Route path="/events/:eventId/attendance" element={<AttendanceScannerPage />} />
                  </Route>

                  {/* Advisor & Admin Routes */}
                  <Route element={<RoleGuard allowedRoles={['advisor', 'admin']} />}>
                    <Route path="/events/approvals" element={<EventApprovalsPage />} />
                    <Route path="/users" element={<UserDirectoryPage />} />
                  </Route>

                  {/* Admin-only Routes */}
                  <Route element={<RoleGuard allowedRoles={['admin']} />}>
                    <Route path="/admin" element={<AdminDashboardPage />} />
                    <Route path="/admin/seed" element={<SeedDataPage />} />
                  </Route>
                </Route>
              </Route>

              {/* Default & Fallback Redirects */}
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
