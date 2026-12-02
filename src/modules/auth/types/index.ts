import type { RoleRequestDocument, UserDocument, UserRole } from '../../../shared/types';

export type StaffRoleChoice = 'advisor' | 'admin';

export interface StaffApplicationMeta {
  requestedRole: StaffRoleChoice;
  department: string;
  staffId: string;
  designation: string;
}

export interface SignupFormInput {
  name: string;
  email: string;
  password: string;
  department: string;
  semester: number;
}

export interface StaffSignupFormInput {
  name: string;
  email: string;
  password: string;
  requestedRole: StaffRoleChoice;
  department: string;
  staffId: string;
  designation: string;
}

export interface LoginFormInput {
  email: string;
  password: string;
}

export interface UpdateProfileInput {
  name: string;
  department: string;
  semester: number;
}

export interface UpdateUserRoleInput {
  targetUid: string;
  role: UserRole;
  societyIds: string[];
}

export interface PendingProfileMetadata {
  name: string;
  department: string;
  semester: number;
  staffApplication?: StaffApplicationMeta;
}

export type UserListFilter = {
  search: string;
  role: UserRole | 'all';
  department: string;
};

export type { RoleRequestDocument, UserDocument, UserRole };
