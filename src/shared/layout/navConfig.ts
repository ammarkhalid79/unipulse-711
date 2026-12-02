import type { UserRole } from '../types';

export interface NavItem {
  label: string;
  to: string;
  iconName:
    | 'LayoutDashboard'
    | 'Calendar'
    | 'Ticket'
    | 'Building2'
    | 'QrCode'
    | 'Bell'
    | 'Award'
    | 'Users'
    | 'ShieldCheck'
    | 'BarChart3'
    | 'Database'
    | 'Vote'
    | 'UserCircle';
  roles: UserRole[];
  section: 'workspace' | 'operations' | 'account';
}

export const NAV_ITEMS: NavItem[] = [
  {
    label: 'Overview',
    to: '/dashboard',
    iconName: 'LayoutDashboard',
    roles: ['student', 'organizer', 'advisor', 'admin'],
    section: 'workspace',
  },
  {
    label: 'Campus Events',
    to: '/events',
    iconName: 'Calendar',
    roles: ['student', 'organizer', 'advisor', 'admin'],
    section: 'workspace',
  },
  {
    label: 'Event Approvals',
    to: '/events/approvals',
    iconName: 'ShieldCheck',
    roles: ['advisor', 'admin'],
    section: 'operations',
  },
  {
    label: 'My Events',
    to: '/registrations',
    iconName: 'Ticket',
    roles: ['student', 'organizer', 'advisor', 'admin'],
    section: 'workspace',
  },
  {
    label: 'Polls',
    to: '/polls',
    iconName: 'Vote',
    roles: ['student', 'organizer', 'advisor', 'admin'],
    section: 'workspace',
  },
  {
    label: 'Notifications',
    to: '/notifications',
    iconName: 'Bell',
    roles: ['student', 'organizer', 'advisor', 'admin'],
    section: 'workspace',
  },
  {
    label: 'Feedback & Certificates',
    to: '/certificates',
    iconName: 'Award',
    roles: ['student', 'organizer', 'advisor', 'admin'],
    section: 'workspace',
  },
  {
    label: 'Venues & Booking',
    to: '/venues',
    iconName: 'Building2',
    roles: ['organizer', 'advisor', 'admin'],
    section: 'operations',
  },
  {
    label: 'Attendance Scanner',
    to: '/attendance',
    iconName: 'QrCode',
    roles: ['organizer', 'advisor', 'admin'],
    section: 'operations',
  },
  {
    label: 'Users & Roles',
    to: '/users',
    iconName: 'Users',
    roles: ['advisor', 'admin'],
    section: 'operations',
  },
  {
    label: 'Admin & Reports',
    to: '/admin',
    iconName: 'BarChart3',
    roles: ['admin'],
    section: 'operations',
  },
  {
    label: 'Test Data',
    to: '/admin/seed',
    iconName: 'Database',
    roles: ['admin'],
    section: 'operations',
  },
  {
    label: 'My Profile',
    to: '/profile',
    iconName: 'UserCircle',
    roles: ['student', 'organizer', 'advisor', 'admin'],
    section: 'account',
  },
];

export function getNavItemsForRole(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export const ROLE_LABELS: Record<UserRole, string> = {
  student: 'Student',
  organizer: 'Society Organizer',
  advisor: 'Faculty Advisor',
  admin: 'System Administrator',
};
