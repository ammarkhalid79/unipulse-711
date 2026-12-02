import React, { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Bell,
  Building2,
  Calendar,
  Database,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  ShieldCheck,
  Ticket,
  UserCircle,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { useAuth } from '../auth';
import { cn } from '../utils';
import { useToast } from '../ui';
import { useUnreadNotificationCount } from '../../modules/notifications';
import { getNavItemsForRole, ROLE_LABELS, type NavItem } from './navConfig';

const ICON_MAP: Record<NavItem['iconName'], React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Calendar,
  Ticket,
  Building2,
  QrCode,
  Bell,
  Award,
  Users,
  ShieldCheck,
  BarChart3,
  Database,
  Vote,
  UserCircle,
};

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Portal Overview',
  '/events': 'Campus Events',
  '/events/new': 'Create Event',
  '/events/approvals': 'Event Approval Queue',
  '/registrations': 'My Events & Registrations',
  '/polls': 'Campus Polls & Surveys',
  '/venues': 'Venues & Booking',
  '/attendance': 'Attendance & QR Check-In',
  '/notifications': 'Notifications & Announcements',
  '/certificates': 'Feedback & Certificates',
  '/users': 'Users & Role Directory',
  '/admin': 'Admin Dashboard & Audit Reports',
  '/admin/seed': 'Test Data Manager',
  '/profile': 'Account Profile',
};

export function AppShell() {
  const { profile, signOut, domainSettings } = useAuth();
  const { success } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const unreadCount = useUnreadNotificationCount(profile?.uid);

  if (!profile) return null;

  const navItems = getNavItemsForRole(profile.role);
  const workspaceItems = navItems.filter((i) => i.section === 'workspace');
  const operationsItems = navItems.filter((i) => i.section === 'operations');
  const accountItems = navItems.filter((i) => i.section === 'account');

  const getHeaderTitle = (pathname: string): string => {
    if (ROUTE_TITLES[pathname]) return ROUTE_TITLES[pathname];
    if (pathname.endsWith('/ticket')) return 'QR Event Ticket';
    if (pathname.endsWith('/attendance')) return 'Attendance & QR Check-In';
    if (pathname.endsWith('/registrations')) return 'Event Registrants';
    if (pathname.endsWith('/edit')) return 'Edit Event';
    if (pathname.startsWith('/events/')) return 'Event Details';
    if (pathname.startsWith('/polls/') && pathname.endsWith('/results')) return 'Poll Results';
    if (pathname.startsWith('/polls/')) return 'Campus Polls & Surveys';
    return 'University Event Portal';
  };

  const currentTitle = getHeaderTitle(location.pathname);
  const campusName = domainSettings?.universityName || 'UniPulse Campus';

  const handleLogout = async () => {
    await signOut();
    success('Signed out', 'Your campus session has ended.');
    navigate('/login');
  };

  const renderNavSection = (title: string, items: NavItem[]) => {
    if (items.length === 0) return null;
    return (
      <div className="space-y-1">
        <p className="px-3 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">{title}</p>
        {items.map((item) => {
          const Icon = ICON_MAP[item.iconName];
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap',
                  isActive
                    ? 'bg-emerald-50 text-emerald-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                )
              }
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.to === '/notifications' && unreadCount > 0 && (
                <span
                  aria-label={`${unreadCount} unread notifications`}
                  className="ml-2 inline-flex min-w-[20px] h-5 items-center justify-center rounded-full bg-emerald-700 px-1.5 text-[11px] font-semibold text-white tabular-nums shrink-0"
                >
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </NavLink>
          );
        })}
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200">
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="h-16 shrink-0 flex items-center px-5 border-b border-slate-200">
          <NavLink
            to="/dashboard"
            onClick={() => setMobileMenuOpen(false)}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
          >
            {campusName}
          </NavLink>
        </div>

        <nav className="flex-1 min-h-0 p-4 space-y-6 overflow-y-auto" aria-label="Main navigation">
          {renderNavSection('Campus', workspaceItems)}
          {renderNavSection('Administration', operationsItems)}
          {renderNavSection('Account', accountItems)}
        </nav>
      </div>

      <div className="shrink-0 p-4 border-t border-slate-200 space-y-3 bg-white">
        <div className="px-2">
          <p className="text-sm font-semibold text-slate-900 truncate">{profile.name}</p>
          <p className="text-xs text-slate-500 truncate mt-0.5">
            {ROLE_LABELS[profile.role]} · {profile.department}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="w-full min-h-[40px] flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Log out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3.5 right-3.5 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean 3-zone Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate font-display">
              {currentTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              {ROLE_LABELS[profile.role]}
            </span>
            <NavLink
              to="/notifications"
              aria-label={
                unreadCount > 0
                  ? `Notifications (${unreadCount} unread)`
                  : 'Notifications'
              }
              className={({ isActive }) =>
                cn(
                  'relative min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border transition-colors shrink-0',
                  isActive
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                )
              }
            >
              <Bell className="h-4 w-4" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-emerald-700 px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </NavLink>
            <NavLink
              to="/profile"
              className="min-h-[38px] inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <UserCircle className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span className="max-w-[110px] sm:max-w-[140px] truncate">{profile.name}</span>
            </NavLink>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 hover:border-red-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Log out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
