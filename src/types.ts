export type Priority = 'Cao' | 'Trung bình' | 'Thấp';

export type TaskStatus = 'Cần làm' | 'Đang thực hiện' | 'Chờ duyệt' | 'Hoàn thành';

export type UserRole = 'admin' | 'member' | 'viewer';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

export interface Member {
  id: string;
  name: string;
  role: string;
  email: string;
  color: string;
}

export interface Project {
  id: string;
  code?: string;
  name: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  managerId: string;
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Task {
  id: string;
  taskCode?: string;
  dossierCode?: string;
  dossierPath?: string;
  title: string;
  projectId: string;
  assigneeId: string;
  priority: Priority;
  status: TaskStatus;
  dueDate: string; // YYYY-MM-DD
  notes: string;
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface TaskTemplate {
  id: string;
  projectId?: string;
  code: string;
  dossierCode?: string;
  title: string;
  notes: string;
  createdAt?: string;
}

export interface ActivityNotification {
  id: string;
  kind: 'project' | 'task';
  targetId: string;
  projectId: string;
  title: string;
  subtitle: string;
  actorName: string;
  createdAt: string;
  unread: boolean;
}

export type WeeklyPlanScope = 'general' | 'member';

export interface WeeklyPlan {
  id: string;
  scope: WeeklyPlanScope;
  weekKey: string; // YYYY-Www (ISO week, Mon-Sun)
  memberId: string; // '' for general, member ID for personal
  ownerEmail: string; // '' for general, lowercased member email for personal
  focus: string;
  goals: string;
  blockers: string;
  updatedBy: string;
  updatedByName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkspaceData {
  members: Member[];
  projects: Project[];
  tasks: Task[];
}

export type NavSection =
  | 'overview'
  | 'general-plan'
  | 'personal-plan'
  | 'tasks'
  | 'projects'
  | 'team'
  | 'catalog'
  | 'accounts';

export type TaskViewMode = 'kanban' | 'matrix';

export type MatrixGroupBy = 'project' | 'assignee' | 'none';
