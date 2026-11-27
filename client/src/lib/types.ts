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
}

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  data: T;
  meta?: PageMeta;
}

export type Row = Record<string, any>;

export interface ProjectUpdate {
  id: number;
  projectId: number;
  authorId: number;
  authorName: string;
  title: string;
  message: string;
  createdAt: string;
}

export interface TaskComment {
  id: number;
  taskId: number;
  authorId: number;
  authorName: string;
  message: string;
  createdAt: string;
}

export type FeedbackStatus = 'new' | 'in_review' | 'resolved';

export interface Feedback {
  id: number;
  projectId: number;
  projectName: string;
  submitterName: string;
  submitterEmail: string | null;
  category: 'General' | 'Delivery' | 'Quality' | 'Communication' | 'Other';
  rating: number | null;
  message: string;
  status: FeedbackStatus;
  assignedToUserId: number | null;
  assignedName: string | null;
  resolvedAt: string | null;
  resolvedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FeedbackReply {
  id: number;
  feedbackId: number;
  authorId: number;
  authorName: string;
  message: string;
  createdAt: string;
}

export interface ClientLink {
  enabled: boolean;
  token?: string;
  path?: string;
  createdAt: string | null;
  rotatedAt: string | null;
}

export interface AppNotification {
  id: number;
  type:
    | 'task_assigned'
    | 'task_updated'
    | 'task_comment'
    | 'feedback_received'
    | 'feedback_updated'
    | 'project_update'
    | 'checklist_week_complete';
  title: string;
  message: string;
  entityType: 'task' | 'feedback' | 'project' | 'checklist';
  entityId: number | string;
  readAt: string | null;
  createdAt: string;
}
