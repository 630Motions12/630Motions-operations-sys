export type Role = 'admin' | 'manager' | 'staff';
export type StaffCategory = 'partnership' | 'business_development';

export interface AuthUser {
  id: number;
  username: string;
  fullName: string;
  email: string | null;
  photoData: string | null;
  role: Role;
  staffCategory: StaffCategory | null;
  serviceIds: string[];
  mustChangePassword: boolean;
  tokenVersion: number;
}

export const isAdmin = (user: AuthUser): boolean => user.role === 'admin';
export const isManager = (user: AuthUser): boolean => user.role === 'admin' || user.role === 'manager';

export const roleLabel: Record<Role, string> = {
  admin: 'Administrator',
  manager: 'Manager',
  staff: 'Team member',
};
